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
  /** Who has spoken in a topic since, by its name. */
  #joined = $state.raw<Record<string, string[]>>({});

  constructor(board: Board) {
    this.#board = board;
    // What the board looks at while it asks must not make this anew.
    untrack(() => void this.again());
  }

  async again(): Promise<void> {
    const answer = await this.#board.ask({ type: 'topics' });
    if (answer.type !== 'topics') return;
    this.answer = answer;
    this.#joined = {};
  }

  /** What somebody has just written is seen at once, and nothing else moves for it. */
  join(name: string, topics: readonly string[]): void {
    const news = topics.filter((topic) => !this.joinedIn(topic).includes(name));
    const joined = { ...this.#joined };
    for (const topic of news) joined[topic] = [...this.joinedIn(topic), name];
    this.#joined = joined;
  }

  joinedIn(topic: string): string[] {
    return this.#joined[topic] ?? [];
  }
}
