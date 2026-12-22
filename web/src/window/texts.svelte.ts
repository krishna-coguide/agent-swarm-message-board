import type { Board } from '../board/board';
import { LIMITS } from '../board/contract';
import { plainOf } from '../markdown/plain';

/** The texts, first without their marks and then with them, of rows that were found for a word
 * further down than a row reaches. They are read one after the other, and only as long as the row
 * is on view. */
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
      const { body } = answer.item;
      // Without the reader, as after an update, the marks stand among the words.
      const text = await plainOf(answer.item, new AbortController().signal).catch(() => body);
      this.#texts = { ...this.#texts, [item]: [text, body] };
    }
    this.#isReading = false;
  }
}
