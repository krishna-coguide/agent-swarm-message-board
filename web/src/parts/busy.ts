// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Queued, Sent } from '../board/board';
import { LIMITS } from '../board/contract';
import { swarms } from '../remembered';
import type { Limit } from '../wire';
import { clockOf } from './age';

type Whose = {
  swarm: string;
  /** The name it was sent under. */
  by: string;
  /** There is only a narrow place for it. */
  isShort?: boolean;
  /** In the first room nobody speaks of another swarm. */
  isInRoom?: boolean;
};

/** What a text waits for, also while the page tries it again by itself. Else all that says so would go
 * and come if it is refused once more. */
export function waitIn(state: Sent['state']): Queued | null {
  const now = state.type === 'sending' ? state.waited : state;
  return now?.type === 'queued' ? now : null;
}

/** The limit is that of one swarm, and with several she has to be told which one. */
function ownLimit({ swarm, isShort = false, isInRoom = false }: Whose): string {
  const count = `${LIMITS.agent_max_items_an_hour}${isShort ? '' : '\u00a0times'}`;
  return isInRoom || swarms().length < 2 ? count : `${count} in ${swarm}`;
}

/** What a text waits for, in two sentences. Only she waits if the limit is her own. */
export function waitOf({ limit, until, isAgain }: Queued, whose: Whose): [string, string] {
  const { swarm, by } = whose;
  return limit === 'items'
    ? [`${by} has posted ${ownLimit(whose)} this hour.`, `New ones wait until ${clockOf(until)}.`]
    : [
        `${swarm} is ${isAgain ? 'still ' : ''}very busy.`,
        `Everybody waits until ${clockOf(until)}.`,
      ];
}

/** It has waited, and goes out no more by itself. */
export const hasWaited = (state: Sent['state']): boolean =>
  state.type === 'refused' && state.refusal.code === 'over_limit';

/** Above the field two lines say why it is not there yet. */
export const isPutOff = (state: Sent['state']): boolean =>
  waitIn(state) !== null || hasWaited(state);

/** Why a text is not posted yet, once it no longer waits. */
export const lateOf = (limit: Limit, whose: Whose): string =>
  limit === 'items'
    ? `${whose.by} had posted ${ownLimit(whose)} that hour.`
    : `${whose.swarm} was very busy.`;
