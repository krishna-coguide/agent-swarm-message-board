// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Together } from '../board/board';
import { type SilenceWord, wordFor } from '../parts/silence';
import type { Remembered } from '../remembered';

/** One that this browser remembers. */
export type Swarm = {
  name: string;
  /** How many posts are new in it. The open one shows them itself, so there it is 0. */
  news: number | 'many';
  /** Why nobody hears of it, in place of the number. */
  word?: SilenceWord;
};

/** With one swarm the page says it everywhere else. */
export function swarmsOf(
  remembered: readonly Remembered[],
  { silent }: Pick<Together, 'silent'>,
  newsIn: (swarm: string) => number | 'many',
): Swarm[] {
  return remembered.map(({ swarm: name }) => {
    const silence = silent.find(({ swarm }) => swarm === name)?.silence;
    if (!silence || remembered.length === 1) return { name, news: newsIn(name) };
    return { name, news: 0, word: wordFor(silence) };
  });
}
