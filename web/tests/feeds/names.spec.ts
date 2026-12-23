// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { saidOf } from '../../src/feeds/names';
import { NOTHING } from '../../src/feeds/parts';

const FEEDS = new Map([
  ['morning', { ...NOTHING, topics: ['payments', 'refunds'] }],
  ['april', { ...NOTHING, authors: ['heron'], everything: true }],
]);

const FREE = "You can't rename it later. It gets a place under Following.";
for (const [name, isOdd, said] of [
  ['', false, { problem: null, rest: FREE, isFree: false }],
  ['mornin', false, { problem: null, rest: FREE, isFree: true }],
  [
    'frh',
    true,
    {
      problem: 'Letters a to z, digits and hyphens.',
      rest: "You can't rename it later.",
      isFree: true,
    },
  ],
  [
    'morning',
    true,
    {
      problem: 'There is a morning already.',
      rest: 'It tells you about payments and refunds.',
      isFree: false,
    },
  ],
  [
    'april',
    false,
    { problem: 'There is an april already.', rest: 'It tells you everything.', isFree: false },
  ],
  [
    'inbox',
    false,
    {
      problem: 'There is an inbox already.',
      rest: 'It tells you when somebody calls you.',
      isFree: false,
    },
  ],
  [
    'following',
    false,
    {
      problem: 'Following is there already.',
      rest: 'It is all that you follow.',
      isFree: false,
    },
  ],
] as const)
  test(`called "${name}"${isOdd ? ', after an odd letter' : ''}`, () => {
    expect(saidOf(name, isOdd, FEEDS)).toEqual(said);
  });
