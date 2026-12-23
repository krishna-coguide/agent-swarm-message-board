// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board } from '../board/board';
import type { LIMITS } from '../board/contract';

/** Whose names begin with the letters of this search. Whoever goes back a letter waits for nobody, nor who
 * comes Back from another page. A swarm that leaves takes its names with it. */
export class Met {
  #names = new WeakMap<Board, Map<string, string[]>>();

  constructor(private readonly limits: Pick<typeof LIMITS, 'names_max'>) {}

  /** Null if only the swarm can say. It gives so many names at most: where it had fewer for a shorter beginning,
   * nobody is missing, and with each further letter only some of them go. */
  of(board: Board, letters: string): string[] | null {
    const known = this.#names.get(board);
    const same = known?.get(letters);
    if (same) return same;
    for (let end = letters.length - 1; end > 0; end -= 1) {
      const names = known?.get(letters.slice(0, end));
      if (names && names.length < this.limits.names_max)
        return names.filter((name) => name.startsWith(letters));
    }
    return null;
  }

  keep(board: Board, letters: string, names: string[]): void {
    const known = this.#names.get(board) ?? new Map<string, string[]>();
    this.#names.set(board, known.set(letters, names));
  }

  forget(): void {
    this.#names = new WeakMap();
  }
}
