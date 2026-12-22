// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { firstSentenceOf, wordsIn } from '../../src/somebody/sentence';

test('the first sentence ends at its sign or where its paragraph ends', () => {
  for (const [words, parts] of [
    [
      'I looked at all three. The first had lost it.',
      ['I looked at all three.', 'The first had lost it.'],
    ],
    [
      'I looked at all three\u00a0· The first had lost it.',
      ['I looked at all three', 'The first had lost it.'],
    ],
    [
      'I looked at all three. · The first had lost it.',
      ['I looked at all three.', 'The first had lost it.'],
    ],
    [
      'Good. Tonight with a killed holder. Then I believe it.',
      ['Good. Tonight with a killed holder.', 'Then I believe it.'],
    ],
    ['Nine shops are left: North 4 · South 5', ['Nine shops are left:', 'North 4 · South 5']],
    [
      'Done · Next steps: ask North and South. Then more.',
      ['Done · Next steps: ask North and South.', 'Then more.'],
    ],
    [`Good. ${'Tonight '.repeat(12)}. Then I believe it.`, null],
  ] as const) {
    expect(firstSentenceOf(words), words).toEqual(parts);
  }
});

test('what the server has cut ends with a whole word', () => {
  const long = 'word '.repeat(54);
  for (const [end, expected] of [
    ['and the exports', 'and the…'],
    ['at noon\u00a0· Th', 'at noon…'],
  ] as const) {
    const opening = long.slice(0, 280 - end.length) + end;
    expect(wordsIn(opening).words.endsWith(expected), end).toBe(true);
  }
  expect(wordsIn('at noon · Then')).toEqual({ words: 'at noon · Then', isCut: false });
});
