// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { untrack } from 'svelte';
import { createSubscriber, SvelteMap } from 'svelte/reactivity';
import type { Follows, Place, Source } from '../wire';
import type { LiveBoard } from './board.svelte';
import type { MergedBest, MergedList, PlacedRow } from './board';
import { LIMITS } from './contract';
import { Presence } from './presence.svelte';
import { liftOf, type RankedList, RankedMerger, type RankedPart, type RankedPost } from './ranked';
import type { LiveSession } from './session.svelte';

const FEED: Source = { type: 'swarm' };

/** What is there of the order of one swarm, since the list was made. */
class Ranking {
  loaded = $state.raw<readonly Place[] | null>(null);
  next = $state.raw<Place | null>(null);
  /** In every subscription, also in one that was made in a terminal: the server lifts it. */
  follows = $state.raw<readonly Follows[]>([]);
  /** She was sent away, and the board has let go of its posts. */
  isAway = false;
  /** The newest number that its list by time had when this order was asked for. */
  since = $state.raw<number | null>(null);
  private pages = 0;
  private isAsking = false;

  constructor(readonly board: LiveBoard) {
    void this.learn();
    void this.more();
  }

  async more(): Promise<void> {
    if (this.isAsking) return;
    this.isAsking = true;
    const answer = await this.ask(this.next);
    this.isAsking = false;
    const places = answer.rows.map(({ row, rank }) => ({ rank, item: row.listed.item }));
    this.loaded = [...(this.loaded ?? []), ...places];
    this.next = answer.next;
    this.pages += 1;
  }

  /** She is back after a moment. The order stays, only the posts are fetched again. */
  async refill(): Promise<void> {
    let after: Place | null = null;
    for (let page = 0; page < this.pages; page += 1) {
      after = (await this.ask(after)).next;
      if (!after) return;
    }
  }

  private async ask(after: Place | null) {
    const answer = await this.board.ask({ type: 'ranked', source: FEED, after });
    return answer.type === 'ranked' ? answer : { rows: [], next: null };
  }

  private async learn(): Promise<void> {
    const answer = await this.board.ask({ type: 'subscriptions' });
    if (answer.type === 'subscriptions')
      this.follows = answer.subscriptions.map(({ follows }) => follows);
  }
}

class LiveRankedList implements RankedList {
  shown = $state.raw<readonly RankedPost[] | null>(null);
  hasMore = $state.raw(false);
}

/** One list, from its first piece on. Made anew it is another one, and what was asked for the old one
 * changes nothing any more. */
class Making {
  readonly list = new LiveRankedList();
  readonly rankings = new SvelteMap<string, Ranking>();
  readonly merger: RankedMerger;

  constructor(parts: () => readonly RankedPart[]) {
    this.merger = new RankedMerger(this.list, parts, LIMITS.feed_max_rows);
  }
}

/** The posts of all swarms, best first. Made when somebody first looks at it and with `again`. A swarm
 * that comes in later stands at its end. */
export class LiveBest implements MergedBest {
  isLookedAt = false;
  private readonly presence: Presence;
  private making = $state.raw(new Making(() => this.parts));
  /** The one before stays until the new one has something. */
  private shown = $state.raw<Making | null>(null);

  private readonly parts = $derived.by((): RankedPart[] =>
    this.known().flatMap((session) => {
      const { swarm, isAway } = session;
      const ranking = this.making.rankings.get(swarm);
      if (!this.presence.inside.includes(session) && !(isAway && ranking)) return [];
      return {
        swarm,
        loaded: ranking?.loaded ?? null,
        isLetIn: this.feed().isLetIn(swarm),
        next: ranking?.next ?? null,
        isAwaited: this.presence.isAwaited(session),
        more: () => void ranking?.more(),
      };
    }),
  );
  /** What she has posted since stands on top until the order is made anew. */
  private readonly own = $derived.by(() =>
    this.feed().brought.filter(({ board, row: { listed } }) => {
      const since = this.shown?.rankings.get(board.swarm)?.since ?? Infinity;
      return listed.author === board.me && listed.item > since;
    }),
  );
  private readonly shownRows = $derived.by((): readonly PlacedRow[] | null => {
    const ranked = this.shown?.list.shown?.flatMap(({ swarm, item }) => {
      const board = this.presence.inside.find((session) => session.swarm === swarm)?.board;
      const row = board?.row(item);
      return board && row ? [{ board, row }] : [];
    });
    return ranked ? [...this.own, ...ranked.filter((placed) => !this.isOwn(placed))] : null;
  });
  private readonly follow = createSubscriber(() =>
    $effect.root(() => {
      this.isLookedAt = true;
      $effect(() => this.changed(this.parts));
      return () => {
        this.isLookedAt = false;
        this.presence.rest();
      };
    }),
  );

  constructor(
    private readonly known: () => readonly LiveSession[],
    /** The list by time. What waits there does not come in here by another way. */
    private readonly feed: () => Pick<MergedList, 'brought' | 'isLetIn'>,
  ) {
    this.presence = new Presence(known);
  }

  get rows(): readonly PlacedRow[] | null {
    this.follow();
    return this.shownRows;
  }

  get hasMore(): boolean {
    this.follow();
    return this.shown?.list.hasMore ?? false;
  }

  /** Another one each time the order on view is. Null before the first. */
  get order(): object | null {
    this.follow();
    return this.shown;
  }

  get isComing(): boolean {
    this.follow();
    return this.shown !== this.making;
  }

  reasonFor(placed: PlacedRow): { topic: string } | 'author' | null {
    // She knows why.
    if (this.isOwn(placed)) return null;
    const { board, row } = placed;
    return liftOf(this.shown?.rankings.get(board.swarm)?.follows ?? [], row);
  }

  again(): void {
    this.making = new Making(() => this.parts);
  }

  more(): void {
    this.making.merger.more();
    this.presence.waitFor(this.making.merger.awaited());
  }

  private isOwn({ board, row }: PlacedRow): boolean {
    return this.own.some((own) => own.board === board && own.row.listed.item === row.listed.item);
  }

  private changed(parts: readonly RankedPart[]): void {
    untrack(() => {
      this.presence.hear(parts);
      const { making } = this;
      this.askThem(making);
      making.merger.changed();
      if (making.list.shown) this.shown = making;
      this.presence.waitFor(making.merger.awaited());
    });
  }

  private askThem({ rankings }: Making): void {
    for (const { swarm, board, isAway } of this.known()) {
      const ranking = rankings.get(swarm);
      if (board && ranking?.board !== board) rankings.set(swarm, new Ranking(board));
      else if (!board && !isAway) rankings.delete(swarm);
      else if (ranking) {
        if (ranking.isAway && board) void ranking.refill();
        ranking.isAway = isAway;
      }
      // At once, or as soon as that list is there, from its top.
      const list = board?.list(FEED, '');
      const made = rankings.get(swarm);
      if (made && list?.loaded && list.waiting !== 'many') made.since ??= list.loaded[0]?.item ?? 0;
    }
  }
}
