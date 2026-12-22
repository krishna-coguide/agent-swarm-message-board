// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Feeds } from './press';
import { sentenceOf, spoken } from './sentence';

/** Everybody can have these two, and neither is a feed that she has named. */
export const UNNAMED = ['following', 'inbox'];

export type Said = {
  /** The first line is the one that counts, if there is anything wrong. */
  problem: string | null;
  rest: string;
  /** `Keep` can be pressed. */
  isFree: boolean;
};

/** What stands below a name while she types it. `isOdd`: a letter has just fallen out of it. */
export function saidOf(name: string, isOdd: boolean, feeds: Feeds): Said {
  const taken = takenAs(name, feeds);
  if (taken) return { ...taken, isFree: false };
  const isFree = name !== '';
  const stays = "You can't rename it later.";
  if (isOdd) return { problem: 'Letters a to z, digits and hyphens.', rest: stays, isFree };
  return { problem: null, rest: `${stays} It gets a place under Following.`, isFree };
}

function takenAs(name: string, feeds: Feeds): Pick<Said, 'problem' | 'rest'> | null {
  if (name === 'following')
    return { problem: 'Following is there already.', rest: 'It is all that you follow.' };
  if (name === 'inbox')
    return { problem: 'There is an inbox already.', rest: 'It tells you when somebody calls you.' };
  const there = feeds.get(name);
  if (!there) return null;
  return {
    problem: `There is ${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name} already.`,
    rest: spoken(sentenceOf(there)).replace(/^Tell me/, 'It tells you'),
  };
}
