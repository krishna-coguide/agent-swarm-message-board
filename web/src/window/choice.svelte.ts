import { untrack } from 'svelte';
import type { Board, List, Refused } from '../board/board';
import type { View } from '../router';
import type { Answers, Row, Source } from '../wire';
import { Best } from './best.svelte';

const FEED: Source = { type: 'swarm' };
const INBOX: Source = { type: 'inbox' };
const MOST_LEADS = 3;
/** After more than 200 new ones. */
const MANY_LEADS = 6;
const MANY_PAGES = 10;
/** Where `places` has that of a topic read best first. There is only one at a time. */
export const BEST = 'best';

export const keyOf = ({ source, words }: View) => JSON.stringify([source, words]);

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
  /** The list whose row in the side was pressed, until it has let in what waits. */
  pressed = $state.raw<string | null>(null);
  /** Changes each time something is let in. */
  round = $state(0);
  #best: Best | null = null;
  #ranked = $state.raw<number[] | null>(null);
  /** After more than 200 new ones: what is most agreed is asked for page by page, and until all of
   * it is there only what is for the reader stands in the feed. */
  isGathering = $state(false);
  // Not state: they change only together with what is ranked.
  #isMany = false;
  #turn = 0;
  /** What stands there while the rest is gathered stays, though some of it is read meanwhile. */
  #calls: number[] | null = null;
  readonly #hasFeed = $derived.by(() => this.#board.list(FEED, '').rows !== null);
  readonly #hasInbox = $derived.by(() => this.#board.list(INBOX, '').rows !== null);

  /** The numbers of the posts under each heading. Null until all of it is known. */
  readonly leads = $derived.by(() => {
    const ranked = this.isGathering ? [] : this.#ranked;
    const hasRows = this.isGathering ? this.#hasInbox : this.#hasInbox && this.#hasFeed;
    return ranked && hasRows ? untrack(() => this.#leads(ranked)) : null;
  });

  constructor(board: Board) {
    this.#board = board;
    // What the board looks at while it asks must not make this anew.
    untrack(() => void this.again());
  }

  /** What waits in a list comes in, and the list is at its top again. Says how much that was. */
  letIn(view: View): number | 'many' {
    const { source, words } = view;
    const list = this.#board.list(source, words);
    const { waiting } = list;
    if (waiting === 0) return 0;
    const newest = rowsOf(list)[0]?.listed.item ?? 0;
    list.letIn();
    list.opened();
    this.round += 1;
    this.places[keyOf(view)] = 0;
    if (source.type === 'swarm' && !words) {
      const inbox = this.#board.list(INBOX, '');
      if (inbox.waiting) inbox.letIn();
      void this.again(waiting === 'many' ? newest : null);
    }
    // One that is only made now asks by itself.
    if (this.#best && this.#best === this.bestOf(view)) {
      this.places[BEST] = 0;
      void this.#best.again();
    }
    return waiting;
  }

  /** More than 200 have come if `since` is given, the newest one before them. */
  async again(since: number | null = null): Promise<void> {
    const turn = (this.#turn += 1);
    this.#isMany = since !== null;
    this.isGathering = this.#isMany;
    this.#calls = null;
    const ranked: number[] = [];
    let after: Answers['ranked']['next'] = null;
    for (let page = 0; page < (this.#isMany ? MANY_PAGES : 1); page += 1) {
      const answer: Answers['ranked'] | Refused = await this.#board.ask<'ranked'>({
        type: 'ranked',
        source: FEED,
        after,
      });
      if (turn !== this.#turn) return;
      if (answer.type !== 'ranked') break;
      ranked.push(...answer.rows.map(({ row }) => row.listed.item));
      after = answer.next;
      if (!after) break;
    }
    this.#ranked = ranked.filter((item) => item > (since ?? 0));
    this.isGathering = false;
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
    const isOpen = ({ listed }: Row) =>
      listed.author !== this.#board.me && listed.item === this.lastOpen;
    const isNews = (row: Row) => isUnread(this.#board, row) || isOpen(row);
    const numbers = (rows: readonly Row[], most: number) =>
      rows.slice(0, most).map(({ listed }) => listed.item);
    const inbox = this.#board.list(INBOX, '');
    const calls = rowsOf(inbox).filter((row) => inbox.isNew(row) || isOpen(row));
    if (this.#isMany) this.#calls ??= numbers(calls, calls.length);
    const forYou = this.#calls ?? numbers(calls, MOST_LEADS);
    // A post that still waits behind "3 new" does not come in here by another way.
    const newest = rowsOf(this.#board.list(FEED, ''))[0]?.listed.item ?? 0;
    const agreed = ranked
      .filter((item) => item <= newest && !forYou.includes(item))
      .map((item) => this.#board.row(item))
      .filter((row) => row !== undefined)
      .filter((row) => balanceOf(row) > 0 && isNews(row))
      .sort((a, b) => balanceOf(b) - balanceOf(a));
    return { forYou, agreed: numbers(agreed, this.#isMany ? MANY_LEADS : MOST_LEADS) };
  }
}

export const rowsOf = ({ rows }: List) => (rows === 'gone' ? [] : (rows ?? []));

const balanceOf = ({ listed: { votes } }: Row) => votes.up - votes.down;

export const isUnread = (board: Board, row: Row) =>
  row.listed.author !== board.me && !board.isRead(row);
