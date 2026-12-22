// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Remembered } from '../remembered';
import type { Session } from './board';
import { Kept } from './kept';

/** What signing out of a swarm would lose. `unconfirmed`: sent, and nobody knows whether it is
 * stored. It counts before `begun`, which is everything else she has put in. */
export type Stake = 'nothing' | 'begun' | 'unconfirmed';

/** `writing` is what this page holds of the swarm. What another tab has kept is seen too, but asked
 * for only now: this is not reactive. */
export function stakeIn({ swarm, name }: Remembered, writing: Session['writing']): Stake {
  const kept = new Kept(swarm, name);
  const sents = writing?.unsettled ?? [];
  const isUnconfirmed =
    kept.letters().some(({ refusal }) => !refusal) ||
    sents.some(({ state }) => state.type !== 'refused' && state.type !== 'queued');
  if (isUnconfirmed) return 'unconfirmed';
  return kept.hasTexts || sents.length > 0 || writing?.unkept ? 'begun' : 'nothing';
}
