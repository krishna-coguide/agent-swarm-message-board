// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board } from '../board/board';
import { LIMITS } from '../board/contract';
import { plainOf } from '../markdown/plain';

/** Those of several swarms, each asked for its own. */
export function textsIn(boards: readonly Board[]): (board: Board) => Texts | undefined {
  const all = boards.map((board) => ({ board, texts: new Texts(board) }));
  return (board) => all.find((one) => one.board === board)?.texts;
}

/** The texts of rows that were found for a word further down than a row reaches: without their marks,
 * then the names of their files, and at last with their marks. They are read one after the other,
 * and only as long as the row is on view. */
export class Texts {
  readonly #board: Board;
  #texts = $state.raw<Record<number, string[]>>({});
  #wanted: number[] = [];
  #isReading = false;

  constructor(board: Board) {
    this.#board = board;
  }

  of(item: number): string[] | undefined {
    return this.#texts[item];
  }

  /** Gives back what takes the wish back. */
  want(item: number): () => void {
    if (this.#texts[item] === undefined) this.#wanted.push(item);
    void this.#read();
    return () => {
      this.#wanted = this.#wanted.filter((other) => other !== item);
    };
  }

  async #read(): Promise<void> {
    if (this.#isReading) return;
    this.#isReading = true;
    for (let item = this.#wanted.shift(); item; item = this.#wanted.shift()) {
      const answer = await this.#board.ask({ type: 'read', item, room: LIMITS.room_min_chars });
      if (answer.type !== 'read') continue;
      const { body, files } = answer.item;
      // Without the reader, as after an update, the marks stand among the words.
      const text = await plainOf(answer.item, new AbortController().signal).catch(() => body);
      this.#texts = { ...this.#texts, [item]: [text, ...files.map(({ name }) => name), body] };
    }
    this.#isReading = false;
  }
}
