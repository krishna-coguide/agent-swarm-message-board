// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { countIn, countInTree, kindsIn, unturned } from '../src/markdown/hidden';
import { Post } from '../src/markdown/post';

const SPACE = '\u200b';

test('what belongs where it stands is not counted, everything else is', () => {
  for (const [what, text, count] of [
    ['a rainbow flag', '\u{1f3f3}\ufe0f\u200d\u{1f308}', 0],
    ['a farmer', '\u{1f469}\u{1f3fd}\u200d\u{1f33e}', 0],
    ['a warning sign', 'Careful \u26a0\ufe0f', 0],
    ['a sign in its plain form', '\u00a9\ufe0e 2026', 0],
    ['Persian', '\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645', 0],
    ['Hindi', '\u0915\u094d\u200d\u0937', 0],
    ['a mark behind Hebrew and its "!"', '\u05e9\u05dc\u05d5\u05dd!\u200f', 0],
    ['a Hebrew name in English', 'by \u2068\u05d3\u05e0\u05d4\u2069 today', 0],
    ['Khmer', '\u1781\u17d2\u1789\u17bb\u17c6\u200b\u1791\u17c5', 0],
    ['a soft hyphen in a word', 'Donau\u00addampf\u00adschiff', 0],
    ['one in an address', 'https://shop.example/pay\u00adment', 1],
    ['one between all letters', 'p\u00ada\u00ady', 2],
    ['a row of one kind', `safe${SPACE.repeat(40)}`, 40],
    ['two kinds in turn', `safe${'\u200b\u200c'.repeat(20)}`, 40],
    ['a row behind an emoji', `\u{1f600}${'\ufe00\ufe01'.repeat(8)}`, 16],
    ['a joiner in English', 'pay\u200dment', 1],
    ['a blank letter', 'dana\u3164', 1],
    ['a mark of direction in English', 'user\u200ename', 1],
    ['a mark that Unicode calls Arabic', 'Pay \u2067 \u061c100 - 1\u2069 \u061c euros', 4],
    ['a mark after a Hebrew vowel', '\u05d0\u05ea\u05b8\u200f!', 0],
    ['a mark after an Arabic vowel and a full stop', '\u0643\u064f.\u200f', 0],
    ['control characters', 'pay\u0001\u007fment', 2],
    ['a tab and a line end', 'pay\tment\r\n', 0],
  ] as const) {
    expect(countIn(text), what).toBe(count);
  }
  expect(kindsIn(`\u200c${SPACE.repeat(2)}`)).toEqual([
    '2 zero-width spaces',
    '1 joiner or separator',
  ]);
});

test('what turns the reading is drawn only where writing needs it', () => {
  const HELLO = '\u05e9\u05dc\u05d5\u05dd';
  for (const [text, drawn] of [
    ['Pay \u2067100 - 1\u2069 euros', 'Pay 100 - 1 euros'],
    ['Pay \u202b100 - 1\u202c euros', 'Pay 100 - 1 euros'],
    ['Pay \u200f100 - 1 euros', 'Pay 100 - 1 euros'],
    // By its script this mark is Arabic, but it is no letter.
    ['Pay \u061c\u2067100 - 1\u2069 euros', 'Pay 100 - 1 euros'],
    [`\u200fPay 100 to A, not ${HELLO} B.`, `Pay 100 to A, not ${HELLO} B.`],
    [`${HELLO}!\u200f`, `${HELLO}!\u200f`],
    [`${HELLO}, \u2066a - 1\u2069.`, `${HELLO}, \u2066a - 1\u2069.`],
  ] as const) {
    expect(unturned(text)).toBe(drawn);
  }
});

test('a sign longer than any writing needs is shown sign by sign', () => {
  const ACCENT = '\u0301';
  for (const [text, shown] of [
    ['\u0915\u094d'.repeat(9), '\u200b\u0915\u094d'.repeat(9)],
    // Two of the pictures stand among the simple letters.
    ['\u00a9\u200d\u00ae\u200d'.repeat(9), '\u200b\u00a9\u200d\u200b\u00ae\u200d'.repeat(9)],
    // Khmer, which not every browser counts as one.
    ['\u1780\u17d2'.repeat(9), '\u200b\u1780\u17d2'.repeat(9)],
    [`a${ACCENT.repeat(11)}`, `\u200ba${ACCENT}${`\u200b\u25cc${ACCENT}`.repeat(10)}`],
    ['o\u0364\u0363', '\u200bo\u0364\u200b\u25cc\u0363'],
    ...[
      `a${ACCENT.repeat(10)}`,
      'o\u0364',
      '\u0928\u094d\u0924\u094d\u0930\u094d\u092f\u093e',
      '\u{1f469}\u{1f3fd}\u200d\u2764\ufe0f\u200d\u{1f48b}\u200d\u{1f468}\u{1f3fb}',
    ].map((honest) => [honest, honest] as const),
  ] as const) {
    expect(unturned(text)).toBe(shown);
    // A text of a post is asked twice.
    expect(unturned(shown)).toBe(shown);
  }
});

test('a post is counted wherever it can hide something', () => {
  for (const [body, file] of [
    [`a${SPACE}b`],
    [SPACE],
    [`# ${SPACE}`],
    [`- **a${SPACE}b**`],
    [`| a${SPACE}b |\n|---|`],
    [`\`a${SPACE}b\``],
    ['Run `pay\u00adment`'],
    [`\`\`\`sh\na${SPACE}b\n\`\`\``],
    [`\`\`\`sh ${SPACE}\na\n\`\`\``],
    [`<!-- a${SPACE}b -->`],
    [`https://shop.example/${SPACE}`],
    [`[a]\n\n[a]: https://shop.example "b${SPACE}"`],
    // The words of these are closed up, so that nothing parts them from the site.
    [`[a ${SPACE}](https://shop.example)`],
    [`[${SPACE}a](https://shop.example)`],
    [`[a \u3164](https://shop.example)`],
    [`[a](https://shop.example "b ${SPACE}")`],
    [`[a](https://shop.example/${SPACE})`],
    [`[a](https://shop.example/pay\u00adment)`],
    [`![a ${SPACE}](https://shop.example/9.png)`],
    [`See ![a ${SPACE}](https://shop.example/9.png)`],
    [`![a ${SPACE}](9.png)`, '9.png'],
    [`See [a ${SPACE}](9.png)`, '9.png'],
  ]) {
    expect(countInTree(new Post(body ?? '', [], file ? [file] : []).blocks), body).toBe(1);
  }
});
