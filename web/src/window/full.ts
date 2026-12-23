// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board } from '../board/board';
import { LIMITS } from '../board/contract';
import { countOf } from '../feeds/parts';
import { addressOf, type View } from '../router';

export type Full = {
  reason: string;
  /** Where she can make room. */
  href: string;
};

const FOLLOWING: View = {
  source: { type: 'subscription', name: 'following' },
  words: '',
  item: null,
};

/** Why nothing more can be followed. Null as soon as something can. The server refuses two things with the
 * same words: one part too many in what she follows, and that as a subscription of its own beside twenty
 * others. Only as long as she follows nothing it is the second. */
export function fullOf({ following, feeds, swarm, me }: Board): Full | null {
  const href = addressOf(swarm, FOLLOWING);
  const count = following ? countOf(following) : 0;
  if (count >= LIMITS.subscription_max_parts)
    return { reason: `You already follow ${count}, the most there can be.`, href };
  const others = [...(feeds?.keys() ?? [])].filter((name) => name !== 'inbox').length;
  if (count > 0 || others < LIMITS.agent_max_subscriptions) return null;
  return { reason: `${me} has ${others} feeds, and there is no room for one more.`, href };
}
