// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board } from '../board/board';
import { LIMITS } from '../board/contract';
import { addressOf, type View } from '../router';
import type { Follows } from '../wire';

export type Full = {
  reason: string;
  /** What she can do about it, or where. */
  wayOn: string | { name: string; href: string };
};

const FOLLOWING: View = {
  source: { type: 'subscription', name: 'following' },
  words: '',
  item: null,
};

/** Why nothing more can be followed. The server refuses two things with the same words: one part too
 * many in what she follows, and that as a subscription of its own beside twenty others. Only as long
 * as she follows nothing it is the second. */
export function fullOf({ topics, authors, posts }: Follows, { swarm, me }: Board): Full {
  return topics.length + authors.length + posts.length > 0
    ? {
        reason: `You already follow ${LIMITS.subscription_max_parts}, the most there can be.`,
        wayOn: { name: 'See them all', href: addressOf(swarm, FOLLOWING) },
      }
    : {
        reason: `${me} has ${LIMITS.agent_max_subscriptions} feeds, and there is no room for one more.`,
        wayOn: 'End one with qualm, then follow again.',
      };
}
