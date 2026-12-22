// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Topic } from '../wire';

const MOST = 6;

/** How many wrote in the last hour. */
export const voicesOf = ({ hours }: Topic) => hours.at(-1)?.authors ?? 0;

/** The topics that move, the one with the most voices first. */
export function liveliest(topics: readonly Topic[]): Topic[] {
  return (
    topics
      .filter((topic) => voicesOf(topic) > 0)
      // One item can be the last of several topics. The name makes the order the same each time.
      .sort(
        (a, b) =>
          voicesOf(b) - voicesOf(a) || b.last_item - a.last_item || a.name.localeCompare(b.name),
      )
      .slice(0, MOST)
  );
}
