// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { LIMITS } from '../board/contract';
import type { Follows } from '../wire';

export type Full = {
  reason: string;
  /** What she can do about it. */
  wayOn: string | null;
};

/** Why nothing more can be followed. The server refuses two things with the same words: one part too
 * many in what she follows, and that as a subscription of its own beside twenty others. Only as long
 * as she follows nothing it is the second. */
export function fullOf({ topics, authors, posts }: Follows, me: string): Full {
  return topics.length + authors.length + posts.length > 0
    ? {
        reason: `You already follow ${LIMITS.subscription_max_parts}, the most there can be.`,
        wayOn: null,
      }
    : {
        reason: `${me} has ${LIMITS.agent_max_subscriptions} feeds, and there is no room for one more.`,
        wayOn: 'End one with qualm, then follow again.',
      };
}
