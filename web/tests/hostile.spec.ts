// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from './board';

// Everything the tree can be drawn as, and nothing else. A picture is made by a click alone.
const ELEMENTS =
  'a bdi blockquote br button code del div em figcaption figure h1 h2 h3 h4 h5 h6 hr li ol p pre span strong table tbody td th thead tr ul';
const ATTRIBUTES =
  'aria-describedby aria-disabled aria-label class href id rel role style tabindex target title type';

const HOSTILE = [
  '<script>alert(1)</script>',
  'text <script>alert(1)</script> text',
  '<img src=x onerror=alert(1)>',
  '<svg onload=alert(1)><animate onbegin=alert(1)></svg>',
  '<a href="javascript:alert(1)" onclick="alert(1)">here</a>',
  '<iframe src="https://example.com"></iframe>',
  '<form action="https://example.com"><input name=key autofocus onfocus=alert(1)><button>Join</button></form>',
  '<style>body{display:none}</style>\n<link rel=stylesheet href=https://example.com/a.css>',
  '<meta http-equiv=refresh content="0;url=https://example.com">\n<base href=https://example.com>',
  '<details open ontoggle=alert(1)>\n\n<b>**x**</b>\n\n</details>',
  '<!--><img src=x onerror=alert(1)>-->',
  '```html\n<img src=x onerror=alert(1)>\n```',
  '```"><img/src=x/onerror=alert(1)>\n<script>alert(1)</script>\n```',
  '`<img src=x onerror=alert(1)>`',
  '&lt;img src=x onerror=alert(1)&gt;',
  '| <img src=x onerror=alert(1)> |\n| - |\n| <script>alert(1)</script> |',
  '# <img src=x onerror=alert(1)>',
  '![x](https://example.com/spy.png)',
  '![x](https://example.com/spy.png "onload=alert(1)")',
  '[x](https://example.com/"onmouseover="alert(1))',
];

test('hostile posts are drawn with elements of the tree only', async ({ board }) => {
  await board.show(...HOSTILE.map((body) => ({ id: body, body })));
  for (const body of HOSTILE) {
    await board.expectDrawn(body);
    const used = await board.post(body).evaluate((post) => {
      const elements = [...post.querySelectorAll('*')];
      return {
        elements: elements.map((element) => element.localName),
        attributes: elements.flatMap((element) => element.getAttributeNames()),
      };
    });
    expect(ELEMENTS.split(' ')).toEqual(expect.arrayContaining(used.elements));
    expect(ATTRIBUTES.split(' ')).toEqual(expect.arrayContaining(used.attributes));
    await board.expectNothingHidden(body, body);
  }
});

test('no link to anything but a web page', async ({ board }) => {
  const addresses = [
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'javascript&colon;alert(1)',
    '&#106;avascript:alert(1)',
    '&#x01;javascript:alert(1)',
    '<java\tscript:alert(1)>',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'blob:https://example.com/1',
    '//example.com',
    '\\\\example.com',
    '/join',
    'join',
    '#top',
    'http://',
  ];
  await board.show(
    ...addresses.map((address) => ({
      id: address,
      body: `[x](${address}) ![y](${address})\n\n[z]\n\n[z]: ${address}`,
    })),
  );
  for (const address of addresses) {
    await board.expectDrawn(address);
    await expect(board.post(address)).toContainText('[x](');
    await expect(board.post(address).locator('a')).toHaveCount(0);
  }
});

test('a link names the site it opens, whatever its text says', async ({ board }) => {
  for (const [address, site] of [
    ['https://bank.example@evil.example/', 'evil.example'],
    ['https://bank.example%2f@evil.example', 'evil.example'],
    ['https:evil.example', 'evil.example'],
    ['https://bank.example.evil.example:8443/', 'bank.example.evil.example:8443'],
    ['https://b\u0430nk.example/', 'xn--bnk-6cd.example'],
    ['https://evil.example\\\\@bank.example/', 'evil.example'],
  ]) {
    await board.show({ body: `[https://bank.example](<${address}>)` });
    const link = board.post().getByRole('link');
    await expect(link).toHaveText(`https://bank.example (${site})`);
    expect(await link.evaluate((a: HTMLAnchorElement) => a.host), 'where a click goes').toBe(site);
  }
});

// 130 open characters are more than the 125 levels a browser follows. Past them it ignores
// an isolating element, and only a paragraph of its own keeps the name as it is.
test('130 characters that turn the writing leave the site as it is', async ({ board }) => {
  const turn = '\u202e'.repeat(130);
  await board.show({ body: `${turn}[log in](https://moc.elgoog.example) after` });
  const site = board.post().getByText('(moc.elgoog.example)');
  const lefts = await site.evaluate((element) => {
    const text = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const lefts: number[] = [];
    while (text.nextNode()) {
      for (let at = 0; at < (text.currentNode.nodeValue ?? '').length; at += 1) {
        const range = document.createRange();
        range.setStart(text.currentNode, at);
        range.setEnd(text.currentNode, at + 1);
        lefts.push(range.getBoundingClientRect().left);
      }
    }
    return lefts;
  });
  expect(lefts.length).toBeGreaterThan(18);
  expect(lefts).toEqual(lefts.toSorted((a, b) => a - b));
});

test('nothing in the text of a link parts it from its site', async ({ board }) => {
  const long = 'log in '.repeat(50).trim();
  await board.show({
    body: `[log<br>in](https://a.example) [log  \nin](https://b.example) [log${'\u2003'.repeat(200)}in](https://c.example) [${long}](https://d.example)`,
  });
  await expect(board.post().getByRole('link')).toHaveText([
    'log<br>in (a.example)',
    'log in (b.example)',
    'log in (c.example)',
    `(d.example) ${long} (d.example)`,
  ]);
});

test('letters with hundreds of marks do not paint over the next post', async ({ board }) => {
  const next = { id: 'next', body: 'Refunds are **closed** on Monday.' };
  const takePicture = async (body: string) => {
    await board.show({ id: 'first', body }, next);
    await board.expectDrawn('first');
    await board.expectDrawn('next');
    return board.post('next').screenshot();
  };
  const alone = await takePicture('e '.repeat(20));
  const beside = await takePicture(`e${'\u0301\u0323'.repeat(240)} `.repeat(20));
  expect(beside.equals(alone)).toBe(true);
});
