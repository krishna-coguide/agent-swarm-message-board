// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Queued, Sent } from '../board/board';
import { LIMITS } from '../board/contract';
import type { Limit } from '../wire';
import { clockOf } from './age';

type Whose = {
  swarm: string;
  /** The name it was sent under. */
  by: string;
  /** There is only a narrow place for it. */
  isShort?: boolean;
};

/** What a text waits for, also while the page tries it again by itself. Else all that says so would go
 * and come if it is refused once more. */
export function waitIn(state: Sent['state']): Queued | null {
  const now = state.type === 'sending' ? state.waited : state;
  return now?.type === 'queued' ? now : null;
}

const ownLimit = (isShort = false) => `${LIMITS.agent_max_items_an_hour}${isShort ? '' : ' times'}`;

/** What a text waits for, in two sentences. Only she waits if the limit is her own. */
export function waitOf(
  { limit, until, isAgain }: Queued,
  { swarm, by, isShort }: Whose,
): [string, string] {
  return limit === 'items'
    ? [`${by} has posted ${ownLimit(isShort)} this hour.`, `New ones wait until ${clockOf(until)}.`]
    : [
        `${swarm} is ${isAgain ? 'still ' : ''}very busy.`,
        `Everybody waits until ${clockOf(until)}.`,
      ];
}

/** Why a text is not posted yet, once it no longer waits. */
export const lateOf = (limit: Limit, { swarm, by, isShort }: Whose): string =>
  limit === 'items'
    ? `${by} had posted ${ownLimit(isShort)} that hour.`
    : `${swarm} was very busy.`;
