// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { untrack } from 'svelte';
import type { Board, List } from '../board/board';
import { LIMITS } from '../board/contract';
import { isNewer, type Opened } from '../board/kept';
import { MAX_NEW_PAGES } from '../board/list';
import type { Mark, Named } from '../board/named';
import { once } from '../board/once.svelte';
import type { Follows, Row } from '../wire';
import { NOTHING } from './parts';

/** With more than so many the number says only that. */
const MANY = MAX_NEW_PAGES * LIMITS.feed_max_rows;

/** What stands there while she reads in one of her feeds, Following among them. The rows and the words
 * they are made of change together, and only by her press or out of her sight, whoever has changed the
 * feed meanwhile. */
export class Reading {
  /** How far she had read, and when, before she came now. Null: this browser does not know. */
  readonly before: Opened | null;
  /** From here on it is new: what she had read before, or else what stood there when she came. It holds
   * until she comes again, also for a list that is made anew. */
  private from: Mark | null;
  private list: List;
  /** She wants to see the older ones too. */
  private wantsEarlier = $state.raw(false);
  /** Whether a row stands above the line is settled when it comes, and not again when she has read it. */
  private readonly settled: Record<number, boolean> = {};
  /** What is newer than this has come while she was here. Her own posts are new only then. */
  private seen = Infinity;
  private renewing = new AbortController();
  private readonly stop: () => void;

  constructor(
    private readonly board: Board,
    readonly name: string,
  ) {
    this.before = board.lastOpened(name);
    this.from = this.hasLine ? this.before : null;
    this.list = $state.raw(this.newest());
    this.stop = $effect.root(() => {
      $effect(() => this.readOn());
    });
  }

  /** She has gone. */
  leave(): void {
    this.renewing.abort();
    this.stop();
  }

  /** The words that what stands there is made of. */
  get follows(): Follows {
    return this.list.follows ?? NOTHING;
  }

  /** One that this page has not heard of yet can have rows already, and has not ended. */
  readonly isEnded = $derived.by(() => {
    const { feeds } = this.board;
    return this.list.follows !== null && feeds !== null && !feeds.has(this.name);
  });

  /** Without a last time there is no line to stand above. */
  readonly hasLine = $derived.by(() => (this.before?.looked ?? null) !== null);

  /** The feed is another one than what stands there. */
  private readonly isChanged = $derived.by(() => this.newest() !== this.list);

  private readonly rows = $derived.by(() => {
    const { rows } = this.list;
    return rows === 'gone' ? null : rows;
  });

  /** Those above the line, or all of them if there is none. Null until they are there. */
  readonly fresh = $derived.by(() =>
    this.hasLine ? (this.rows?.filter((row) => this.isAbove(row)) ?? null) : this.rows,
  );

  /** Those below it, once she has asked for them. */
  readonly earlier = $derived.by(() =>
    this.hasLine && this.wantsEarlier ? (this.rows?.filter((row) => !this.isAbove(row)) ?? []) : [],
  );

  /** Every new one stands above the line. Before that it would not be true. */
  readonly isWhole = $derived.by(() => {
    const last = this.rows?.at(-1);
    return this.rows !== null && !(last && this.list.hasMore && this.isAfter(last.listed));
  });

  readonly hasEarlier = $derived.by(() => {
    if (!this.hasLine || this.wantsEarlier || this.isEnded || !this.rows) return false;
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

  /** Older rows, as far as they belong to what stands there. */
  more(): void {
    if (!this.hasLine || this.wantsEarlier || !this.isWhole) this.list.more();
  }

  showEarlier(): void {
    this.wantsEarlier = true;
    if (this.earlier.length === 0) this.list.more();
  }

  /** She sees what stands there. */
  opened(): void {
    this.list.opened();
    const now = this.board.lastOpened(this.name);
    this.from ??= now;
    if (now) this.seen = Math.min(this.seen, now.item);
  }

  /** What waits comes in, and if the feed is another one by now, so do its words. Until the new rows are
   * there the old ones stay, and if they never come. */
  async renew(): Promise<void> {
    this.renewing.abort();
    this.renewing = new AbortController();
    if (this.isChanged)
      this.list = await once(() => {
        const list = this.newest();
        return Array.isArray(list.rows) ? list : null;
      }, this.renewing.signal);
    this.list.letIn();
  }

  private newest(): List {
    return this.board.list({ type: 'subscription', name: this.name }, '');
  }

  private isAfter(row: Mark): boolean {
    return this.from !== null && isNewer(row, this.from);
  }

  private isAbove(row: Row): boolean {
    const { listed } = row;
    const known = this.settled[listed.item];
    if (known !== undefined) return known;
    const isHers = listed.author === this.board.me;
    const isNew = isHers ? listed.item > this.seen : !untrack(() => this.board.isRead(row));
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
  private pages = 0;
  private readOn(): void {
    if (!this.isChanged) {
      this.pages = 0;
      return;
    }
    const list = this.newest();
    const { loaded, hasMore } = list;
    if (!loaded || !hasMore || !this.isPast(loaded) || this.pages >= MAX_NEW_PAGES - 1) return;
    this.pages += 1;
    untrack(() => list.more());
  }
}
