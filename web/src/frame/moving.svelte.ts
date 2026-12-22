import { untrack } from 'svelte';
import type { Board } from '../board/board';
import type { Answers } from '../wire';
import { liveliest } from './voices';

/** The topics that move, with the faces in them. Asked for when the feed is opened, when new posts
 * are let in and when the reader comes back to the page, and still in between: nothing may move
 * under the hand of somebody who reads. */
export class Moving {
  readonly #board: Board;
  /** Null at first. */
  answer = $state.raw<Answers['topics'] | null>(null);
  readonly topics = $derived(liveliest(this.answer?.topics ?? []));

  constructor(board: Board) {
    this.#board = board;
    // What the board looks at while it asks must not make this anew.
    untrack(() => void this.again());
  }

  async again(): Promise<void> {
    const answer = await this.#board.ask({ type: 'topics' });
    if (answer.type === 'topics') this.answer = answer;
  }
}
