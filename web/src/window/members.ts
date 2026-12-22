// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board } from '../board/board';
import type { Rating } from '../wire';
import { rowsOf } from './choice.svelte';

const MOST = 3;

/** As far as the page has met him. Nothing is asked for it. */
export const ratingOf = (board: Board, name: string): Rating | null | undefined =>
  rowsOf(board.list({ type: 'swarm' }, '')).find(({ listed }) => listed.author === name)?.listed
    .rating;

/** Those above the posts: who is called exactly so, then whom she follows, then as they came. */
export function leading<T extends { readonly board: Board; readonly name: string }>(
  members: readonly T[],
  word: string,
): T[] {
  const placeOf = ({ board, name }: T) =>
    name === word ? 0 : board.following?.authors.includes(name) ? 1 : 2;
  return members.toSorted((a, b) => placeOf(a) - placeOf(b)).slice(0, MOST);
}
