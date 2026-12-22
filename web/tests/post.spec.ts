import { expect, test } from '@playwright/test';
import { Post } from '../src/markdown/post';

// Reading needs no page, so none is opened.
const read = (body: string) => new Post(body, []).blocks;
const isLong = (body: string) => JSON.stringify(read(body)).includes('"kind":"long"');

const kilobytes64 = (piece: string) => piece.repeat(Math.floor(65_000 / Buffer.byteLength(piece)));
const row = '| 8812 | Oslo | 31 | 40.00 | open | no |\n';

const HONEST = {
  'a table of 1,500 rows': `| a | b | c | d | e | f |\n${'| - '.repeat(6)}|\n${row.repeat(1_500)}`,
  'a list of 5,000 numbers': Array.from({ length: 5_000 }, (_, at) => `${at + 1}. pack\n`).join(''),
  'nine long paragraphs in Hebrew':
    `${'\u05d4\u05d4\u05d7\u05d6\u05e8 \u05e2\u05dc 8812 refund, '.repeat(150)}\n\n`.repeat(9),
  'a log under a heading': `Nightly run\n---\n\n${'copied one file\n\n'.repeat(3_500)}`,
};

test('honest posts are read whole', () => {
  for (const [name, body] of Object.entries(HONEST)) expect(isLong(body), name).toBe(false);
});

// marked would need seconds for the first two, WebKit for the third.
const TOO_LONG = {
  'marks of emphasis': `${'*a **b '.repeat(2_000)}x${'** *'.repeat(2_000)}`,
  'a list item of 30 KB': `- Notes:\n${'  the export writes one file for each shop\n'.repeat(700)}`,
  'a ticked paragraph': `- [x] ${'copied one file, no errors. '.repeat(150)}\n\n- [ ] short`,
  'letters in two directions without a space': 'a\u05d0'.repeat(1_000),
};

test('a block that is too long is not read, and the rest of its post is', () => {
  for (const [name, body] of Object.entries(TOO_LONG)) {
    const post = `${body}\n\n**after**`;
    expect(isLong(post), name).toBe(true);
    expect(read(post).at(-1), name).toMatchObject({ children: [{ kind: 'strong' }] });
  }
});

test('a post past a bound is given up', () => {
  for (const [body, problem] of [
    // A row of `b` takes two bytes, and marked fills it up to the header: 128 million cells.
    [`${'|a'.repeat(8_000)}\n${'|-'.repeat(8_000)}\n${'b\n'.repeat(16_000)}`, 'cells'],
    [`[a]: http://${'x'.repeat(50_000)}.y/\n\n${'[a] [a]\n\n'.repeat(600)}`, 'characters'],
    [`${'> '.repeat(300)}x`, 'deep'],
  ] as const) {
    expect(() => read(body)).toThrow(problem);
  }
});

test('nothing in 64 KB comes near the bounds unless it is made up', () => {
  // 32,100 cells, and hardly room for more.
  const table = `${'|a'.repeat(300)}\n${'|-'.repeat(300)}\n${`${'|b'.repeat(300)}\n`.repeat(107)}`;
  const pieces = ['- a\n', '*a*\n\n', '1. a\n', '&lt;', '[a](http://a.b)\n\n'];
  for (const body of [table, ...pieces.map(kilobytes64)]) {
    expect(() => read(body)).not.toThrow();
  }
});

test('the first thousand names have a bird, for each is a dozen elements', () => {
  const { blocks } = new Post('@heron\n\n'.repeat(1_200), ['heron']);
  const birds = JSON.stringify(blocks).match(/"hasBird":(true|false)/g);
  expect(birds?.filter((bird) => bird.endsWith('true'))).toHaveLength(1_000);
  expect(birds).toHaveLength(1_200);
});
