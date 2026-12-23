// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Together } from './board/board';
import type { Stake } from './board/stake';
import { partsOf } from './files/shown';
import { signInOf } from './remembered';

const PATIENCE_MS = 10_000;

export type Lost = ReturnType<Together['stake']>;

export type SigningOut = {
  /** What she is looking at: one swarm, or all that this browser remembers. */
  swarms: string[];
  /** This browser remembers more than one, so a swarm is said by its name. */
  isSeveral: boolean;
  /** What it would lose, taken together. */
  stake: () => Lost;
  /** False if the server did not say so. Then she is still signed in. */
  out: (swarm: string) => Promise<boolean>;
};

const NUMBERS = ['three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** The words for all of several swarms. */
export function allOf(count: number): string {
  return count === 2 ? 'both' : `all ${NUMBERS[count - 3] ?? count}`;
}

const CLEARED: Record<Stake, string> = {
  begun: 'what you have not posted',
  unconfirmed: 'words that may not have arrived',
};

const NAMES = new Intl.ListFormat('en-GB');

/** What goes, each by itself. The files are of a post that stays. */
export const goesWith = ({ stakes, hasFeed, changed }: Lost): string[] => [
  ...stakes,
  ...(hasFeed ? ['feed'] : []),
  ...changed.map((name) => `feed ${name}`),
];

/** What goes with it. Null if nothing would be lost. */
export function clearedBy({ stakes, hasFeed, changed }: Lost): string | null {
  const what = stakes.map((stake) => CLEARED[stake]);
  if (hasFeed) what.push('the feed you have begun');
  if (changed.length > 0) what.push(`the changes you have not kept in ${NAMES.format(changed)}`);
  const last = what.pop();
  if (!last) return null;
  return `Signing out clears ${what.length > 0 ? `${what.join(', ')}, and ` : ''}${last}.`;
}

const NAME_CHARS = 24;

/** What a text that stays would go on without. Null if all its files come along. It stands below what
 * goes, if something does. */
export function without(lost: Lost): string | null {
  const { files } = lost;
  const [first, second] = files.map(shortened);
  if (first === undefined) return null;
  const others = files.length > 2 ? `${files.length - 1} more files` : second;
  const which = others === undefined ? first : `${first} and ${others}`;
  const post = goesWith(lost).length > 0 ? 'But the post' : 'The post';
  return `${post} with ${which} stays, without ${others === undefined ? 'it' : 'them'}.`;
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
  together: Pick<Together, 'stake' | 'whoIn' | 'forget' | 'letIn'>,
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
    const before = who && signInOf(who);
    const answer =
      underWay.get(key) ??
      signOutOf(swarm).then((isOut) => {
        underWay.delete(key);
        if (!isOut || !who) return isOut;
        // Signed in again in another tab since, she has begun things that nobody has asked about. They
        // stay, and only the cookie may have gone with this answer.
        const now = signInOf(who);
        if (now && now !== before) together.letIn(swarm);
        else together.forget(who);
        return isOut;
      });
    underWay.set(key, answer);
    return answer;
  },
});
