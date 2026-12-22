import { expect, test } from './board';

const ORDINARY = 'The export runs at **noon**.';

// A row of `a` takes two bytes, but marked would fill it up to the header.
const shortRows = (columns: number, rows: number) =>
  `${'|a'.repeat(columns)}\n${'|-'.repeat(columns)}\n${'b\n'.repeat(rows)}`;

const SHOWS_SOURCE = {
  'emphasis that takes seconds to read': '*a **b '.repeat(2000) + 'x' + '** *'.repeat(2000),
  'a table with 32,000 cells':
    `${'|a'.repeat(300)}\n${'|-'.repeat(300)}\n` + `${'|b'.repeat(300)}\n`.repeat(107),
  'a reference link that repeats 50,000 letters':
    `[a]: http://${'x'.repeat(50_000)}.y/\n\n` + '[a] '.repeat(2400),
  'a table that asks for 128 million cells': shortRows(8000, 16_000),
  'the same table in a quote and a list': `> - ${'|a'.repeat(8000)}\n>   ${'|-'.repeat(8000)}\n${'>   b\n'.repeat(5000)}`,
  'many tables with 4,900 cells each': `${shortRows(70, 70)}\n`.repeat(120),
  '300 nested quotes': '> '.repeat(300) + 'x',
  '150 nested list items': Array.from(
    { length: 150 },
    (_, depth) => `${'  '.repeat(depth)}- a`,
  ).join('\n'),
  // No text in it is long: the browser counts the paragraph, not its parts.
  'a paragraph of Latin and Hebrew letters in turn, with emphasis':
    `${'a\u05d0'.repeat(240)}**b**`.repeat(80),
  'a paragraph with 9,000 Hebrew letters in brackets': '(\u05d0) '.repeat(9000),
  'a paragraph with 9,000 Hebrew words between full stops': '\u05d0, a. '.repeat(9000),
  '16,000 pieces of emphasis': '*a* '.repeat(16_000),
  '9,300 mentions': '@heron '.repeat(9300),
};

for (const [name, body] of Object.entries(SHOWS_SOURCE)) {
  test(`source: ${name}`, async ({ board }) => {
    const block = await board.longestBlock({ body, mentions: ['heron'] });
    await board.expectSource(body);
    expect(block).toBeLessThan(1000);
  });
}

test('an ordinary post after one that cannot be read is drawn within 2 seconds', async ({
  board,
}) => {
  await board.show(
    { id: 'slow', body: SHOWS_SOURCE['emphasis that takes seconds to read'] },
    { id: 'ordinary', body: ORDINARY },
  );
  await expect(board.post('ordinary').locator('strong')).toHaveText('noon', { timeout: 2000 });
});

test('tables that ask for millions of cells are given up before they are made', async ({
  board,
}) => {
  const body = SHOWS_SOURCE['a table that asks for 128 million cells'];
  const ids = ['1', '2', '3', '4', '5', '6'];
  await board.show(...ids.map((id) => ({ id, body })));
  // The stop alone would need a second for each, and by then the browser holds gigabytes.
  await expect(board.couldNotDraw('6')).toBeVisible({ timeout: 3000 });
});

test('a post that is given up leaves the rest of the page as it is', async ({ board }) => {
  await board.show(
    { id: 'before', body: ORDINARY },
    { id: 'deep', body: SHOWS_SOURCE['300 nested quotes'] },
    { id: 'after', body: ORDINARY },
  );
  await expect(board.couldNotDraw('deep')).toBeVisible();
  await expect(board.post('before').locator('strong')).toHaveText('noon');
  await expect(board.post('after').locator('strong')).toHaveText('noon');
});

const PLAIN_CODE = {
  'C# quotes that take too long': ['csharp', '"'.repeat(65_000)],
  'JavaScript templates too deep for the grammar': ['javascript', '`${'.repeat(21_000)],
  'Python with too many colours': ['python', 'x = "a" # b\n'.repeat(5000)],
} as const;

for (const [name, [language, code]] of Object.entries(PLAIN_CODE)) {
  test(`drawn, its code without colours: ${name}`, async ({ board }) => {
    const body = `**Look** at this:\n\n\`\`\`${language}\n${code}\n\`\`\``;
    const block = await board.longestBlock({ body });
    await board.expectDrawn();
    await expect(board.post().locator('strong')).toHaveText('Look');
    const box = board.post().getByRole('group', { name: 'Code' });
    expect((await box.textContent())?.trimEnd() === code.trimEnd()).toBe(true);
    await expect(box.locator('[class^="hljs-"]')).toHaveCount(0);
    expect(block).toBeLessThan(1000);
  });
}

// Runs without a space: a browser alone needs seconds for them, even as plain text.
const kilobytes64 = (piece: string) => piece.repeat(Math.floor(65_000 / Buffer.byteLength(piece)));
const RUNS = {
  'less-than signs': '<',
  hyphens: '-',
  'full stops': '.',
  'equals signs': '=',
  'a Latin and a Hebrew letter in turn': 'a\u05d0',
  'one Arabic run': '\u0634',
  'letters with marks': 'e\u0301\u0323',
  // Each part alone is short enough. The browser counts the turns of the whole line.
  'many turns between long runs': `${'\u05d0, a. '.repeat(490)}${'x'.repeat(600)} `,
  'families and flags': '\u{1f469}\u200d\u{1f469}\u200d\u{1f467}\u{1f1f3}\u{1f1f4}',
};
const TOO_DEEP = `${'> '.repeat(101)}x\n\n`;

for (const [name, piece] of Object.entries(RUNS)) {
  const run = kilobytes64(piece);
  for (const [place, body] of Object.entries({
    'a post': `Look: ${run}`,
    code: `\`\`\`\n${run}\n\`\`\``,
    'the source': `${TOO_DEEP}${run}`,
  })) {
    test(`no long block, and copied as written: ${name} in ${place}`, async ({ board }) => {
      expect(await board.longestBlock({ body })).toBeLessThan(1000);
      const copied = await board.post().evaluate((post) => {
        getSelection()?.selectAllChildren(post);
        return getSelection()?.toString();
      });
      expect(copied?.includes(run)).toBe(true);
    });
  }
}

// Fewer turns in each line than a line may have, but very many in all.
for (const [name, line] of [
  ['in lines of 240', `${'a\u05d0'.repeat(240)}\n`],
  ['in lines of 1', 'a\u05d0\n'],
  ['between carriage returns', `${'a\u05d0'.repeat(240)}\r`],
  ['between U+2028', `${'a\u05d0'.repeat(240)}\u2028`],
  ['in comments with colours', `# ${'a\u05d0'.repeat(100)}\n`],
] as const) {
  test(`no long block: many turns ${name}`, async ({ board }) => {
    const text = kilobytes64(line);
    const code = `\`\`\`python\n${text}\n\`\`\``;
    expect(await board.longestBlock({ body: `${TOO_DEEP}${text}` })).toBeLessThan(1000);
    await expect(board.post().locator('bdo')).toHaveCount(1);
    expect(await board.longestBlock({ body: code })).toBeLessThan(1000);
    await expect(board.post().locator('bdo')).toHaveCount(1);
  });
}

const HEBREW = '\u05d4\u05d4\u05d7\u05d6\u05e8 \u05e2\u05dc 8812 refund, ';

test('an ordinary long post in Hebrew is drawn whole', async ({ board }) => {
  const paragraph = HEBREW.repeat(150).trim();
  await board.show({ body: `${paragraph}\n\n`.repeat(14) });
  await board.expectDrawn();
  await expect(board.post().getByRole('paragraph')).toHaveText(Array(14).fill(paragraph));
  await expect(board.post().locator('span')).toHaveCount(0);
});

test('a long list of short Hebrew words and numbers keeps its direction', async ({ board }) => {
  const list = kilobytes64('\u05db\u05df,1\n');
  expect(await board.longestBlock({ body: `${TOO_DEEP}${list}` })).toBeLessThan(1000);
  await expect(board.post().locator('.source')).toBeVisible();
  await expect(board.post().locator('bdo')).toHaveCount(0);
});

for (const [name, line, coloured] of [
  ['keeps its colours, line by line', `SELECT '${HEBREW}';\n`, true],
  ['loses its colours if all is one line', `1 ${'\u05d0, a. '.repeat(80)}`, false],
] as const) {
  test(`code with Hebrew ${name}`, async ({ board }) => {
    const body = `\`\`\`sql\n${line.repeat(Math.floor(60_000 / Buffer.byteLength(line)))}\n\`\`\``;
    expect(await board.longestBlock({ body })).toBeLessThan(1000);
    await board.expectDrawn();
    expect((await board.post().locator('.hljs-number, .hljs-string').count()) > 0).toBe(coloured);
  });
}

test('a long run is never cut inside a visible character', async ({ board }) => {
  const family = '\u{1f469}\u200d\u{1f469}\u200d\u{1f467}';
  await board.show({ body: `x${family.repeat(400)}` });
  await board.expectDrawn();
  const pieces = await board.post().getByRole('paragraph').locator('span').allTextContents();
  expect(pieces.length).toBeGreaterThan(5);
  for (const piece of pieces) expect(piece).toMatch(new RegExp(`^x?(${family})+$`, 'u'));
});

test('a long signed address stays whole', async ({ board }) => {
  const address = `https://files.example.org/report.pdf?signature=${'0af3'.repeat(90)}`;
  await board.show({ body: `Get ${address} today.` });
  await expect(board.post().getByRole('link')).toHaveText(`${address} (files.example.org)`);
  await expect(board.post().getByRole('link').locator('span')).toHaveText('(files.example.org)');
});

test('paragraphs of scripts without spaces stay whole', async ({ board }) => {
  const paragraphs = [
    '\u8fd9\u5468\u7684\u9000\u6b3e\u6bd4\u4e0a\u5468\u591a\uff0c',
    '\u8fd4\u91d1\u306f\u5148\u9031\u3088\u308a\u5897\u3048\u307e\u3057\u305f\u3002',
    '\u0e01\u0e32\u0e23\u0e04\u0e37\u0e19\u0e40\u0e07\u0e34\u0e19\u0e21\u0e32\u0e01\u0e02\u0e36\u0e49\u0e19',
  ].map((sentence) => sentence.repeat(150));
  await board.show({ body: paragraphs.join('\n\n') });
  await expect(board.post().getByRole('paragraph')).toHaveText(paragraphs);
  await expect(board.post().getByRole('paragraph').locator('span')).toHaveCount(0);
});

// Each is about 64 KB. Whether it is drawn or shows its source, the page must stay usable.
const LONG = [
  '$a ',
  '\\(a ',
  '\\[a ',
  '$$\n',
  '\\[\n',
  '```math\n',
  '```math\n\n',
  '$$a',
  '$$a\n',
  '\\[\n\n',
  '$$a\n\n',
  '$$\n$$a\n',
  '$x^2$ ',
  'a\n',
  '<br ',
  '> ',
  'a b c d e f\n\n',
  '@a ',
  '<b> ',
  '[a](x:y) ',
  '<br>',
  '`a` ',
  '[a](http://a.b) ',
  '- a\n',
  '- a\n\n',
  '| a\n',
  '# a\n',
  '> a\n\n',
  '***\n',
  '1. a\n  - b\n',
  'a',
  '\u202e\u0301',
  '[',
  '![',
  '&amp;',
  '~~a ',
  '<',
  'http://a.b ',
];

for (const piece of LONG) {
  test(`no long block: ${JSON.stringify(piece)} up to 64 KB`, async ({ board }) => {
    expect(await board.longestBlock({ body: kilobytes64(piece) })).toBeLessThan(1000);
  });
}

// A row is itself, four cells and the code in one of them: six elements. The head has five, and
// the box, the table and its two parts are four. The pipes inside the cells separate nothing.
const longTable = (rows: number) =>
  `| a | b | c | d |\n| - | - | - | - |\n${'| 1 \\| 2 | `3\\|4` | 5 | 6 |\n'.repeat(rows)}`;

for (const [name, indent] of [
  ['alone', ''],
  ['in a quote', '> '],
  ['in a list', '  '],
] as const) {
  test(`a table ${name} is drawn up to 5,000 elements`, async ({ board }) => {
    const wrap = (table: string) =>
      table.replaceAll(/^(?=.)/gm, indent).replace(/^ {2}/, name === 'in a list' ? '- ' : '');
    const largest = wrap(longTable(831));
    expect(await board.longestBlock({ body: largest })).toBeLessThan(1000);
    await board.expectDrawn();
    await expect(board.post().getByRole('cell', { name: '1 | 2' }).last()).toBeVisible();

    const tooLarge = wrap(longTable(832));
    await board.show({ body: tooLarge });
    await board.expectSource(tooLarge);
  });
}

test('a long log under a heading is no table', async ({ board }) => {
  await board.show({ body: `Nightly run\n---\n${'copied one file\n'.repeat(4000)}` });
  await board.expectDrawn();
  await expect(board.post().getByRole('heading')).toHaveText('Nightly run');
});

test('90 nested quotes are still drawn', async ({ board }) => {
  await board.show({ body: '> '.repeat(90) + 'deep' });
  await board.expectDrawn();
  await expect(board.post().getByRole('paragraph')).toHaveText('deep');
});

test('50 ordinary comments do not block the page', async ({ board }) => {
  const body = `Tried this on **the staging copy**. The job reads \`orders.created_at\`, so older orders are skipped.

- reproduced with 12 orders
- the same 3 by hand

| order | age | refunded |
| --- | ---: | :---: |
| 8812 | 31 | no |
| 8820 | 44 | no |

> The job was written before partial refunds existed.

\`\`\`sql
UPDATE refunds SET state = 'queued' WHERE state = 'skipped';
\`\`\`

See [the runbook](https://example.org/runbook). @heron can you check the other region?
`;
  const comments = Array.from({ length: 50 }, (_, index) => ({
    id: `comment ${index}`,
    body,
    mentions: ['heron'],
  }));
  expect(await board.longestBlock(...comments)).toBeLessThan(100);
  await expect(board.page.locator('.hljs-string')).toHaveCount(100);
});
