import { untrack } from 'svelte';
import type { Board } from '../board/board';
import type { Row, Source, Topic } from '../wire';

const FEED: Source = { type: 'swarm' };
const INBOX: Source = { type: 'inbox' };
const MOST_LEADS = 3;
const MOST_MOVING = 6;
const FIRST_RANKED = 50;
const FULL_PAGE = 50;

/** What stands first in the feed and which topics move. Chosen when the page opens and when new
 * posts are let in, never by itself: nothing may move under the hand of somebody who reads. */
export class Choice {
  readonly #board: Board;
  /** The open post stays where it is, although it has been read by now. */
  readonly #isOpen: (item: number) => boolean;
  #ranked = $state.raw<number[] | null>(null);
  readonly #hasRows = $derived.by(
    () => this.#board.list(FEED, '').rows !== null && this.#board.list(INBOX, '').rows !== null,
  );
  readonly #hasTopics = $derived.by(() => this.#board.topics !== null);

  /** The numbers of the posts under each heading. Null until all of it is known. */
  readonly leads = $derived.by(() => {
    const ranked = this.#ranked;
    return ranked && this.#hasRows ? untrack(() => this.#leads(ranked)) : null;
  });
  /** The names of the topics, the liveliest first. */
  readonly moving = $derived.by(() => {
    void this.#ranked;
    return this.#hasTopics ? untrack(() => this.#moving()) : [];
  });

  constructor(board: Board, isOpen: (item: number) => boolean) {
    this.#board = board;
    this.#isOpen = isOpen;
    void this.again();
  }

  async again(): Promise<void> {
    const answer = await this.#board.ask({ type: 'ranked', source: FEED, after: null });
    this.#ranked =
      answer.type === 'ranked'
        ? answer.rows.slice(0, FIRST_RANKED).map(({ row }) => row.listed.item)
        : [];
  }

  #leads(ranked: number[]): { forYou: number[]; agreed: number[] } {
    const isNews = (row: Row) =>
      isUnread(this.#board, row) ||
      (row.listed.author !== this.#board.me && this.#isOpen(row.listed.item));
    const numbers = (rows: Row[]) => rows.slice(0, MOST_LEADS).map(({ listed }) => listed.item);
    const forYou = numbers((this.#board.list(INBOX, '').rows ?? []).filter(isNews));
    // A post that still waits behind "3 new" does not come in here by another way.
    const newest = this.#board.list(FEED, '').rows?.[0]?.listed.item ?? 0;
    const agreed = ranked
      .filter((item) => item <= newest && !forYou.includes(item))
      .map((item) => this.#board.row(item))
      .filter((row) => row !== undefined)
      .filter((row) => balanceOf(row) > 0 && isNews(row))
      .sort((a, b) => balanceOf(b) - balanceOf(a));
    return { forYou, agreed: numbers(agreed) };
  }

  #moving(): string[] {
    return (
      (this.#board.topics?.topics ?? [])
        .filter((topic) => voicesOf(topic) > 0)
        // One item can be the last of several topics. The name makes the order the same each time.
        .sort(
          (a, b) =>
            voicesOf(b) - voicesOf(a) || b.last_item - a.last_item || a.name.localeCompare(b.name),
        )
        .slice(0, MOST_MOVING)
        .map(({ name }) => name)
    );
  }
}

const balanceOf = ({ listed: { votes } }: Row) => votes.up - votes.down;

/** How many wrote in the last hour. */
export const voicesOf = ({ hours }: Topic) => hours.at(-1)?.authors ?? 0;

export const isUnread = (board: Board, row: Row) =>
  row.listed.author !== board.me && !board.isRead(row);

/** How many rows of the Inbox are unread, with those that still wait. `many`: a full page. */
export function unreadIn(board: Board): number | 'many' {
  const { rows, waiting } = board.list(INBOX, '');
  if (waiting === 'many') return 'many';
  const unread = (rows ?? []).slice(0, FULL_PAGE).filter((row) => isUnread(board, row)).length;
  return unread + waiting >= FULL_PAGE ? 'many' : unread + waiting;
}
