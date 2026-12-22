import { untrack } from 'svelte';
import { createSubscriber, SvelteMap } from 'svelte/reactivity';
import type { Follows, Place, Source } from '../wire';
import type { LiveBoard } from './board.svelte';
import type { MergedBest, PlacedRow } from './board';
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
  private pages = 0;
  private isAsking = false;
  /** Whatever is newer waits in the list by time, and does not come in here by another way. */
  private newest: number | null;

  constructor(readonly board: LiveBoard) {
    this.newest = this.newestHeld();
    void this.learn();
    void this.more();
  }

  async more(): Promise<void> {
    if (this.isAsking) return;
    this.isAsking = true;
    const answer = await this.ask(this.next);
    this.isAsking = false;
    this.newest ??= this.newestHeld() ?? Infinity;
    const { newest } = this;
    const places = answer.rows.map(({ row, rank }) => ({ rank, item: row.listed.item }));
    this.loaded = [...(this.loaded ?? []), ...places.filter(({ item }) => item <= newest)];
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

  private newestHeld(): number | null {
    return this.board.list(FEED, '').loaded?.[0]?.item ?? null;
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
    this.merger = new RankedMerger(this.list, parts);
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
        next: ranking?.next ?? null,
        isAwaited: this.presence.isAwaited(session),
        more: () => void ranking?.more(),
      };
    }),
  );
  private readonly shownRows = $derived.by(
    (): readonly PlacedRow[] | null =>
      this.shown?.list.shown?.flatMap(({ swarm, item }) => {
        const board = this.presence.inside.find((session) => session.swarm === swarm)?.board;
        const row = board?.row(item);
        return board && row ? [{ board, row }] : [];
      }) ?? null,
  );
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

  constructor(private readonly known: () => readonly LiveSession[]) {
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

  reasonFor({ board, row }: PlacedRow): { topic: string } | 'author' | null {
    return liftOf(this.shown?.rankings.get(board.swarm)?.follows ?? [], row);
  }

  again(): void {
    this.making = new Making(() => this.parts);
  }

  more(): void {
    this.making.merger.more();
    this.presence.waitFor(this.making.merger.awaited());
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
    }
  }
}
