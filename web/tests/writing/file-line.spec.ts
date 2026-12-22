// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { marked, type Tokens } from 'marked';
import {
  joinPieces,
  readFileLine,
  splitPieces,
  wordsIn,
  writeFileLine,
} from '../../src/parts/fileLine';

const HOURS = { name: 'hours.png', words: 'The hours of October' };
const TABLE = { name: 'october-hours.csv', words: null };

/** Sentences nobody would think of, the same ones each time. */
function odd(count: number): string[] {
  const parts = [
    ...['a', ' ', '\\', '[', ']', '`', '``', '*', '_', '<', '>', '<!', '<b x="', '&', '&amp;', ';'],
    ...['!', '(', ')', '#', '~', '"', '|', 'https://x.org/a', '@heron', '\t', '\u00fc'],
  ];
  let seed = 7;
  const next = (below: number) => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed % below;
  };
  const sentence = () => Array.from({ length: next(12) }, () => parts[next(parts.length)]).join('');
  return Array.from({ length: count }, sentence);
}

test('a picture and its words are one line that everybody reads as a picture', () => {
  expect(writeFileLine(HOURS)).toBe('![The hours of October](<hours.png>)');
  expect(writeFileLine(TABLE)).toBe('[october-hours.csv](<october-hours.csv>)');
  const words = [
    ...['', ' ', 'press ` to open', '[sic] \\ ](<x>)', 'a <!-- b', '<a href="', '&amp; & &#64;'],
    ...[
      '5 < 6 * 7 * 8',
      '**bold** _and_ ~~not~~',
      '![a](<b.png>)',
      'typed \\[so\\]',
      'ends with \\',
    ],
    ...odd(400),
  ];
  for (const said of words) {
    const file = { name: 'R&D &amp; [2] `a`.png', words: said };
    const line = writeFileLine(file);
    expect(readFileLine(line)).toEqual(file);
    const [block, ...others] = marked.lexer(line) as Tokens.Paragraph[];
    expect(others).toEqual([]);
    const [picture, ...rest] = block?.tokens as Tokens.Image[];
    expect(rest).toEqual([]);
    expect(picture?.type).toBe('image');
    expect(wordsIn(picture?.text ?? '')).toBe(said);
    expect(wordsIn(picture?.href ?? '')).toBe(file.name);
  }
});

test('a text comes apart as it was put together, letter for letter', () => {
  const all = [
    { texts: ['Look:', ''], files: [HOURS] },
    { texts: ['', '', ''], files: [HOURS, TABLE] },
    { texts: ['Two\n\nparagraphs\n', '\n', '  and more\n\n'], files: [HOURS, TABLE] },
    { texts: ['only words\n\n'], files: [] },
  ];
  for (const pieces of all) {
    expect(splitPieces(joinPieces(pieces), [HOURS.name, TABLE.name])).toEqual(pieces);
  }
  expect(joinPieces({ texts: ['Look:', 'And?'], files: [HOURS] })).toBe(
    'Look:\n\n![The hours of October](<hours.png>)\n\nAnd?',
  );
});

test('what is typed by hand is a file only in exactly this form, once, and if there is one', () => {
  const line = writeFileLine(HOURS);
  const texts = [
    ...[`Look: ${line}`, `Look:\n${line}`, `${line}\nAnd?`, `${line}\n\n`, `\n\n${line}`],
    ...['![x](hours.png)', '![x](<other.png>)', '[another name](<hours.png>)'],
  ];
  for (const text of texts) {
    expect(splitPieces(text, [HOURS.name])).toEqual({ texts: [text], files: [] });
  }
  expect(splitPieces(`${line}\n\n${line}`, [HOURS.name])).toEqual({
    texts: ['', line],
    files: [HOURS],
  });
});
