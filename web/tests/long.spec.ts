// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from './board';

// A browser can need seconds for long text that it lays out at once. So these ask how it is laid
// out: a clock would only tell how busy the machine is.
const WORDS = 'The *export* runs at noon.\t';
const UNBROKEN = `${'a\u05d0'.repeat(300)} ${WORDS.repeat(200).trim()}`;
const LONG = [
  WORDS.repeat(200).trim(),
  'short',
  '',
  '',
  '<'.repeat(2_500),
  'one\ntwo\n'.repeat(400),
  'a\u05d0'.repeat(600),
  // One visible character of three.
  '\u0e01\u0e34\u0e48'.repeat(700),
].join('\n');

for (const [place, body, text] of [
  [
    'a paragraph of letters in two directions',
    `Some **bold** words.\n\n${UNBROKEN}\n\n- a list`,
    UNBROKEN,
  ],
  ['code', `\`\`\`\n${LONG}\n\`\`\``, LONG],
  ['the source', `${'> '.repeat(101)}x\n\n${LONG}`, `${'> '.repeat(101)}x\n\n${LONG}`],
] as const) {
  test(`long text stands in short boxes and is copied as written: ${place}`, async ({ board }) => {
    await board.show({ body });
    if (place === 'the source') await board.expectSource(body);
    else await board.expectDrawn();
    if (place.startsWith('a paragraph')) {
      await expect(board.post().locator('strong')).toHaveText('bold');
      await expect(board.post().getByRole('listitem')).toHaveText('a list');
    }
    const long = board.post().locator('.unbroken, pre').first();
    const boxes = await long.locator('span:not(:has(span))').allTextContents();
    expect(boxes.length).toBeGreaterThan(4);
    expect(Math.max(...boxes.map((box) => box.length))).toBeLessThanOrEqual(1_000);
    expect(boxes.filter((box) => /^\p{M}/u.test(box))).toEqual([]);
    const copied = await long.evaluate((element) => {
      getSelection()?.selectAllChildren(element);
      return getSelection()?.toString();
    });
    expect(copied?.trimEnd() === text.trimEnd(), 'copied letter for letter').toBe(true);
  });
}

test('no font joins the signs of code or of a source', async ({ board }) => {
  await board.show(
    { id: 'drawn', body: '`<<`\n\n```js\n1 << 2\n```\n\n```\n<<\n```' },
    { id: 'source', body: `${'> '.repeat(101)}<<` },
  );
  await expect(board.couldNotDraw('source')).toBeVisible();
  await board.page.evaluate(() => window.showPaper({ text: 'A file: `<<`' }));
  await expect(board.page.locator('[aria-busy="false"] code')).toBeVisible();
  for (const text of await board.page.locator('code, .source > span').all()) {
    await expect(text).toHaveCSS('font-variant-ligatures', 'none');
    await expect(text).toHaveCSS('font-kerning', 'none');
  }
});

// WebKit would need half a minute for the longest. Firefox has no even ends.
test('a long paragraph in two directions gets no even ends, a short one does', async ({
  board,
  browserName,
}) => {
  test.skip(browserName === 'firefox');
  const both = 'All of \u05e9\u05dc\u05d5\u05dd is well. ';
  await board.show({ body: [both, both.repeat(60), WORDS.repeat(60)].join('\n\n') });
  await board.expectDrawn();
  const ends = await board
    .post()
    .getByRole('paragraph')
    .evaluateAll((all) => all.map((p) => getComputedStyle(p).getPropertyValue('text-wrap-style')));
  expect(ends).toEqual(['pretty', 'auto', 'pretty']);
});

// Without our rule for headings WebKit reads this for longer than the net allows, and only WebKit.
test('a long item of wrapped prose is read before the net falls', async ({ board }) => {
  const prose = '  The export writes one file for each shop.\n'.repeat(400);
  await board.show({ body: `- Notes:\n${prose}\nThe **end**.` });
  await board.expectDrawn();
  await expect(board.post().locator('strong')).toHaveText('end');
});

test('code that is too deep to colour is drawn plain', async ({ board }) => {
  await board.show({ body: `**Look:**\n\n\`\`\`javascript\n${'`${'.repeat(21_000)}\n\`\`\`` });
  await board.expectDrawn();
  await expect(board.post().locator('strong')).toHaveText('Look:');
  await expect(board.post().locator('[class^="hljs-"]')).toHaveCount(0);
});
