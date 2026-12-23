// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board } from '../board/board';
import { voicesOf } from '../frame/voices';
import type { Place } from '../jump/places';
import type { About } from '../jump/Places.svelte';
import { ratingOf } from './members';

/** What the side says of a place: what is new there, or else how many are talking. A row that comes with a
 * letter asks for no number: each would go out before the names and posts that she waits for. */
export function aboutIn(boards: readonly Board[], calls: number | 'many', place: Place): About {
  const { kind, name, swarm } = place;
  if (kind === 'inbox') return { news: calls };
  const board = boards.find((one) => one.swarm === swarm);
  if (!board) return {};
  if (kind === 'swarm') return { news: board.list({ type: 'swarm' }, '').newsHere };
  if (kind === 'feed') return { news: board.list({ type: 'subscription', name }, '').newsHere };
  if (kind === 'member') {
    const isHers = board.following?.authors.includes(name);
    const news = isHers ? board.list({ type: 'author', name }, '').newsHere : 0;
    return { news, rating: ratingOf(board, name) ?? null };
  }
  if (kind !== 'topic') return {};
  const isHers = board.following?.topics.includes(name);
  const news = isHers ? board.list({ type: 'topic', name }, '').newsHere : 0;
  if (news) return { news };
  const topic = board.topics?.topics.find((one) => one.name === name);
  return topic ? { voices: voicesOf(topic) } : {};
}
