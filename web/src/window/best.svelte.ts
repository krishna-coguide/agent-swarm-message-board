import { untrack } from 'svelte';
import type { Board } from '../board/board';
import type { Place, Source } from '../wire';

/** The posts of a topic, the best first, in the order of the server. Asked for when the topic is
 * opened and when new posts are let in, never by itself: nothing may move under the hand of
 * somebody who reads. */
export class Best {
  readonly #board: Board;
  readonly source: Extract<Source, { type: 'topic' }>;
  isChosen = $state(false);
  /** The server gives no order. */
  isRefused = $state(false);
  #ranked = $state.raw<number[] | null>(null);
  /** Where the next page begins. */
  next = $state.raw<Place | null>(null);

  constructor(board: Board, source: Best['source']) {
    this.#board = board;
    this.source = source;
    // What the board looks at while it asks must not make this anew.
    untrack(() => void this.again());
  }

  /** The numbers of the posts. Null until they are known. */
  get items(): number[] | null {
    const { rows } = this.#board.list(this.source, '');
    if (!this.#ranked || !rows || rows === 'gone') return null;
    // A post that still waits behind "3 new" does not come in here by another way.
    const newest = rows[0]?.listed.item ?? 0;
    return this.#ranked.filter((item) => item <= newest);
  }

  async again(): Promise<void> {
    const answer = await this.#board.ask({ type: 'ranked', source: this.source, after: null });
    this.isRefused = answer.type !== 'ranked';
    if (answer.type !== 'ranked') return;
    this.#ranked = answer.rows.map(({ row }) => row.listed.item);
    this.next = answer.next;
  }

  async more(): Promise<void> {
    const [before, after] = [this.#ranked, this.next];
    if (!before || !after) return;
    const answer = await this.#board.ask({ type: 'ranked', source: this.source, after });
    // Meanwhile the order may have been made anew.
    if (answer.type !== 'ranked' || this.#ranked !== before) return;
    const items = answer.rows.map(({ row }) => row.listed.item);
    // What has sunk since the last page comes a second time.
    this.#ranked = [...before, ...items.filter((item) => !before.includes(item))];
    this.next = answer.next;
  }
}
