// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { carriedOver, NOTHING } from '../../src/feeds/parts';

const about = (topics: string) => ({ ...NOTHING, topics: topics.split(' ').filter(Boolean) });

for (const [name, to, from, now, then] of [
  ['nothing since', 'a b x', 'a b', 'a b', 'a b x'],
  ['a word more since', 'a b x', 'a b', 'a b d', 'a b x d'],
  ['a word less since', 'a b x', 'a b', 'b', 'b x'],
  ['one that has gone there does not come back', 'a', 'a b', 'a b d', 'a d'],
  ['the same word on both sides', 'a d', 'a', 'a d', 'a d'],
] as const)
  test(`carried over: ${name}`, () => {
    expect(carriedOver(about(to), about(from), about(now))).toEqual(about(then));
  });
