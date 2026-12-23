// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board } from '../board/board';
import type { Topic } from '../wire';

const MOST = 6;

/** A topic and the board of its swarm, without which its name says nothing. */
export type PlacedTopic = { readonly board: Board; readonly topic: Topic };

/** How many wrote in the last hour. */
export const voicesOf = ({ hours }: Topic) => hours.at(-1)?.authors ?? 0;

/** The topics that move, the one with the most voices first. */
export function liveliest(topics: readonly Topic[]): Topic[] {
  return topics
    .filter((topic) => voicesOf(topic) > 0)
    .sort((a, b) => byVoices(a, b))
    .slice(0, MOST);
}

/** The same over several swarms. */
export function liveliestOf(placed: readonly PlacedTopic[]): PlacedTopic[] {
  return placed
    .filter(({ topic }) => voicesOf(topic) > 0)
    .sort((a, b) => byVoices(a.topic, b.topic, a.board.swarm.localeCompare(b.board.swarm)))
    .slice(0, MOST);
}

/** The number of an item says nothing beside one of another swarm, so the swarm comes before it. One
 * item can be the last of several topics. The name makes the order the same each time. */
const byVoices = (a: Topic, b: Topic, bySwarm = 0): number =>
  voicesOf(b) - voicesOf(a) ||
  b.last - a.last ||
  bySwarm ||
  b.last_item - a.last_item ||
  a.name.localeCompare(b.name);
