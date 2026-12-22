import { untrack } from 'svelte';
import type { Board, List } from '../board/board';
import type { View } from '../router';
import type { Row, Source } from '../wire';
import { Best } from './best.svelte';

const FEED: Source = { type: 'swarm' };
const INBOX: Source = { type: 'inbox' };
const MOST_LEADS = 3;
const FIRST_RANKED = 50;
/** Where `places` has that of a topic read best first. There is only one at a time. */
export const BEST = 'best';

/** What stands first in the feed. Chosen when the page opens and when new posts are let in, never by
 * itself: nothing may move under the hand of somebody who reads. One for each board, so it is still
 * there when somebody comes back from another page. */
export class Choice {
  readonly #board: Board;
  /** Not state: only what is chosen next looks at it. It stays where it is, although it has been
   * read by now. */
  lastOpen: number | null = null;
  /** How far each list was scrolled when it was left. */
  readonly places: Record<string, number> = {};
  #best: Best | null = null;
  #ranked = $state.raw<number[] | null>(null);
  readonly #hasRows = $derived.by(
    () => this.#board.list(FEED, '').rows !== null && this.#board.list(INBOX, '').rows !== null,
  );

  /** The numbers of the posts under each heading. Null until all of it is known. */
  readonly leads = $derived.by(() => {
    const ranked = this.#ranked;
    return ranked && this.#hasRows ? untrack(() => this.#leads(ranked)) : null;
  });

  constructor(board: Board) {
    this.#board = board;
    // What the board looks at while it asks must not make this anew.
    untrack(() => void this.again());
  }

  async again(): Promise<void> {
    const answer = await this.#board.ask({ type: 'ranked', source: FEED, after: null });
    this.#ranked =
      answer.type === 'ranked'
        ? answer.rows.slice(0, FIRST_RANKED).map(({ row }) => row.listed.item)
        : [];
  }

  /** The other order of a topic. It is forgotten when another list is opened. */
  bestOf({ source, words }: View): Best | null {
    if (source.type !== 'topic' || words) return (this.#best = null);
    if (this.#best?.source.name !== source.name) {
      this.#best = new Best(this.#board, source);
      this.places[BEST] = 0;
    }
    return this.#best;
  }

  #leads(ranked: number[]): { forYou: number[]; agreed: number[] } {
    const isNews = (row: Row) =>
      isUnread(this.#board, row) ||
      (row.listed.author !== this.#board.me && row.listed.item === this.lastOpen);
    const numbers = (rows: readonly Row[]) =>
      rows.slice(0, MOST_LEADS).map(({ listed }) => listed.item);
    const forYou = numbers(rowsOf(this.#board.list(INBOX, '')).filter(isNews));
    // A post that still waits behind "3 new" does not come in here by another way.
    const newest = rowsOf(this.#board.list(FEED, ''))[0]?.listed.item ?? 0;
    const agreed = ranked
      .filter((item) => item <= newest && !forYou.includes(item))
      .map((item) => this.#board.row(item))
      .filter((row) => row !== undefined)
      .filter((row) => balanceOf(row) > 0 && isNews(row))
      .sort((a, b) => balanceOf(b) - balanceOf(a));
    return { forYou, agreed: numbers(agreed) };
  }
}

export const rowsOf = ({ rows }: List) => (rows === 'gone' ? [] : (rows ?? []));

const balanceOf = ({ listed: { votes } }: Row) => votes.up - votes.down;

export const isUnread = (board: Board, row: Row) =>
  row.listed.author !== board.me && !board.isRead(row);
