// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board } from '../board/board';

const MOST = 3;

/** Those above the posts: who is called exactly so, then whom she follows, then as they came. */
export function leading<T extends { readonly board: Board; readonly name: string }>(
  members: readonly T[],
  word: string,
): T[] {
  const placeOf = ({ board, name }: T) =>
    name === word ? 0 : board.following?.authors.includes(name) ? 1 : 2;
  return members.toSorted((a, b) => placeOf(a) - placeOf(b)).slice(0, MOST);
}
