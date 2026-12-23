// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board } from '../board/board';

/** Who has been found in a search, by the word. A swarm that leaves takes its names with it, and one that
 * comes has none yet and is asked for them. Not state: only the next word looks at it. */
export class Met {
  readonly #names = new WeakMap<Board, Map<string, readonly string[]>>();

  /** Null if it has not been asked. */
  of(board: Board, word: string): readonly string[] | null {
    return this.#names.get(board)?.get(word) ?? null;
  }

  keep(board: Board, word: string, names: readonly string[]): void {
    const known = this.#names.get(board) ?? new Map<string, readonly string[]>();
    this.#names.set(board, known.set(word, names));
  }
}
