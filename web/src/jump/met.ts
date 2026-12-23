// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board } from '../board/board';

/** Whose names begin with the letters of this search. Whoever goes back a letter waits for nobody, nor who
 * comes Back from another page. A swarm that leaves takes its names with it. */
export class Met {
  #names = new WeakMap<Board, Map<string, string[]>>();

  /** Null if it has not been asked. */
  of(board: Board, letters: string): string[] | null {
    return this.#names.get(board)?.get(letters) ?? null;
  }

  keep(board: Board, letters: string, names: string[]): void {
    const known = this.#names.get(board) ?? new Map<string, string[]>();
    this.#names.set(board, known.set(letters, names));
  }

  forget(): void {
    this.#names = new WeakMap();
  }
}
