// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { untrack } from 'svelte';
import type { Board, List } from '../board/board';
import { LIMITS } from '../board/contract';
import { isNewer, type Opened } from '../board/kept';
import { MAX_NEW_PAGES } from '../board/list';
import type { Look } from '../board/list.svelte';
import type { Mark, Named } from '../board/named';
import { once } from '../board/once.svelte';
import type { Follows, Row, Source } from '../wire';
import { Best } from '../window/best.svelte';
import { isUnread } from '../window/choice.svelte';
import { NOTHING } from './parts';

/** With more than so many the number says only that. */
const MANY = MAX_NEW_PAGES * LIMITS.feed_max_rows;

/** What stands there while she reads in one of her feeds, Following among them. The rows and the words
 * they are made of change together, and only by her press or out of her sight, whoever has changed the
 * feed meanwhile. */
export class Reading {
  /** How far she had read, and when, before she came now. Null: this browser does not know. */
  readonly before: Opened | null;
  /** The rows by time, and the same ones in the other order. `left`: those below the line that she had
   * not read when the first of them came. */
  private stands: { list: List; best: Best; left?: readonly Row[] };
  /** She wants to see the older ones too. */
  private wantsEarlier = $state.raw(false);
  /** How far it went when she first saw it now. */
  private arrived: Look | null = null;
  /** Whether a row stands above the line is settled when it comes, and not again when she has read it. */
  private readonly settled: Record<number, boolean> = {};
  private renewing = new AbortController();
  private readonly stop: () => void;

  constructor(
    private readonly board: Board,
    readonly name: string,
    /** Rows have come in, by whichever way. */
    private readonly onrenewed: () => void,
  ) {
    this.before = board.lastOpened(name);
    this.stands = $state.raw(this.withBest(this.newest()));
    this.stop = $effect.root(() => {
      $effect(() => this.readOn());
    });
  }

  /** She has gone. */
  leave(): void {
    this.renewing.abort();
    this.stop();
  }

  get best(): Best {
    return this.stands.best;
  }

  private get list(): List {
    return this.stands.list;
  }

  /** The words that what stands there is made of. */
  get follows(): Follows {
    return this.list.follows ?? NOTHING;
  }

  /** One that has just been made in a terminal can have rows before this page has heard of it, and has not
   * ended. */
  readonly isEnded = $derived.by(() => {
    const { feeds } = this.board;
    return this.list.follows !== null && feeds !== null && !feeds.has(this.name);
  });

  /** Without a last time there is no line to stand above. */
  readonly hasLine = $derived.by(() => (this.before?.looked ?? null) !== null);

  /** The feed is another one than what stands there. */
  private readonly isChanged = $derived.by(() => this.newest() !== this.list);

  private readonly rows = $derived.by(() => {
    const { rows, follows } = this.list;
    // Coming after them, its words would push them down.
    const isUnknown = follows === null && this.board.feeds === null;
    return isUnknown || rows === 'gone' ? null : rows;
  });

  /** Those above the line, or all of them if there is none. Null until they are there. */
  readonly fresh = $derived.by(() =>
    this.hasLine ? (this.rows?.filter((row) => this.isAbove(row)) ?? null) : this.rows,
  );

  /** Those below it, once she has asked for them. */
  readonly earlier = $derived.by(() =>
    this.hasLine && this.wantsEarlier ? (this.rows?.filter((row) => !this.isAbove(row)) ?? []) : [],
  );

  /** Where nothing is new, whether she has read by now what was left below the line. Null: nothing
   * was. */
  readonly below = $derived.by((): 'unread' | 'read' | null => {
    const { board, earlier, stands } = this;
    if (this.fresh?.length !== 0 || earlier.length === 0) return null;
    const isLeft = (row: Row) => isUnread(board, row);
    stands.left ??= untrack(() => earlier.filter(isLeft));
    if (stands.left.length === 0) return null;
    return stands.left.some(isLeft) ? 'unread' : 'read';
  });

  /** There is an order to choose, also where none of them is new. */
  readonly hasOrders = $derived.by(() => (this.rows?.length ?? 0) > 1 && !this.best.isRefused);

  /** Every new one stands above the line. Before that it would not be true. */
  readonly isWhole = $derived.by(() => {
    const last = this.rows?.at(-1);
    return this.rows !== null && !(last && this.list.hasMore && this.isAfter(last.listed));
  });

  readonly hasEarlier = $derived.by(() => {
    if (!this.hasLine || !this.rows || this.wantsEarlier) return false;
    return this.list.hasMore || this.rows.some((row) => !this.isAbove(row));
  });

  /** How many more there would be if it were made anew now. Once the feed has ended none is added. */
  readonly waiting = $derived.by((): number | 'many' => {
    const { list } = this;
    if (!this.isChanged) return list.waiting;
    const { loaded, hasMore } = this.newest();
    if (!loaded) return list.waiting;
    const count = loaded.filter((row) => this.isMissing(row)).length;
    const isCut = hasMore && this.isPast(loaded);
    return isCut || count > MANY ? 'many' : count;
  });

  /** Where more comes by itself: another number each time some have come, also if none of them is shown.
   * Null: nothing comes by itself. */
  readonly end = $derived.by(() => {
    if (!this.rows || !this.list.hasMore) return null;
    return !this.hasLine || this.wantsEarlier || !this.isWhole ? this.rows.length : null;
  });

  more(): void {
    if (this.end !== null) this.list.more();
  }

  showEarlier(): void {
    this.wantsEarlier = true;
    if (this.earlier.length === 0) this.list.more();
  }

  /** She sees what stands there. */
  opened(): void {
    const look = this.list.opened();
    this.arrived ??= look;
  }

  choose(isBest: boolean): void {
    this.best.isChosen = isBest;
    this.catchUp();
  }

  /** Only by a press of hers, or while the list is out of her sight. */
  catchUp(): void {
    if (this.isChanged) void this.renew();
  }

  /** What waits comes in, and if the feed is another one by now, so do its words. Until the new rows are
   * there the old ones stay, and if they never come. */
  async renew(): Promise<void> {
    this.renewing.abort();
    this.renewing = new AbortController();
    const { signal } = this.renewing;
    if (!this.isChanged) {
      this.list.letIn();
      this.onrenewed();
      void this.best.again();
      return;
    }
    const list = await once(() => {
      const newest = this.newest();
      return Array.isArray(newest.rows) ? newest : null;
    }, signal);
    const next = this.withBest(list);
    const { best } = next;
    const isReady = () => !this.best.isChosen || best.items !== null || best.isRefused || null;
    await once(isReady, signal);
    if (this.best.isChosen && best.isRefused) return;
    best.isChosen = this.best.isChosen;
    this.stands = next;
    // It can be out of her sight. Whether she sees it says `opened`.
    list.letInUnopened();
    this.onrenewed();
  }

  private get source(): Source {
    return { type: 'subscription', name: this.name };
  }

  private withBest(list: List): { list: List; best: Best } {
    return { list, best: new Best(this.board, this.source, list) };
  }

  private newest(): List {
    return this.board.list(this.source, '');
  }

  /** It holds until she comes again, also for a list that is made anew. */
  private isAfter(row: Mark): boolean {
    const from = this.hasLine ? this.before : (this.arrived?.upTo ?? null);
    return from !== null && isNewer(row, from);
  }

  private isAbove(row: Row): boolean {
    const { listed } = row;
    const known = this.settled[listed.item];
    if (known !== undefined) return known;
    // Her own are new only if they came while she was here.
    const isHers = listed.author === this.board.me;
    const isNew = isHers
      ? listed.item > (this.arrived?.upTo.item ?? Infinity)
      : !untrack(() => this.board.isRead(row));
    const isAbove = this.isAfter(listed) && isNew;
    this.settled[listed.item] = isAbove;
    return isAbove;
  }

  private isMissing({ item, author, posted_at }: Named): boolean {
    if (author === this.board.me || !this.isAfter({ item, posted_at })) return false;
    if (this.rows?.some(({ listed }) => listed.item === item)) return false;
    const row = this.board.row(item);
    return row !== undefined && !this.board.isRead(row);
  }

  /** Below the last of them there can be more that are new. */
  private isPast(rows: readonly Named[]): boolean {
    const last = rows.at(-1);
    return last !== undefined && this.isAfter(last);
  }

  /** For the number: the first page of the new list may end before what she had read. */
  private readOn(): void {
    if (!this.isChanged) return;
    const list = this.newest();
    const { loaded, hasMore } = list;
    if (loaded && hasMore && loaded.length < MANY && this.isPast(loaded))
      untrack(() => list.more());
  }
}
