// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board } from '../board/board';

/** Why a call was taken back. */
export const LOST = Symbol('the line is lost');

export function untilOnline(board: Pick<Board, 'offlineSince'>): Promise<null> {
  const { promise, resolve } = Promise.withResolvers<null>();
  const stop = $effect.root(() => {
    $effect(() => {
      if (board.offlineSince === null) resolve(null);
    });
  });
  return promise.finally(stop);
}

/** The board would send a call once more, however long the line was gone. */
export function watchLine(board: Pick<Board, 'offlineSince'>): {
  signal: AbortSignal;
  stop: () => void;
} {
  const line = new AbortController();
  const stop = $effect.root(() => {
    $effect(() => {
      if (board.offlineSince !== null) line.abort(LOST);
    });
  });
  return { signal: line.signal, stop };
}
