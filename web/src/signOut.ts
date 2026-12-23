// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Together } from './board/board';
import type { Stake } from './board/stake';
import { partsOf } from './files/shown';

const PATIENCE_MS = 10_000;

export type SigningOut = {
  /** What she is looking at: one swarm, or all that this browser remembers. */
  swarms: string[];
  /** This browser remembers more than one, so a swarm is said by its name. */
  isSeveral: boolean;
  /** What it would lose, taken together. */
  stake: () => ReturnType<Together['stake']>;
  /** False if the server did not say so. Then she is still signed in. */
  out: (swarm: string) => Promise<boolean>;
};

const NUMBERS = ['three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** The words for all of several swarms. */
export function allOf(count: number): string {
  return count === 2 ? 'both' : `all ${NUMBERS[count - 3] ?? count}`;
}

const CLEARED: Record<Stake, string | null> = {
  nothing: null,
  begun: 'what you have not posted',
  unconfirmed: 'words that may not have arrived',
};

type Lost = Pick<ReturnType<Together['stake']>, 'stake' | 'hasFeed' | 'changed'>;

const NAMES = new Intl.ListFormat('en-GB');

/** What goes with it. Null if nothing would be lost. */
export function clearedBy({ stake, hasFeed, changed }: Lost): string | null {
  const what = [
    CLEARED[stake],
    hasFeed ? 'the feed you have begun' : null,
    changed.length > 0 ? `the changes you have not kept in ${NAMES.format(changed)}` : null,
  ].filter((one) => one !== null);
  const last = what.pop();
  if (!last) return null;
  return `Signing out clears ${what.length > 0 ? `${what.join(', ')}, and ` : ''}${last}.`;
}

const NAME_CHARS = 24;

/** What a text that stays would go on without. Null if all its files come along. */
export function without(files: readonly string[]): string | null {
  if (files.length === 0) return null;
  const which = files.length > 2 ? `its ${files.length} files` : files.map(shortened).join(' and ');
  return `What you are writing stays, without ${which}.`;
}

/** Its ending says what it is. */
function shortened(name: string): string {
  const [stem, ending] = partsOf(name);
  const letters = [...stem];
  const room = NAME_CHARS - ending.length;
  return letters.length > room ? `${letters.slice(0, room - 1).join('')}…${ending}` : stem + ending;
}

async function signOutOf(swarm: string): Promise<boolean> {
  try {
    const signal = AbortSignal.timeout(PATIENCE_MS);
    return (await fetch(`/s/${swarm}/sign-out`, { method: 'POST', signal })).ok;
  } catch {
    return false;
  }
}

/** By swarm and name, until the server has answered. Whoever asks again waits for that answer: of two the
 * later one would clear what she has begun there since. */
const underWay = new Map<string, Promise<boolean>>();

/** Out of these, while she stays where she is. */
export const signingOut = (
  together: Pick<Together, 'stake' | 'whoIn' | 'forget'>,
  leaving: string[],
  isSeveral: boolean,
): SigningOut => ({
  swarms: leaving,
  isSeveral,
  stake: () => together.stake(leaving),
  out(swarm) {
    // Another tab may have signed in another name by the time of the answer.
    const who = together.whoIn(swarm);
    const key = `${swarm} ${who?.name}`;
    const answer =
      underWay.get(key) ??
      signOutOf(swarm).then((isOut) => {
        underWay.delete(key);
        if (isOut && who) together.forget(who);
        return isOut;
      });
    underWay.set(key, answer);
    return answer;
  },
});
