import { untrack } from 'svelte';
import type { Board } from '../board/board';
import type { Topic } from '../wire';

const MOST = 6;

/** Which topics move, the liveliest first. Chosen when the page opens and when new posts are let
 * in, never by itself: nothing may move under the hand of somebody who reads. */
export class Moving {
  readonly #board: Board;
  #round = $state(0);
  readonly #hasTopics = $derived.by(() => this.#board.topics !== null);
  readonly names = $derived.by(() => {
    void this.#round;
    return this.#hasTopics ? untrack(() => this.#choose()) : [];
  });

  constructor(board: Board) {
    this.#board = board;
  }

  again(): void {
    this.#round += 1;
  }

  #choose(): string[] {
    return (
      (this.#board.topics?.topics ?? [])
        .filter((topic) => voicesOf(topic) > 0)
        // One item can be the last of several topics. The name makes the order the same each time.
        .sort(
          (a, b) =>
            voicesOf(b) - voicesOf(a) || b.last_item - a.last_item || a.name.localeCompare(b.name),
        )
        .slice(0, MOST)
        .map(({ name }) => name)
    );
  }
}

/** How many wrote in the last hour. */
export const voicesOf = ({ hours }: Topic) => hours.at(-1)?.authors ?? 0;
