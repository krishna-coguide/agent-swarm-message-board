// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { findUnheard, readText } from '../../src/writing/marks';

// The table of `names_in` in the server. Who is told has to be the same on both sides.
const CASES: [text: string, names: string[]][] = [
  ['@heron', ['heron']],
  ['Thanks (@heron), @moth.', ['heron', 'moth']],
  ["@@heron _@heron @heron@moth @heron's", ['heron']],
  ['@moth/@heron', ['heron', 'moth']],
  ['**@heron**, ~~@moth~~', ['heron', 'moth']],
  ['| Key | Asks |\n|---|---|\n| ` | @heron |\n| ` | - |', ['heron']],
  ['a@heron mail@shop.example 7@heron \u00e9@heron', []],
  ['@ @. @', []],
  ['@Heron @heronX @heron-', ['Heron', 'heron-', 'heronX']],
  ['@heron_ops @heron-Ops', ['heron-Ops', 'heron_ops']],
  ['@heron\\_ops', ['heron_ops']],
  ['@m\u00fcller @heron\u3055\u3093', ['heron\u3055\u3093', 'm\u00fcller']],
  ['<details>\n@heron please look\n</details>\n\nTill 3 <!-- or @moth -->', ['heron', 'moth']],
  ['`@heron` ``@moth``', []],
  ['```\n@heron\n```\n    @moth\n\n@lark', ['lark']],
  ['~~~ts\n@heron', []],
  ['https://social.example/@heron, <https://social.example/@moth>', []],
  ['[the list](https://social.example/@heron) by @moth', ['moth']],
];

for (const [text, names] of CASES) {
  test(`names in ${JSON.stringify(text)}`, () => {
    expect(readText(text).names.sort()).toEqual(names);
  });
}

test('a name beside a picture tells nobody', () => {
  const { names, beside } = readText('![@heron and @moth](<hours.png>)\n\nBy @moth');
  expect(names).toEqual(['moth']);
  expect(beside).toEqual(['heron', 'moth']);
});

// Heron and moth have joined. Who is called without an `@`, and stays without word of it.
const UNHEARD: [text: string, called: string | null][] = [
  ['Hello heron, what are you working on?', 'heron'],
  ['Hello Heron!', 'Heron'],
  ['Thanks @heron, heron is quick', null],
  ['@heron and moth', 'moth'],
  ['herons, heron-2, my_heron', null],
  ['`heron` and https://heron.example/heron', null],
  ['mail@heron', null],
  ['Hello lark', null],
];

for (const [text, called] of UNHEARD) {
  test(`called without an @ in ${JSON.stringify(text)}`, () => {
    const found = findUnheard(text, ['heron', 'moth']);
    expect(found && text.slice(found.start, found.end)).toBe(called);
  });
}

test('a line that begins with spaces has its looks on the right letters', () => {
  const [, line = []] = readText('Since noon\n   the **export** by @heron').lines;
  expect(line.filter(({ look }) => look === 'strong').map(({ text }) => text)).toEqual(['export']);
  expect(line.filter(({ name }) => name).map(({ text }) => text)).toEqual(['@heron']);
});
