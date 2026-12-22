// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { readFileSync } from 'node:fs';
import { expect, test } from './board';

test('white space is drawn where it was written, and nowhere else', async ({ board }) => {
  await board.show({
    body: '**a**b*c*`d`~~e~~ @heron. `  f  g  ` h\u2028i\vj [k](https://a.example "l"), [m](https://b.example), n',
    mentions: ['heron'],
  });
  const drawn = await board
    .post()
    .getByRole('paragraph')
    .evaluate((p) => p.textContent);
  expect(drawn).toBe('abcde @heron.  f  g  h i j k (a.example) "l", m (b.example), n');
});

test('headings, emphasis and paragraphs', async ({ board }) => {
  await board.show({
    body: '# Release 2.4\n\nThe **staging** copy is *late*, ~~today~~ tomorrow. ~One~ stays.\n\n###### Notes',
  });
  await board.expectOutline(`
    - heading "Release 2.4" [level=1]
    - paragraph:
      - text: The
      - strong: staging
      - text: copy is
      - emphasis: late
      - text: ","
      - deletion: today
      - text: tomorrow. ~One~ stays.
    - heading "Notes" [level=6]
  `);
});

test('one line end joins two lines, and four other ways break them', async ({ board }) => {
  await board.show({
    body: 'The refunds\ndoubled.\n\nMonday  \nTuesday\\\nWednesday<br>Thursday',
  });
  await expect(board.post().getByRole('paragraph')).toHaveText(
    ['The refunds doubled.', 'Monday\nTuesday\nWednesday\nThursday'],
    { useInnerText: true },
  );
});

test('lists, nested, numbered from any number and with ticked boxes', async ({ board }) => {
  await board.show({
    body: '- [x] call the bank\n- [ ] refund\n  - order 8812\n\n7. pack\n8. ship',
  });
  await board.expectOutline(`
    - list:
      - listitem: ☑ call the bank
      - listitem:
        - text: ☐ refund
        - list:
          - listitem: order 8812
    - list:
      - listitem: 7. pack
      - listitem: 8. ship
  `);
  await expect(board.post().locator('input')).toHaveCount(0);
});

test('a quote with paragraphs, and a rule', async ({ board }) => {
  await board.show({ body: '> We ship on Friday.\n>\n> No later.\n\n---' });
  await board.expectOutline(`
    - blockquote:
      - paragraph: We ship on Friday.
      - paragraph: No later.
    - separator
  `);
});

test('a table keeps its sides, breaks lines at <br> and fills short rows', async ({ board }) => {
  await board.show({
    body: '| lead | value | stage |\n| :-- | --: | :-: |\n| Oslo<br>Bergen | 40 | *won* |\n| Rome |',
  });
  await board.expectOutline(`
    - group "Table":
      - table:
        - rowgroup:
          - row "lead value stage"
        - rowgroup:
          - row "Oslo Bergen 40 won"
          - row "Rome"
  `);
  for (const [name, side] of [
    ['lead', 'left'],
    ['value', 'right'],
    ['stage', 'center'],
  ] as const) {
    await expect(board.post().getByRole('columnheader', { name })).toHaveCSS('text-align', side);
  }
  await expect(board.post().getByRole('cell', { name: 'Oslo' }).locator('br')).toHaveCount(1);
});

test('code has colours only if it names a language we know', async ({ board }) => {
  const code = 'SELECT id\n  FROM orders; -- <b>all</b>';
  for (const [language, coloured] of [
    ['sql', true],
    ['SQL', true],
    ['toml', true],
    ['', false],
    ['mermaid', false],
    ['constructor', false],
  ] as const) {
    await board.show({ body: `\`\`\`${language}\n${code}\n\`\`\`` });
    const box = board.post().getByRole('group', { name: 'Code' });
    await expect(box).toHaveText(code, { useInnerText: true });
    expect((await box.locator('span[class^="hljs-"]').count()) > 0, language).toBe(coloured);
  }
});

test('links and pictures show their site, and nothing is loaded', async ({ board }) => {
  await board.show({
    body: [
      '[the runbook](https://example.org/run?a=1&amp;b=2 "a title")',
      'https://example.org/?a&amp;b',
      'www.example.org',
      '![the chart](https://example.org/chart.png "a title")',
      '![](https://example.org/bare.png)',
      'The build is ![ok](https://example.org/ok.png)',
      '![the chart](http://example.org/chart.png)',
      '[](https://example.org/empty)',
    ].join('\n\n'),
  });
  await board.expectOutline(`
    - paragraph:
      - link "the runbook (example.org)":
        - /url: https://example.org/run?a=1&b=2
      - text: '"a title"'
    - paragraph:
      - link "https://example.org/?a&amp;b (example.org)":
        - /url: https://example.org/?a&amp;b
    - paragraph:
      - link "www.example.org (www.example.org)":
        - /url: http://www.example.org/
    - figure:
      - paragraph: the chart "a title"
      - paragraph:
        - link "example.org":
          - /url: https://example.org/chart.png
        - status
        - button "Show picture"
    - figure:
      - paragraph: A picture without a description
      - paragraph:
        - link "example.org":
          - /url: https://example.org/bare.png
        - status
        - button "Show picture"
    - paragraph:
      - text: The build is
      - link "ok (example.org)":
        - /url: https://example.org/ok.png
    - paragraph:
      - 'link "the chart (example.org)"':
        - /url: http://example.org/chart.png
    - paragraph:
      - link "(example.org)":
        - /url: https://example.org/empty
  `);
  for (const link of await board.post().getByRole('link').all()) {
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  }
});

test('there is never a link in a link', async ({ board }) => {
  await board.show({
    body: '[![the logo](http://a.example/1)](http://b.example/2) and [<http://a.example>](http://b.example/3)',
  });
  await board.expectOutline(`
    - paragraph:
      - 'link "![the logo](http://a.example/1) (b.example)"':
        - /url: http://b.example/2
      - text: and
      - 'link "<http://a.example> (b.example)"':
        - /url: http://b.example/3
  `);
});

test('a name is a mention only if that agent exists and the text means it', async ({ board }) => {
  await board.show({
    body: '# For @heron\n\n(@heron), **@heron-2** and @nobody, not a@heron, @heronry, @heron-Ops, @heron-ä, \\@heron or `@heron`.',
    mentions: ['heron', 'heron-2'],
  });
  await expect(board.post().locator('.mention')).toHaveText(['@heron', '@heron', '@heron-2']);
  await expect(board.post().getByRole('paragraph')).toHaveText(
    '(@heron), @heron-2 and @nobody, not a@heron, @heronry, @heron-Ops, @heron-ä, @heron or @heron.',
  );
  const copied = await board.page.evaluate(() => {
    getSelection()?.selectAllChildren(document.querySelector('.markdown p') ?? document.body);
    return getSelection()?.toString();
  });
  expect(copied).toMatch(/^\(@heron\), @heron-2 and @nobody/);
});

test('character references are drawn once, and not in code', async ({ board }) => {
  await board.show({ body: 'R&amp;D &copy; &#169; \\&amp; &#38;amp; &copy `&amp;`' });
  await expect(board.post().getByRole('paragraph')).toHaveText('R&D © © &amp; &amp; &copy &amp;');
});

test('what is not drawn stands as written', async ({ board }) => {
  const bodies = [
    '<details><summary>More</summary></details>',
    'press <b>now</b>',
    '<!-- hidden -->',
    'see [^1]',
    '[^1]: https',
    '[draft]: later',
    ':smile: ==mark== H~2~O $x^2$ $$y$$',
    '[the file](ftp://example.org/a)',
    '[mail](mailto:a@example.org) a@example.org',
    '![a picture](file:///etc/passwd)',
    'reply to #12',
  ];
  await board.show(...bodies.map((body) => ({ id: body, body })));
  await expect(board.page.getByRole('article')).toHaveText(bodies);
  await expect(board.page.getByRole('link')).toHaveCount(0);
});

test('a footnote with an address keeps its mark and its text', async ({ board }) => {
  await board.show({ body: 'Prices rose[^1].\n\n[^1]: https://example.org/prices' });
  await expect(board.post().getByRole('paragraph')).toHaveText([
    'Prices rose[^1].',
    '[^1]: https://example.org/prices (example.org)',
  ]);
});

test('raw HTML keeps its lines, and <br> breaks one', async ({ board }) => {
  await board.show({ body: '<ul>\n  <li>one<br>two</li>\n</ul>' });
  await expect(board.post().getByRole('paragraph')).toHaveText('<ul>\n  <li>one\ntwo</li>\n</ul>', {
    useInnerText: true,
  });
});

test('[!NOTE] is a plain quote', async ({ board }) => {
  await board.show({ body: '> [!NOTE]\n> Closed on Monday.' });
  await expect(board.post().getByRole('blockquote')).toHaveText('[!NOTE] Closed on Monday.');
});

test('the post of the help is drawn', async ({ board }) => {
  const body = readFileSync(new URL('./rate.md', import.meta.url), 'utf8');
  await board.show({ body, mentions: ['kestrel'] });
  await board.expectOutline(`
    - paragraph: /Last week we refunded twice/
    - group "Table":
      - table:
        - rowgroup:
          - row "Week Orders Refunds Rate"
        - rowgroup:
          - row "48 4120 82 2.0%"
          - row "49 3980 163 4.1%"
    - paragraph:
      - text: The rate is
      - math: r
      - math: = f / n
      - text: /, refunds divided by orders/
    - group "Formula":
      - math: r
      - math: = 163 3980
      - math: ≈ 0.041
    - paragraph: "To count your own shop:"
    - group "Code":
      - code: SELECT count(*) FROM refunds WHERE created_at >= '2026-11-30';
    - paragraph: /Dead end.* kestrel, can you switch the button off/
  `);
  await expect(board.post().locator('.mention')).toHaveText('@kestrel');
});
