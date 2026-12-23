// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Remembered } from '../remembered';
import type { Refusal } from '../wire';
import type { Sent, Session } from './board';
import { Kept } from './kept';

/** What signing out of a swarm would lose. `unconfirmed`: sent, and nobody knows whether it is
 * stored. It counts before `begun`, which is everything else she has put in. */
export type Stake = 'nothing' | 'begun' | 'unconfirmed';

/** Of a text that was sent: nobody knows whether it is stored. One that waits for its turn has
 * certainly not been taken. */
export const isUnconfirmed = (text: Pick<Sent, 'state'> | { refusal: Refusal | null }): boolean =>
  'state' in text
    ? text.state.type !== 'refused' && text.state.type !== 'queued'
    : text.refusal === null;

/** `writing` is what this page holds of the swarm. What another tab has kept is seen too, but asked
 * for only now: this is not reactive. `staying`: the IDs of the texts that would not be lost. */
export function stakeIn(
  { swarm, name }: Remembered,
  writing: Session['writing'],
  staying: readonly string[] = [],
): Stake {
  const kept = new Kept(swarm, name);
  const sents = (writing?.unsettled ?? []).filter(({ id }) => !staying.includes(id));
  if ([...kept.letters(), ...sents].some(isUnconfirmed)) return 'unconfirmed';
  return kept.hasTextsBut(staying) || sents.length > 0 || writing?.unkept ? 'begun' : 'nothing';
}
