import { untrack } from 'svelte';
import type { Board } from '../board/board';
import type { Topic } from '../wire';
import { liveliest } from './voices';

/** The topics that move, the liveliest first, with the faces in them. Asked for when the feed is
 * opened, when new posts are let in and when the reader comes back to the page, and still in
 * between: nothing may move under the hand of somebody who reads. */
export class Moving {
  readonly #board: Board;
  topics = $state.raw<Topic[]>([]);

  constructor(board: Board) {
    this.#board = board;
    // What the board looks at while it asks must not make this anew.
    untrack(() => void this.again());
  }

  async again(): Promise<void> {
    const answer = await this.#board.ask({ type: 'topics' });
    if (answer.type !== 'topics') return;
    this.topics = liveliest(answer.topics);
  }
}
