// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { untrack } from 'svelte';
import type { Board } from '../board/board';
import { type Placed, placedOf } from './gathered.svelte';
import type { Searched } from './hits.svelte';

type Left = {
  /** What was open last. */
  readonly last: Placed | null;
  /** What was open when the search began. */
  readonly before: Placed | null;
  /** The first one of the feed. */
  readonly inFeed: Placed | null;
};

/** What lies open beside a search if the address names nothing: what was being read, or what was opened in
 * it as long as it is found. If nothing was, its first one, or that of the feed beside an empty list. */
export function besideSearch(
  searched: Searched,
  words: string,
  { last, before, inFeed }: Left,
): Placed | null {
  const { boards } = searched;
  const { rows } = searched.list(words);
  const owes = (board: Board) => board.offlineSince === null && !searched.hasAnswered(board, words);
  const isKnown = last
    ? rows !== null && boards.includes(last.board) && searched.hasAnswered(last.board, words)
    : // All can have answered a moment before the rows are there.
      rows
      ? rows.length > 0 || !boards.some(owes)
      : boards.every(({ offlineSince }) => offlineSince !== null);
  // What is open stays until it is known, and also while she answers: her next letters would vote on
  // another post.
  if (!isKnown || (last && document.activeElement?.closest('.post form'))) return last;
  return untrack(() => {
    if (last) return searched.has(last, words) ? last : (before ?? last);
    const [first] = rows ?? [];
    return first ? placedOf(first) : inFeed;
  });
}
