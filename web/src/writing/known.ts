// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board, Together } from '../board/board';
import { wordFor } from '../parts/silence';
import { swarms } from '../remembered';
import type { Known } from './places';

/** Every swarm of hers, in the order of the side. `isLoaded`: nothing more comes that would change it. */
export function knownIn({
  boards,
  silent,
}: Pick<Together, 'boards' | 'silent'>): (Known & { isLoaded: boolean })[] {
  // One that is only just coming in is in neither of them, and may have the same topic.
  const names = once([...boards, ...silent, ...swarms()].map(({ swarm }) => swarm));
  return names.sort().map((swarm) => {
    const silence = silent.find((one) => one.swarm === swarm)?.silence;
    const word = silence ? wordFor(silence) : null;
    const board = boards.find((one) => one.swarm === swarm);
    // Out of reach, and nothing of it is here: nothing there can be lit.
    const isOut = word !== null;
    const nothing = { near: [], topics: [], isWhole: isOut, wroteAt: 0, isLoaded: isOut };
    return { swarm, word, ...(board ? topicsOf(board) : nothing) };
  });
}

function topicsOf(board: Board) {
  const { topics: all, following, me } = board;
  const { rows } = board.list({ type: 'author', name: me }, '');
  const hers = Array.isArray(rows) ? rows : [];
  const near = once([...(following?.topics ?? []), ...hers.flatMap(({ listed }) => listed.topics)]);
  const byTime = (all?.topics ?? []).toSorted((a, b) => b.last - a.last).map(({ name }) => name);
  const topics = once([...near, ...byTime]);
  return {
    // Whoever follows nothing and has never written there still sees where people do.
    near: near.length > 0 ? near : topics,
    topics,
    isWhole: all !== null && all.total === all.topics.length,
    wroteAt: hers[0]?.listed.posted_at ?? 0,
    isLoaded: all !== null && following !== null && rows !== null,
  };
}

const once = (names: readonly string[]) => [...new Set(names)];
