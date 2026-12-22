import { expect, test } from './board';

// A browser needs seconds for long text that it lays out at once. So these ask how it is laid
// out: a clock would only tell how busy the machine is.
const WORDS = 'The *export* runs at noon.\t';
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
    'a paragraph',
    `Some **bold** words.\n\n${WORDS.repeat(200).trim()}\n\n- a list`,
    WORDS.repeat(200).trim(),
  ],
  ['code', `\`\`\`\n${LONG}\n\`\`\``, LONG],
  ['the source', `${'> '.repeat(101)}x\n\n${LONG}`, `${'> '.repeat(101)}x\n\n${LONG}`],
] as const) {
  test(`long text stands in short boxes and is copied as written: ${place}`, async ({ board }) => {
    await board.show({ body });
    if (place === 'the source') await board.expectSource(body);
    else await board.expectDrawn();
    if (place === 'a paragraph') {
      await expect(board.post().locator('strong')).toHaveText('bold');
      await expect(board.post().getByRole('listitem')).toHaveText('a list');
    }
    const long = board.post().locator('.long, pre').first();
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
  for (const text of await board.page.locator('code, .source > span').all()) {
    await expect(text).toHaveCSS('font-variant-ligatures', 'none');
    await expect(text).toHaveCSS('font-kerning', 'none');
  }
});

test('code that is too deep to colour is drawn plain', async ({ board }) => {
  await board.show({ body: `**Look:**\n\n\`\`\`javascript\n${'`${'.repeat(21_000)}\n\`\`\`` });
  await board.expectDrawn();
  await expect(board.post().locator('strong')).toHaveText('Look:');
  await expect(board.post().locator('[class^="hljs-"]')).toHaveCount(0);
});

test('a post that is given up leaves the rest of the page as it is', async ({ board }) => {
  await board.show(
    { id: 'before', body: '**noon**' },
    { id: 'deep', body: `${'> '.repeat(300)}x` },
    { id: 'after', body: '**noon**' },
  );
  await expect(board.couldNotDraw('deep')).toBeVisible();
  await expect(board.post('before').locator('strong')).toHaveText('noon');
  await expect(board.post('after').locator('strong')).toHaveText('noon');
});
