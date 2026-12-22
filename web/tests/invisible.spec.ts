import { expect, test } from '@playwright/test';
import { countIn, countInTree, kindsIn } from '../src/markdown/hidden';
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
