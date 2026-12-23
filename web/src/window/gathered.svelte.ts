// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { untrack } from 'svelte';
import type { Board, MergedList, PlacedRow, Together } from '../board/board';
import { FromEach, PATIENCE_MS } from '../board/fromEach.svelte';
import { once } from '../board/once.svelte';
import type { Row } from '../wire';
import { rowsOf } from './choice.svelte';

const FEED = { type: 'swarm' } as const;
const INBOX = { type: 'inbox' } as const;
const MOST_CALLS = 3;
const MOST_SWARMS = 5;

/** A post or comment in one of several swarms. The number alone says nothing. */
export type Placed = { readonly board: Board; readonly item: number };

export const isSame = (one: Placed | null, other: Placed | null): boolean =>
  one !== null && other !== null && one.board === other.board && one.item === other.item;

/** The post that lies open, also where she came for a comment on it. Null until that is known. */
export function postOf(open: Placed | null): Placed | null {
  if (!open) return null;
  const { board, item } = open;
  const kind = board.row(item)?.listed.kind;
  if (kind) return kind.type === 'comment' ? { board, item: kind.on } : open;
  const { post } = board.thread(item);
  return post && post !== 'gone' ? { board, item: post.item } : null;
}

export const placedOf = ({ board, row }: PlacedRow): Placed => ({
  board,
  item: row.listed.item,
});

/** One row at most: that of the comment, or else that of its post. */
export const litAmong = (rows: readonly PlacedRow[], open: Placed | null): Placed | null =>
  [open, postOf(open)].find((one) => rows.some((row) => isSame(placedOf(row), one))) ?? null;

/** What a swarm could show, the first one first. */
type Offer = {
  readonly items: readonly number[];
  /** Something has come in a topic that she follows there. */
  readonly isHers: boolean;
  /** How much has come since she last opened it. */
  readonly news: number;
};

/** What stands in the feed of all swarms. Chosen when it is opened and when new posts are let in, never
 * by itself: nothing may move under the hand of somebody who reads. */
export class Gathered {
  readonly #together: Pick<Together, 'boards' | 'list'>;
  readonly #offers: FromEach<Offer>;
  /** What lies open has been read by now, and stays where it is. */
  readonly #open: () => Placed | null;
  #round = $state(0);
  /** What waited in the swarms has been let in with it. */
  #isLetIn = false;
  /** Not state. Another one stands there once a swarm has come while nobody looked. */
  #feed: MergedList | null = null;
  /** All that belongs there has its place, or has taken too long. From then on nothing comes in by
   * itself: it would push down what she is about to press. */
  #isSeen = $state(false);
  #patience: ReturnType<typeof setTimeout> | undefined;
  /** Those behind "3 more" stand there too. */
  isWhole = $state(false);

  // Not the rows themselves: they change with every vote, and what has been read would go then. And an
  // empty list is not known again for a moment when a swarm comes in.
  readonly #hasInbox = $derived.by(
    () => this.#together.list(INBOX, '').rows !== null || this.#isSeen,
  );
  readonly #calls = $derived.by((): readonly Placed[] | null => {
    void this.#round;
    return this.#hasInbox ? untrack(() => this.#chooseCalls()) : null;
  });

  readonly #each = $derived.by((): readonly Placed[] => {
    const calls = this.#calls ?? [];
    const feed = this.#together.list(FEED, '');
    const found = this.#offers.all.flatMap(({ board, answer }) => {
      const isLetIn = feed.isLetIn(board.swarm);
      // One that still waits behind "3 new" does not come in here by another way.
      const item = answer.items.find(
        (item) => isLetIn?.(item) && !calls.some((call) => isSame(call, { board, item })),
      );
      return item === undefined ? [] : [{ board, item, offer: answer }];
    });
    const { boards } = this.#together;
    const order = found.toSorted((a, b) => boards.indexOf(a.board) - boards.indexOf(b.board));
    if (order.length <= MOST_SWARMS) return order;
    // The loud ones stand under "Newest" anyway.
    return order.toSorted(
      (a, b) => Number(b.offer.isHers) - Number(a.offer.isHers) || a.offer.news - b.offer.news,
    );
  });

  /** Null until all of it is known. */
  readonly groups = $derived.by(() => {
    // All are looked at from the beginning, or a swarm that is silent would be waited for twice.
    const { rows } = this.#together.list(FEED, '');
    const calls = this.#calls;
    if (!calls || !this.#isSeen) return null;
    const each = this.isWhole ? this.#each : this.#each.slice(0, MOST_SWARMS);
    const above = [...calls, ...each];
    /** Nothing stands twice. */
    const below = (rows: readonly PlacedRow[]) =>
      rows.filter((row) => !above.some((one) => isSame(one, placedOf(row))));
    return {
      calls: rowsAt(calls),
      each: rowsAt(each),
      further: this.#each.length - each.length,
      rest: below(rows ?? []),
      below,
    };
  });

  constructor(together: Pick<Together, 'boards' | 'list'>, open: () => Placed | null) {
    this.#together = together;
    this.#open = open;
    this.#offers = new FromEach(
      () => together.boards,
      (board, signal) => offerOf(board, signal, this.#isLetIn),
      () => !this.#isSeen,
      () => {},
      () => !this.#isSeen,
    );
    void this.#offers.again();
  }

  /** What waits has been let in. */
  again(): void {
    this.#isLetIn = true;
    this.#choose();
  }

  #choose(): void {
    this.#round += 1;
    this.isWhole = false;
    void this.#offers.again();
  }

  /** In an effect: a swarm has come or gone, or has answered. */
  follow(): void {
    const feed = this.#together.list(FEED, '');
    if (this.#feed && this.#feed !== feed) untrack(() => this.#begin());
    this.#feed = feed;
    this.#offers.follow();
    // One whose posts are not among them is late already, and is not waited for once more.
    const isHere = (board: Board) =>
      this.#offers.hasAnswered(board) || board.list(FEED, '').rows === null;
    if (this.#isSeen || !this.#together.list(FEED, '').rows) return;
    const { boards } = this.#together;
    // "For you" is chosen from it, once. It gives a late swarm up a little after the feed does.
    const hasInbox = this.#together.list(INBOX, '').rows !== null;
    if (hasInbox && boards.every(isHere)) this.#isSeen = true;
    // On a slow line all of them take long, and none is late before one has answered.
    else if (boards.some((board) => this.#offers.hasAnswered(board)))
      this.#patience ??= setTimeout(() => (this.#isSeen = true), PATIENCE_MS);
  }

  /** As when it is opened: the whole list is made anew. */
  #begin(): void {
    clearTimeout(this.#patience);
    this.#patience = undefined;
    this.#isSeen = false;
    this.#isLetIn = false;
    this.#choose();
  }

  #chooseCalls(): Placed[] {
    const isOnlyFollowed = ({ board, row }: PlacedRow) =>
      Number(board.list(INBOX, '').isOnlyFollowed(row));
    const inbox = this.#together.list(INBOX, '');
    return (
      inbox.brought
        .filter((one) => inbox.isNew(one) || isSame(placedOf(one), this.#open()))
        // What is said to her comes first.
        .toSorted((a, b) => isOnlyFollowed(a) - isOnlyFollowed(b))
        .slice(0, MOST_CALLS)
        .map(placedOf)
    );
  }
}

/** As the latest answer said it, with her own vote. */
export const rowsAt = (placed: readonly Placed[]): PlacedRow[] =>
  placed.flatMap(({ board, item }) => {
    const row = board.row(item);
    return row ? [{ board, row }] : [];
  });

/** What has come since she last opened that swarm and is not read: the newest in her topics, or else
 * the best. Only the first page of its feed is looked at. `isLetIn`: what waited there comes in. */
async function offerOf(board: Board, signal: AbortSignal, isLetIn: boolean): Promise<Offer> {
  const { following, newRows, inbox } = await once(() => {
    const { following } = board;
    const [feed, inbox] = [board.list(FEED, ''), board.list(INBOX, '')];
    const { newRows } = feed;
    // After too many its rows are those from before, until it has begun anew.
    if (isLetIn && feed.waiting === 'many') return null;
    return feed.rows && inbox.rows && following ? { following, newRows, inbox } : null;
  }, signal);
  const trusted = newRows.filter(({ listed }) => !listed.rating?.badly);
  const calls = rowsOf(inbox).map(({ listed }) => listed.item);
  const itemsOf = (rows: readonly Row[]) => rows.map(({ listed }) => listed.item);
  const news = newRows.length;
  const hers = trusted.filter(
    ({ listed: { topics, votes } }) =>
      votes.down <= votes.up && topics.some((name) => following.topics.includes(name)),
  );
  // One that calls her stands above already, and then the best has to be known as well.
  const isEnough = hers.some(({ listed }) => !calls.includes(listed.item));
  if (isEnough) return { items: itemsOf(hers), isHers: true, news };
  if (trusted.length === 0) return { items: [], isHers: false, news };
  const answer = await board.ask({ type: 'ranked', source: FEED, after: null });
  const ranked = answer.type === 'ranked' ? answer.rows.map(({ row }) => row) : [];
  const isNews = ({ listed }: Row) => trusted.some((row) => row.listed.item === listed.item);
  const best = ranked.filter((row) => isNews(row) && row.listed.votes.up > row.listed.votes.down);
  return { items: [...itemsOf(hers), ...itemsOf(best)], isHers: hers.length > 0, news };
}
