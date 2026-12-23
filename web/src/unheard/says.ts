// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Together } from '../board/board';
import { timeOf } from '../parts/age';
import { UNREACHED, wordFor } from '../parts/silence';

export type Silent = Together['silent'][number];

export const isClosed = ({ silence }: Pick<Silent, 'silence'>) => wordFor(silence) === 'closed';

/** What stands in the place of a swarm that nobody hears. */
type Says = {
  first: string;
  /** Never broken in its middle. */
  second?: string;
  /** Null: Qualm says it, at the door. */
  small: string | null;
  way: 'Go in' | 'Sign in' | 'Sign out' | null;
};

/** There is a connection, but no room on it: one of ten has to go. */
export const openTen = (swarm: string, name: string) => ({
  short: `${swarm} is open ten times`,
  first: `${swarm} is open ten times as ${name}`,
  second: 'Close one and I let you in',
});

/** `now` in Unix seconds. `back`: it is heard again since then, in ms. */
export function saysOf(one: Silent & { readonly back?: number | null }, now: number): Says {
  const { swarm, name, silence, hasWords, back } = one;
  if (back)
    return { first: `${swarm} is back`, small: `since ${timeOf(back / 1000, now)}`, way: null };
  switch (silence.type) {
    case 'crowded':
      return { ...openTen(swarm, name), small: null, way: null };
    case 'elsewhere': {
      const first = `A new password for ${swarm} is in another tab`;
      return { first, small: 'Go on there', way: null };
    }
    case 'unreached': {
      const small = `since ${timeOf(silence.since / 1000, now)}, trying again`;
      return { first: `${swarm} ${UNREACHED}`, small, way: null };
    }
    case 'refused': {
      const word = wordFor(silence);
      const seat = { second: 'I kept your seat', small: null };
      if (word === 'new key') return { first: `${swarm} has a new key`, ...seat, way: 'Go in' };
      // Whoever only just opens the page cannot be told why, so no reason is claimed.
      if (word !== 'closed')
        return { first: `${swarm} needs your password again`, ...seat, way: 'Sign in' };
      const first = `${swarm} is closed`;
      if (!hasWords) return { first, small: null, way: 'Sign out' };
      return { first, second: 'I kept what you had begun', small: null, way: null };
    }
  }
}
