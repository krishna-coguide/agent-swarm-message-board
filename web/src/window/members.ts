// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board } from '../board/board';
import type { Rating } from '../wire';
import { rowsOf } from './choice.svelte';

/** As far as the page has met him. Nothing is asked for it. */
export const ratingOf = (board: Board, name: string): Rating | null | undefined =>
  rowsOf(board.list({ type: 'swarm' }, '')).find(({ listed }) => listed.author === name)?.listed
    .rating;
