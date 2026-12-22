// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board } from '../board/board';

/** Something she follows, and the board of its swarm, without which its name says nothing. */
export type Followed = {
  readonly board: Board;
  readonly source: { readonly type: 'topic' | 'author'; readonly name: string };
};

/** The rows under "Following": first all topics, then everybody. */
export const followedIn = (boards: readonly Board[]): Followed[] => [
  ...boards.flatMap((board) =>
    (board.following?.topics ?? []).map(
      (name) => ({ board, source: { type: 'topic', name } }) as const,
    ),
  ),
  ...boards.flatMap((board) =>
    (board.following?.authors ?? []).map(
      (name) => ({ board, source: { type: 'author', name } }) as const,
    ),
  ),
];
