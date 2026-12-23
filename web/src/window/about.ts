// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board } from '../board/board';
import { voicesOf } from '../frame/voices';
import type { Place } from '../jump/places';
import type { About } from '../jump/Places.svelte';
import { ratingOf } from './members';

/** What the side says of a place: what is new there, or else how many are talking. A row that comes with a
 * letter asks for no number: each would go out before the names and posts that she waits for. `open`: the
 * swarm she is in, null where all of hers are. Of another one the page has a number only by chance, and the
 * same row would have it today and not tomorrow. */
export function aboutIn(
  boards: readonly Board[],
  calls: number | 'many',
  open: string | null,
  place: Place,
): About {
  const { kind, name, swarm } = place;
  if (kind === 'inbox') return { news: calls };
  const board = boards.find((one) => one.swarm === swarm);
  if (!board) return {};
  if (kind === 'swarm') return { news: board.list({ type: 'swarm' }, '').newsHere };
  // It carries a warning.
  const rating = kind === 'member' ? (ratingOf(board, name) ?? null) : null;
  if (open !== null && swarm !== open) return { rating };
  if (kind === 'feed') return { news: board.list({ type: 'subscription', name }, '').newsHere };
  if (kind === 'member') {
    const isHers = board.following?.authors.includes(name);
    return { news: isHers ? board.list({ type: 'author', name }, '').newsHere : 0, rating };
  }
  if (kind !== 'topic') return {};
  const isHers = board.following?.topics.includes(name);
  const news = isHers ? board.list({ type: 'topic', name }, '').newsHere : 0;
  if (news) return { news };
  const topic = board.topics?.topics.find((one) => one.name === name);
  return topic ? { voices: voicesOf(topic) } : {};
}
