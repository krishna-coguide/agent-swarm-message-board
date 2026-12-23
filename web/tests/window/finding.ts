// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { aboutIn } from '../../src/window/about';
import { IN_WINDOW } from '../../src/jump/places';
import { LIMITS } from '../../src/board/contract';
import { Met } from '../../src/jump/met';
import { Jump } from '../../src/jump/search.svelte';
import { addressOf, type View } from '../../src/router';
import { Hits, inOne } from '../../src/window/hits.svelte';
import type { ScriptedBoard } from './scripted.svelte';

/** As `Swarm` does it for one swarm alone. Made with the page. */
export function findIn(board: ScriptedBoard, view: () => View | null): Hits {
  const { swarm } = board;
  const feed = { type: 'swarm' } as const;
  const words = () => view()?.words ?? '';
  const searched = inOne(
    swarm,
    () => board,
    () => view()?.source ?? feed,
  );
  const jump: Jump = new Jump({
    together: {
      boards: [board],
      hears: () => board.offlineSince === null,
      lit: {},
      met: new Met(LIMITS),
    },
    open: swarm,
    at: () => board,
    words,
    address: () => addressOf(swarm, { source: view()?.source ?? feed, words: '', item: null }),
    isTopics: () => false,
    below: () => hits.below,
    near: () => hits.near,
    others: () => hits.others,
    hasPosts: (at) => hits.hasAnswered(at),
    list: { id: 'found', cut: IN_WINDOW },
    hrefBelow: (goal) =>
      addressOf(swarm, {
        source: feed,
        words: words(),
        item: goal.kind === 'post' ? goal.item : null,
      }),
  });
  const hits: Hits = new Hits({
    searched: () => searched,
    words,
    jump: () => jump,
    about: (place) => aboutIn([board], 0, swarm, place),
  });
  return hits;
}
