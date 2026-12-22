import { expect, test } from './board';

// Everything the tree can be drawn as, and nothing else.
const ELEMENTS =
  'a blockquote br code del div em h1 h2 h3 h4 h5 h6 hr li ol p pre span strong table tbody td th thead tr ul';
const ATTRIBUTES = 'aria-label class href rel role style tabindex title value';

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

for (const body of HOSTILE) {
  test(`only elements of the tree: ${body}`, async ({ board }) => {
    await board.show({ body });
    await board.expectDrawn();
    const used = await board.post().evaluate((post) => {
      const elements = [...post.querySelectorAll('*')];
      return {
        elements: elements.map((element) => element.localName),
        attributes: elements.flatMap((element) => element.getAttributeNames()),
      };
    });
    expect(ELEMENTS.split(' ')).toEqual(expect.arrayContaining(used.elements));
    expect(ATTRIBUTES.split(' ')).toEqual(expect.arrayContaining(used.attributes));
    await board.expectNothingHidden(body);
    await board.expectSeen();
  });
}

for (const address of [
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
]) {
  test(`no link to ${address}`, async ({ board }) => {
    await board.show({ body: `[x](${address}) ![y](${address})\n\n[z]\n\n[z]: ${address}` });
    await board.expectDrawn();
    await expect(board.post().locator('a')).toHaveCount(0);
    await expect(board.post()).toContainText('[x](');
  });
}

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
for (const count of [1, 130]) {
  test(`${count} characters that turn the writing leave the site as it is`, async ({ board }) => {
    const turn = '\u202e'.repeat(count);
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
}

// Its site could stand anywhere, or too far away to be seen with it.
for (const text of ['\u202enigol', 'log<br>in', 'log in '.repeat(12)]) {
  test(`no link with the text ${JSON.stringify(text)}`, async ({ board }) => {
    const body = `[${text}](https://example.org/) ![${text}](https://example.org/)`;
    await board.show({ body });
    await board.expectDrawn();
    await expect(board.post().getByRole('link')).toHaveCount(0);
    await expect(board.post()).toContainText('](https://example.org/) ![');
  });
}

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
