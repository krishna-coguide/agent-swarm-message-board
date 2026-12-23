// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { Post } from '../src/markdown/post';
import type { Inline } from '../src/markdown/tree';

// Reading needs no page, so none is opened.
const read = (body: string) => new Post(body, []).blocks;
const isUnbroken = (body: string) => JSON.stringify(read(body)).includes('"kind":"unbroken"');

const kilobytes64 = (piece: string) => piece.repeat(Math.floor(65_000 / Buffer.byteLength(piece)));
const row = '| 8812 | Oslo | 31 | 40.00 | open | no |\n';

const PROSE =
  'The **export** runs at noon, see [the runbook](https://example.org/run). \u05d4\u05d9\u05d9\u05e6\u05d5\u05d0 \u05e8\u05e5 **\u05d1\u05e6\u05d4\u05e8\u05d9\u05d9\u05dd**, 8812. ';

const HONEST = {
  'one paragraph of 64 KB in two languages': kilobytes64(PROSE),
  'a list item of 30 KB': `- Notes:\n${'  the export writes one file for each shop\n'.repeat(700)}`,
  'a table of 1,500 rows': `| a | b | c | d | e | f |\n${'| - '.repeat(6)}|\n${row.repeat(1_500)}`,
  'a list of 5,000 numbers': Array.from({ length: 5_000 }, (_, at) => `${at + 1}. pack\n`).join(''),
  'nine long paragraphs in Hebrew':
    `${'\u05d4\u05d4\u05d7\u05d6\u05e8 \u05e2\u05dc 8812 refund, '.repeat(150)}\n\n`.repeat(9),
  'a heart right before a long address': `\u2764\ufe0fhttps://example.com/${'a/'.repeat(300)}`,
  'a log under a heading': `Nightly run\n---\n\n${'copied one file\n\n'.repeat(3_500)}`,
};

test('honest posts are read whole', () => {
  for (const [name, body] of Object.entries(HONEST)) expect(isUnbroken(body), name).toBe(false);
});

test('the full stop behind a link stands behind it in each line, whichever way that runs', () => {
  const lines = ['See [this](https://a.example).', '\u05d0 [\u05d1](https://a.example).'];
  const inBox = { kind: 'link', sign: '.' };
  const words = { kind: 'turning', children: [{ text: '\u05d1' }, { text: '.' }] };
  const inWords = { kind: 'link', children: [words] };
  for (const [body, links] of [
    [lines.join('<br>'), [inBox, inWords]],
    [lines.toReversed().join('<br>'), [inWords, inBox]],
  ] as [string, object[]][]) {
    const [paragraph] = read(body);
    const [part] = paragraph && 'children' in paragraph ? (paragraph.children as Inline[]) : [];
    const inlines = part?.kind === 'turning' ? part.children : [];
    expect(inlines.filter(({ kind }) => kind === 'link')).toMatchObject(links);
  }
  // To a browser this semicolon is a letter, and here the only one that makes the line run its way.
  const [list] = read('[\u05d0](https://a.example)\u061b [\u05d1](https://b.example).');
  expect(JSON.stringify(list)).toContain('"text":"\u061b "');
});

test('only what can turn has a place of its own, and in one there is not too much', () => {
  const places = (body: string) => {
    const [block] = new Post(body, [], ['a.pdf']).blocks;
    const parts = block && 'children' in block ? (block.children as Inline[]) : [];
    return parts.flatMap((part) => (part.kind === 'turning' ? [part.children.length] : []));
  };
  const code = '`a` '.repeat(1_000);
  // The sign behind the heart turns nothing.
  expect(places(`Fine \u2764\ufe0f ${code}`)).toEqual([]);
  expect(places('&#1488; `a`')).toEqual([2]);
  expect(places('[a](https://example.com "\u05d0") `a`')).toHaveLength(1);
  // 300 in each of three, and the rest.
  expect(places(`\u05d0 ${code}`)).toHaveLength(4);
  expect(places(`\u05d0 **${code}**`)).toHaveLength(4);
  // So are the words of a link or a file, wherever the letter stands. A file's count outside as well.
  for (const [box, count] of [
    ['https://example.com', 4],
    ['a.pdf', 4 + 2],
  ] as const) {
    const parts = JSON.stringify(new Post(`\u05d0 [${code}](${box})`, [], ['a.pdf']).blocks);
    expect(parts.match(/"isBlock":true/g), box).toHaveLength(count);
  }
  // No word is torn: the letter goes along with the code that it stands at.
  const [paragraph] = read(`${'`a` '.repeat(300)}and \u05dc\`b\``);
  expect(paragraph).toMatchObject({
    children: [{}, { children: [{ text: '\u05dc' }, { text: 'b' }] }],
  });
  // The words of a file stand in the line once it has gone. Four of each: two places and two others.
  expect(places(`See ${'[\u05d0 `a`](a.pdf) '.repeat(150)}`)).toHaveLength(2);
});

test('a mark has its partner in the same line, or is not drawn', () => {
  const pair = (text: string) => `\u2067${text}\u2069`;
  const drawn = (body: string) => JSON.stringify(read(body)).match(/(?<="drawn":")[^"]*/g);
  expect(drawn(`\u05d0 ${pair('a\nb **c**')}`)).toBe(null);
  expect(drawn(`\u05d0 ${pair('a<br>b')}`)).toEqual(['\u05d0 a', 'b']);
  // The end of what is taken out ends nothing else.
  expect(drawn('\u05d0 \u202ba \u202eb\u202c c\u202c')).toEqual(['\u05d0 \u202ba b c\u202c']);
  expect(drawn(`\`\`\`\n${pair('\u05d0\n\u05d1')}\n\`\`\``)).toEqual(['\u05d0\\n\u05d1']);
});

test('letters in two directions without a space are not read, and the rest of the post is', () => {
  const letters = 'a\u05d0'.repeat(300);
  for (const [name, body] of Object.entries({
    'a paragraph': `**Look:** ${letters}`,
    'a ticked paragraph': `- [x] ${letters}\n\n- [ ] short`,
  })) {
    const post = `${body}\n\n**after**`;
    expect(isUnbroken(post), name).toBe(true);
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
