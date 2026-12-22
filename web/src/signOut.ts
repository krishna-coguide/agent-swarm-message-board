// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Stake } from './board/stake';

const PATIENCE_MS = 10_000;

export type SigningOut = {
  /** What she is looking at: one swarm, or all that this browser remembers. */
  swarms: string[];
  /** This browser remembers more than one, so a swarm is said by its name. */
  isSeveral: boolean;
  /** What it would lose, taken together. */
  stake: () => Stake;
  /** False if the server did not say so. Then she is still signed in. */
  out: (swarm: string) => Promise<boolean>;
};

const NUMBERS = ['three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** The words for all of several swarms. */
export function allOf(count: number): string {
  return count === 2 ? 'both' : `all ${NUMBERS[count - 3] ?? count}`;
}

export async function signOutOf(swarm: string): Promise<boolean> {
  try {
    const signal = AbortSignal.timeout(PATIENCE_MS);
    return (await fetch(`/s/${swarm}/sign-out`, { method: 'POST', signal })).ok;
  } catch {
    return false;
  }
}
