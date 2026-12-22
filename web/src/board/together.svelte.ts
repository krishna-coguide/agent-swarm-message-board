import { untrack } from 'svelte';
import { createSubscriber, SvelteMap, SvelteSet } from 'svelte/reactivity';
import { onRemembered, swarms } from '../remembered';
import { apart } from './apart.svelte';
import type { MergedList, PlacedRow, Together } from './board';
import type { Held } from './held.svelte';
import type { LiveList } from './list.svelte';
import { type Merged, Merger, type Part, type Placed } from './merged';
import { LiveSession } from './session.svelte';
import { Registry } from './shared';
import { stakeIn } from './stake';

/** A swarm that has not answered by then is late, and the others go on without it. */
const LATE_MS = 1_000;

type Everywhere = { type: 'swarm' } | { type: 'inbox' };

/** The one owner of every swarm that somebody is signed in to in this browser. */
export class LiveTogether implements Together {
  private readonly sessions = new SvelteMap<string, LiveSession>();
  private readonly lists = new Registry<LiveMergedList>();
  /** So that whoever has a list asks again. */
  private changes = $state(0);
  private readonly stopListening: () => void;
  private readonly stopFollowing: () => void;

  /** Always in the same order. */
  private readonly known = $derived(
    [...this.sessions.values()].sort((a, b) => (a.swarm < b.swarm ? -1 : 1)),
  );
  private readonly inside = $derived(this.known.filter(isInside));
  readonly boards = $derived(this.known.flatMap(({ board }) => board ?? []));
  readonly silent = $derived.by(() => {
    // Whoever comes in at the door is remembered from then on.
    void this.boards;
    return swarms().flatMap(({ swarm, name }) => {
      const session = this.sessions.get(swarm);
      const silence = session?.silence;
      if (!silence) return [];
      const hasWords = stakeIn({ swarm, name }, session.writing) !== 'nothing';
      return [{ swarm, name, silence, hasWords }];
    });
  });

  constructor() {
    for (const { swarm } of swarms()) this.session(swarm);
    this.stopFollowing = this.followSwarms();
    this.stopListening = onRemembered((swarm, isIn) => {
      if (swarm !== null && isIn) this.session(swarm);
      else for (const gone of swarm === null ? [...this.sessions.keys()] : [swarm]) this.end(gone);
    });
  }

  /** What a swarm has sent may not outlive it in a list that nobody looks at, and to look into one
   * here would be looking at it. So it goes whole, and is made anew when somebody comes back. */
  private followSwarms(): () => void {
    return $effect.root(() => {
      $effect(() => {
        for (const { board } of this.inside) void board;
        untrack(() => {
          for (const [key, list] of this.lists.entries()) {
            if (!list.isLookedAt) this.lists.delete(key);
          }
          this.changes += 1;
        });
      });
    });
  }

  /** The same one however often it is asked for. One that let nobody in tries again. One that rests
   * does not: a new password may stand at its door. */
  session(swarm: string): LiveSession {
    const known = this.sessions.get(swarm);
    if (known?.refusal) void known.connect();
    if (known) return known;
    const made = apart(() => new LiveSession(swarm));
    this.sessions.set(swarm, made);
    return made;
  }

  /** Signed out. It must be closed before it is forgotten, or something is written down again. */
  end(swarm: string): void {
    this.sessions.get(swarm)?.close();
    this.sessions.delete(swarm);
  }

  list(source: Everywhere, words: string): MergedList {
    void this.changes;
    return this.lists.get(JSON.stringify([source.type, words]), () =>
      apart(() => new LiveMergedList(source, words, () => this.known)),
    );
  }

  close(): void {
    this.stopListening();
    this.stopFollowing();
    for (const session of this.sessions.values()) session.close();
  }
}

/** It has something in a list, or soon will. */
const isInside = ({ board, refusal, isAway }: LiveSession) =>
  board !== null || !(refusal || isAway);

class LiveMerged implements Merged<Held> {
  shown = $state.raw<readonly Placed<Held>[] | null>(null);
  waiting = $state.raw<readonly Placed<Held>[]>([]);
  hasMore = $state.raw(false);
}

class LiveMergedList implements MergedList {
  private readonly merged = new LiveMerged();
  private readonly late = new SvelteSet<string>();
  private readonly clocks = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly loaded = new Map<string, unknown>();
  /** Of each swarm that is in it or away for a moment. Null before the first. */
  private boards = new Map<string, LiveSession['board']>();
  isLookedAt = false;
  private readonly merger: Merger<Held>;

  private readonly inside = $derived.by(() => this.known().filter(isInside));
  private readonly parts = $derived.by(() => this.inside.map((session) => this.partOf(session)));
  private readonly shownRows = $derived.by(
    (): readonly PlacedRow[] | null =>
      this.merged.shown?.flatMap((placed) => this.rowOf(placed)) ?? null,
  );
  private readonly follow = createSubscriber(() =>
    $effect.root(() => {
      this.isLookedAt = true;
      $effect(() => this.changed(this.parts));
      return () => this.rest();
    }),
  );

  constructor(
    private readonly source: Everywhere,
    private readonly words: string,
    private readonly known: () => readonly LiveSession[],
  ) {
    this.merger = new Merger(
      this.merged,
      () => this.parts,
      ({ swarm, post }) => this.listOf(swarm)?.isOurs(post) ?? false,
    );
  }

  get rows(): readonly PlacedRow[] | null {
    this.follow();
    return this.shownRows;
  }

  get waiting(): number | 'many' {
    this.follow();
    if (this.parts.some(({ isMany }) => isMany)) return 'many';
    return this.merged.waiting.filter(({ swarm, post }) => this.listOf(swarm)?.isTold(post)).length;
  }

  get hasMore(): boolean {
    this.follow();
    return this.merged.hasMore;
  }

  get news(): number | 'many' {
    const all = this.inside.map(({ swarm }) => this.listOf(swarm)?.news ?? 0);
    return all.reduce((sum, news) => (sum === 'many' || news === 'many' ? 'many' : sum + news), 0);
  }

  isNew({ board, row }: PlacedRow): boolean {
    return board.list(this.source, this.words).isNew(row);
  }

  letIn(): void {
    this.letPartsIn();
    this.merger.letIn();
    this.waitForThem();
  }

  more(): void {
    this.merger.more();
    this.waitForThem();
  }

  /** Each time the list begins at the top: a post that she follows has one row in the Inbox, and that
   * is the newer one only once the Inbox of its swarm has let it in. To let in there opens nothing. */
  private letPartsIn(): void {
    if (this.source.type !== 'inbox') return;
    for (const { swarm, isMany } of this.parts) if (!isMany) this.listOf(swarm)?.letInUnopened();
  }

  private changed(parts: readonly Part<Held>[]): void {
    untrack(() => {
      for (const { swarm, loaded } of parts) {
        if (this.loaded.get(swarm) === loaded) continue;
        this.loaded.set(swarm, loaded);
        this.answered(swarm);
      }
      const isFirst = this.boards.size === 0;
      const hasCome = this.hearBoards();
      if (isFirst || hasCome) this.letPartsIn();
      this.merger.changed();
      // Somebody has just gone in there, so nothing moves under her eyes.
      if (hasCome) this.merger.letIn();
      this.waitForThem();
    });
  }

  /** Whether a swarm has come in. One that was only away for a moment has not. */
  private hearBoards(): boolean {
    const { boards: before, inside } = this;
    const isIn = (swarm: string) => inside.some((session) => session.swarm === swarm);
    for (const swarm of this.loaded.keys()) if (!isIn(swarm)) this.loaded.delete(swarm);
    const away = this.known().filter(({ swarm, isAway }) => isAway && before.has(swarm));
    this.boards = new Map([
      ...inside.map(({ swarm, board }) => [swarm, board] as const),
      ...away.map(({ swarm }) => [swarm, before.get(swarm) ?? null] as const),
    ]);
    if (before.size === 0) return false;
    return inside.some(({ swarm, board }) => {
      const known = before.get(swarm);
      return known ? known !== board : !before.has(swarm);
    });
  }

  private waitForThem(): void {
    for (const swarm of this.merger.awaited()) {
      if (this.clocks.has(swarm)) continue;
      this.clocks.set(
        swarm,
        setTimeout(() => this.late.add(swarm), LATE_MS),
      );
    }
  }

  private answered(swarm: string): void {
    clearTimeout(this.clocks.get(swarm));
    this.clocks.delete(swarm);
    this.late.delete(swarm);
  }

  /** Nobody looks at it any more. */
  private rest(): void {
    this.isLookedAt = false;
    for (const swarm of [...this.clocks.keys()]) this.answered(swarm);
    this.loaded.clear();
  }

  private partOf({ swarm, board, silence }: LiveSession): Part<Held> {
    // A page that is too old is not silent, and yet nothing comes any more.
    const isHeard = silence === null && !board?.offlineSince;
    const list = board?.list(this.source, this.words);
    return {
      swarm,
      loaded: list?.loaded ?? null,
      hasMore: list?.hasMore ?? false,
      isMany: list?.waiting === 'many',
      isAwaited: isHeard && !this.late.has(swarm),
      more: () => list?.more(),
      startAnew: () => list?.letInUnopened(),
    };
  }

  private listOf(swarm: string): LiveList | undefined {
    const session = this.inside.find((other) => other.swarm === swarm);
    return session?.board?.list(this.source, this.words);
  }

  private rowOf({ swarm, post }: Placed<Held>): PlacedRow[] {
    const board = this.inside.find((session) => session.swarm === swarm)?.board;
    return board && post.asRow ? [{ board, row: post.asRow }] : [];
  }
}
