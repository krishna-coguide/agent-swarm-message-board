import { untrack } from 'svelte';
import { createSubscriber, SvelteMap } from 'svelte/reactivity';
import { forget, onRemembered, type Remembered, swarms } from '../remembered';
import { Anywhere, LivePlaceless } from './anywhere.svelte';
import { apart } from './apart.svelte';
import { LiveBest } from './best.svelte';
import type { MergedBest, MergedList, PlacedRow, Together, Unkept } from './board';
import type { LiveBoard } from './board.svelte';
import type { Held } from './held.svelte';
import type { LiveList } from './list.svelte';
import { type Merged, Merger, type Part, type Placed } from './merged';
import { isInside, Presence } from './presence.svelte';
import { LiveSession, unkeptIn } from './session.svelte';
import { Registry } from './shared';
import { type Stake, stakeIn } from './stake';
import { Uploads } from './uploads.svelte';

type Everywhere = { type: 'swarm' } | { type: 'inbox' };

/** The one owner of every swarm that somebody is signed in to in this browser. */
export class LiveTogether implements Together {
  private readonly sessions = new SvelteMap<string, LiveSession>();
  private readonly lists = new Registry<LiveMergedList>();
  private order: LiveBest | null = null;
  private readonly anywhere = new Anywhere();
  readonly draft: LivePlaceless = apart(
    () => new LivePlaceless(this.anywhere, () => this.uploads.follow()),
  );
  readonly uploads: Uploads = apart(() => new Uploads(null, this.draft, this.anywhere));
  private readonly closed = new AbortController();
  /** The swarm at whose door she stands. */
  private door: string | null = null;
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
      const hasWords = this.stake([swarm]).stake !== 'nothing';
      return [{ swarm, name, silence, hasWords }];
    });
  });

  constructor() {
    this.uploads.follow();
    this.stopFollowing = this.followSwarms();
    // Before `look`, which hears of the same.
    this.stopListening = onRemembered((swarm, isIn, name) => {
      if (swarm !== null && isIn) {
        // One that is open stays hers under her hands, whoever has signed in.
        if (swarm !== this.door && !this.sessions.get(swarm)?.board) this.session(swarm);
      } else
        for (const gone of swarm === null ? [...this.sessions.keys()] : [swarm]) this.end(gone);
      if (swarm !== null && !isIn && name !== null) this.anywhere.handOn({ swarm, name });
    });
    const { signal } = this.closed;
    window.addEventListener('storage', () => this.look(), { signal });
    // One that slept may not have heard of it.
    window.addEventListener('focus', () => this.look(), { signal });
    document.addEventListener('visibilitychange', () => this.look(), { signal });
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
          if (!this.order?.isLookedAt) this.order = null;
          this.changes += 1;
        });
      });
      $effect(() => {
        for (const { mine } of this.known) void mine;
        void this.draft.place;
        untrack(() => {
          // Another name that comes in here in this tab is heard of nowhere else. What she has just
          // emptied stays empty.
          this.draft.catchUp();
          this.bringFiles();
        });
      });
    });
  }

  /** At first, and whenever she goes on to another page: null if that is no door. Every other swarm
   * gets its line, also one that rests, and a new one where another tab has signed somebody else in.
   * Behind the door an answer to it could take away a new password that stands there. */
  standAt(door: string | null): void {
    const left = this.door;
    this.door = door;
    untrack(() => {
      for (const { swarm } of swarms()) {
        if (swarm === door) continue;
        const known = this.sessions.get(swarm);
        if (known && !known.hasLine) void known.connect();
        // One that has refused her would knock again with every page. Only behind the door she comes from
        // another tab may have signed in, and it was not listened to.
        else if (!known?.refusal || swarm === left) this.session(swarm);
      }
    });
  }

  /** The door has just signed somebody in. An open line would still be that of the name before. */
  letIn(swarm: string): LiveSession {
    const known = this.sessions.get(swarm);
    if (known) void known.connect();
    return known ?? this.session(swarm);
  }

  /** For whoever opens it, the same one each time. One that let nobody in tries again, and so does one
   * where another tab has signed somebody else in: the cookie is his, and the line would still be that
   * of the name before. One that rests does not: a new password may stand at its door. */
  session(swarm: string): LiveSession {
    const known = this.sessions.get(swarm);
    const me = known?.board?.me;
    const isAnothers =
      me !== undefined && swarms().some((who) => who.swarm === swarm && who.name !== me);
    if (known?.refusal || isAnothers) void known?.connect();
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

  forget(who: Remembered): void {
    // Before another tab hears of it: it would say that the files are nowhere.
    if (this.draft.place === who.swarm) this.uploads.goTo(null);
    this.end(who.swarm);
    this.anywhere.handOn(who);
    forget(who);
    this.look();
  }

  takeOver(): void {
    this.look();
    const [only, ...others] = swarms();
    const board = only && others.length === 0 ? this.sessions.get(only.swarm)?.mine : null;
    if (!board || board.me !== only?.name) return;
    board.takeOver(this.anywhere, this.uploads);
    this.look();
  }

  stake(leaving: readonly string[]): { stake: Stake; files: readonly string[] } {
    const all = swarms();
    const stakes = leaving.flatMap((swarm) => {
      const session = this.sessions.get(swarm);
      // Whoever is in here signs out, also if another tab has signed somebody else in since, or if the
      // browser remembers nobody.
      const name = session?.mine?.me ?? all.find((who) => who.swarm === swarm)?.name;
      return name === undefined ? [] : stakeIn({ swarm, name }, session?.writing ?? null);
    });
    const isAll = all.every(({ swarm }) => leaving.includes(swarm));
    if (isAll && this.anywhere.isBegun) stakes.push('begun');
    const stake = (['unconfirmed', 'begun'] as const).find((one) => stakes.includes(one));
    const files = isAll ? [] : this.anywhere.onlyIn(leaving, this.uploads.bare);
    return { stake: stake ?? 'nothing', files };
  }

  get unkept(): Unkept {
    const words = this.anywhere.hasUnkept ? 'words' : null;
    return unkeptIn([...this.known.map(({ unkept }) => unkept), words, this.uploads.unkept]);
  }

  get isOnItsWay(): boolean {
    const all = this.known.flatMap(({ writing }) => writing?.unsettled ?? []);
    return all.some(({ state }) => state.type !== 'refused');
  }

  get draftBoard(): LiveBoard | null {
    const { place } = this.anywhere;
    const board = place && this.sessions.get(place.swarm)?.mine;
    return board && board.me === place.name ? board : null;
  }

  /** Another tab may have written it, posted it, or signed out. */
  private look(): void {
    this.draft.look();
    this.bringFiles();
  }

  private bringFiles(): void {
    this.uploads.goTo(this.draftBoard?.uplink ?? null);
  }

  private get feed(): LiveMergedList {
    return this.list({ type: 'swarm' }, '');
  }

  list(source: Everywhere, words: string): LiveMergedList {
    void this.changes;
    return this.lists.get(JSON.stringify([source.type, words]), () =>
      apart(() => new LiveMergedList(source, words, () => this.known)),
    );
  }

  get best(): MergedBest {
    void this.changes;
    this.order ??= apart(
      () =>
        new LiveBest(
          () => this.known,
          (swarm) => this.feed.isLetIn(swarm),
        ),
    );
    return this.order;
  }

  close(): void {
    this.closed.abort();
    this.stopListening();
    this.stopFollowing();
    for (const session of this.sessions.values()) session.close();
  }
}

class LiveMerged implements Merged<Held> {
  shown = $state.raw<readonly Placed<Held>[] | null>(null);
  waiting = $state.raw<readonly Placed<Held>[]>([]);
  hasMore = $state.raw(false);
}

class LiveMergedList implements MergedList {
  private readonly merged = new LiveMerged();
  private readonly presence: Presence;
  /** Who reads each swarm. */
  private readonly names = new Map<string, string>();
  private isBegun = false;
  isLookedAt = false;
  private readonly merger: Merger<Held>;

  private readonly parts = $derived.by(() =>
    this.presence.inside.map((session) => this.partOf(session)),
  );
  private readonly shownRows = $derived.by(
    (): readonly PlacedRow[] | null =>
      this.merged.shown?.flatMap((placed) => this.rowOf(placed)) ?? null,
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

  constructor(
    private readonly source: Everywhere,
    private readonly words: string,
    known: () => readonly LiveSession[],
  ) {
    this.presence = new Presence(known);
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

  isLetIn(swarm: string): ((item: number) => boolean) | null {
    this.follow();
    return this.merger.isLetIn(swarm);
  }

  get hasMore(): boolean {
    this.follow();
    return this.merged.hasMore;
  }

  get news(): number | 'many' {
    const all = this.presence.inside.map(({ swarm }) => this.listOf(swarm)?.news ?? 0);
    return all.reduce((sum, news) => (sum === 'many' || news === 'many' ? 'many' : sum + news), 0);
  }

  isNew({ board, row }: PlacedRow): boolean {
    return board.list(this.source, this.words).isNew(row);
  }

  letIn(): void {
    this.letPartsIn();
    this.merger.letIn();
    this.presence.waitFor(this.merger.awaited());
  }

  more(): void {
    this.merger.more();
    this.presence.waitFor(this.merger.awaited());
  }

  /** When the list begins at the top: a post that she follows has one row in the Inbox, and that
   * is the newer one only once the Inbox of its swarm has let it in. To let in there opens nothing. */
  private letPartsIn(): void {
    if (this.source.type !== 'inbox') return;
    for (const { swarm, isMany } of this.parts) if (!isMany) this.listOf(swarm)?.letInUnopened();
  }

  private changed(parts: readonly Part<Held>[]): void {
    untrack(() => {
      this.presence.hear(parts);
      this.hearNames();
      // Nothing of it is on view yet.
      if (!this.isBegun) this.letPartsIn();
      this.isBegun = true;
      this.merger.changed();
      this.presence.waitFor(this.merger.awaited());
    });
  }

  /** A swarm can come in from another tab while she reads here. Then its posts wait like those of a
   * late one, and nothing moves. */
  private hearNames(): void {
    const { names } = this;
    for (const { swarm, board } of this.presence.inside) {
      if (!board) continue;
      if (names.has(swarm) && names.get(swarm) !== board.me) this.merger.forget(swarm);
      names.set(swarm, board.me);
    }
  }

  private partOf(session: LiveSession): Part<Held> {
    const { swarm, board } = session;
    const list = board?.list(this.source, this.words);
    return {
      swarm,
      loaded: list?.loaded ?? null,
      hasMore: list?.hasMore ?? false,
      isMany: list?.waiting === 'many',
      isAwaited: this.presence.isAwaited(session),
      more: () => list?.more(),
      startAnew: () => list?.letInUnopened(),
    };
  }

  private listOf(swarm: string): LiveList | undefined {
    const session = this.presence.inside.find((other) => other.swarm === swarm);
    return session?.board?.list(this.source, this.words);
  }

  private rowOf({ swarm, post }: Placed<Held>): PlacedRow[] {
    const board = this.presence.inside.find((session) => session.swarm === swarm)?.board;
    return board && post.asRow ? [{ board, row: post.asRow }] : [];
  }
}
