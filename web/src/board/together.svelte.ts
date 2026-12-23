// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { untrack } from 'svelte';
import { createSubscriber, SvelteMap } from 'svelte/reactivity';
import {
  clearLeft,
  forget,
  hasLeft,
  isSame,
  onRemembered,
  refusedSince,
  type Remembered,
  swarms,
} from '../remembered';
import { Met } from '../jump/met';
import type { Lit } from '../jump/search.svelte';
import { askForUpdate } from '../parts/updated.svelte';
import { Anywhere, LivePlaceless } from './anywhere.svelte';
import { apart } from './apart.svelte';
import { isIn } from './begun';
import { LiveBest } from './best.svelte';
import type { MergedBest, MergedList, PlacedRow, Together, Unkept, Words } from './board';
import type { LiveBoard } from './board.svelte';
import { LIMITS } from './contract';
import type { Letter } from './delivery';
import type { Held } from './held.svelte';
import { Kept } from './kept';
import type { LiveList } from './list.svelte';
import { type Merged, Merger, type Part, type Placed } from './merged';
import { isInside, Presence } from './presence.svelte';
import { isTooOld, LiveSession, unkeptIn } from './session.svelte';
import { Registry } from './shared';
import { type Stake, stakeIn } from './stake';
import { Uploads } from './uploads.svelte';
import { latestFirst, type Timed, wordsAnywhere, wordsOf } from './words';
import type { BringBack } from './writing.svelte';

type Everywhere = { type: 'swarm' } | { type: 'inbox' };

/** The one owner of every swarm that somebody is signed in to in this browser. */
export class LiveTogether implements Together {
  private readonly sessions = new SvelteMap<string, LiveSession>();
  private readonly lists = new Registry<LiveMergedList>();
  private order: LiveBest | null = null;
  private readonly anywhere = new Anywhere(
    (id) => this.known.some(({ mine }) => mine?.unsettled.some(({ from }) => from === id)),
    () => {
      this.uploads.forgetEmptied();
      for (const { swarm, mine } of this.known)
        if (mine && !isIn({ swarm, name: mine.me })) mine.leaveSheet();
    },
  );
  readonly draft: LivePlaceless = apart(
    () =>
      new LivePlaceless(
        this.anywhere,
        () => this.uploads.follow(),
        () => this.uploads.stay(),
      ),
  );
  readonly uploads: Uploads = apart(() => new Uploads(null, this.draft, this.anywhere));
  lit: Lit = {};
  readonly met = new Met(LIMITS);
  private readonly closed = new AbortController();
  /** The swarm at whose door she stands. */
  private door: string | null = null;
  /** So that whoever has a list asks again. */
  private changes = $state(0);
  private readonly hearOthers = createSubscriber((update) => {
    window.addEventListener('storage', update);
    window.addEventListener('focus', update);
    return () => {
      window.removeEventListener('storage', update);
      window.removeEventListener('focus', update);
    };
  });
  private readonly stopListening: () => void;
  private readonly stopFollowing: () => void;

  /** Always in the same order. */
  private readonly known = $derived(
    [...this.sessions.values()].sort((a, b) => (a.swarm < b.swarm ? -1 : 1)),
  );
  private readonly inside = $derived(this.known.filter(isInside));
  readonly boards = $derived(this.known.flatMap(({ board }) => board ?? []));
  readonly isTooOld = $derived(this.known.some(({ refusal }) => isTooOld(refusal)));
  readonly silent = $derived.by(() => {
    // Whoever comes in at the door is remembered from then on.
    void this.boards;
    return swarms().flatMap(({ swarm }) => {
      const silence = this.sessions.get(swarm)?.silence;
      const who = this.whoIn(swarm);
      if (!silence || !who) return [];
      const since = silence.type === 'refused' ? refusedSince(who) : null;
      return [{ ...who, silence, refusedSince: since, hasWords: this.wordsIn(swarm).length > 0 }];
    });
  });

  constructor() {
    this.uploads.follow();
    this.stopFollowing = this.followSwarms();
    // Before `look`, which hears of the same.
    this.stopListening = onRemembered((swarm, hasCome, name) => {
      if (swarm !== null && hasCome) {
        // One that is open stays hers under her hands, whoever has signed in.
        if (swarm !== this.door && !this.sessions.get(swarm)?.board) this.session(swarm);
      } else
        for (const gone of swarm === null ? [...this.sessions.keys()] : [swarm]) {
          const session = this.sessions.get(gone);
          const me = session?.mine?.me;
          if (session && me !== undefined && isIn({ swarm: gone, name: me })) {
            // This tab hears of it late, and she is in again: all of hers stays. Only the cookie is
            // another one.
            if (gone !== this.door) void session.connect();
            continue;
          }
          // The other tab has seen to what is kept, but some may stand only on this page.
          if (me !== undefined) this.giveBack({ swarm: gone, name: me });
          this.end(gone);
        }
      if (swarm === null || hasCome || name === null) return;
      const left = { swarm, name };
      if (hasLeft(left)) this.anywhere.leave(left);
      clearLeft(left);
    });
    const { signal } = this.closed;
    const hear = (event: StorageEvent) => {
      this.look();
      this.draft.crossed(event);
    };
    window.addEventListener('storage', hear, { signal });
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
      type Seen = { readonly session: LiveSession; readonly mine: LiveBoard | null };
      let before: readonly Seen[] = [];
      $effect(() => {
        const there = this.known
          .filter(({ refusal }) => !refusal)
          .map((session): Seen => ({ session, mine: session.mine }));
        // Another name that is let in is another one too.
        const isGone = (was: Seen) =>
          !there.some(
            ({ session, mine }) => session === was.session && mine === (was.mine ?? mine),
          );
        // Also what she typed there, and in the others what led there. One that comes late takes nothing.
        if (before.some(isGone)) {
          this.lit = {};
          this.met.forget();
        }
        before = there;
      });
      let wasCut = false;
      $effect(() => {
        const isCut = this.known.some(({ silence }) => silence?.type === 'unreached');
        if (wasCut && !isCut) void askForUpdate();
        wasCut = isCut;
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

  hears(swarm: string): boolean {
    const session = this.sessions.get(swarm);
    // One without a session gets it with the next page.
    return !session || (session.refusal === null && session.silence === null);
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
    const made = apart(
      () =>
        new LiveSession(
          swarm,
          (letter, drop) => this.bringBack(swarm, letter, drop),
          () => this.unkeptByUpdate,
        ),
    );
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
    this.giveBack(who);
    this.end(who.swarm);
    this.anywhere.leave(who);
    forget(who);
    this.look();
  }

  takeOver(): void {
    this.look();
    // What is still being read would not come along. It is all there the next time.
    if (this.uploads.isAdding) return;
    const [only, ...others] = swarms();
    const board = only && others.length === 0 ? this.sessions.get(only.swarm)?.mine : null;
    if (!board || board.me !== only?.name) return;
    board.takeOver(this.anywhere, this.uploads);
    this.look();
  }

  stake(leaving: readonly string[]): ReturnType<Together['stake']> {
    const who = leaving.flatMap((swarm) => this.whoIn(swarm) ?? []);
    const staying = leaving
      .flatMap((swarm) => this.returningFrom(swarm))
      .filter((letter) => this.anywhere.keeps(letter, who));
    const stakes = leaving.flatMap((swarm) => this.stakeOf(swarm, staying));
    const isLast = swarms().every((one) => who.some((other) => isSame(one, other)));
    if (this.anywhere.loses(who) || (isLast && this.uploads.isAdding)) stakes.push('begun');
    const has = (id: string, name: string) => this.uploads.bytesOf(id, name) !== null;
    const files = this.anywhere.onlyIn(leaving, has, staying);
    const all = ['begun', 'unconfirmed'] as const;
    // A closed swarm takes none any more.
    const open = leaving.filter((swarm) => !this.isClosed(swarm));
    const hasFeed = open.some((swarm) => this.hasFeedIn(swarm));
    const changed = open.flatMap((swarm) => this.sessions.get(swarm)?.mine?.presses.changed ?? []);
    return {
      stakes: all.filter((one) => stakes.includes(one)),
      hasFeed,
      changed: changed.filter((name, at) => changed.indexOf(name) === at),
      files,
    };
  }

  private hasFeedIn(swarm: string): boolean {
    const who = this.whoIn(swarm);
    const isUnkept = this.sessions.get(swarm)?.mine?.presses.hasUnkept ?? false;
    return isUnkept || (who !== undefined && new Kept(who.swarm, who.name).hasSentence());
  }

  wordsIn(swarm: string): readonly Words[] {
    this.hearOthers();
    const who = this.whoIn(swarm);
    const there = this.ownIn(swarm);
    return latestFirst(who ? [...there, ...this.begunAnywhere(who)] : there);
  }

  private ownIn(swarm: string): Timed[] {
    const who = this.whoIn(swarm);
    return (
      this.sessions.get(swarm)?.mine?.words ?? (who ? wordsOf(new Kept(who.swarm, who.name)) : [])
    );
  }

  forgetBytes(source: Blob): void {
    this.uploads.forgetBytes(source);
    for (const { mine } of this.known) mine?.forgetBytes(source);
  }

  /** What was begun while no swarm was open, and goes with this one. */
  private begunAnywhere(who: Remembered): Timed[] {
    // What is kept is not reactive, and whatever is written here changes this one too.
    void this.draft.written;
    return this.anywhere
      .goingWith(who)
      .map((found) => wordsAnywhere(found, ({ name }) => this.uploads.bytesOf(found.id, name)));
  }

  isPostToCome(id: string | null): boolean {
    return swarms().some(({ swarm, name }) => {
      // While the page is being built it has no line yet.
      const session = this.sessions.get(swarm);
      if (session && (session.mine || !isInside(session) || session.silence)) return false;
      const letters = new Kept(swarm, name).letters();
      return letters.some((letter) => (id ? letter.id === id : letter.from !== null));
    });
  }

  whoIn(swarm: string): Remembered | undefined {
    const name = this.sessions.get(swarm)?.mine?.me;
    return name === undefined ? swarms().find((who) => who.swarm === swarm) : { swarm, name };
  }

  private stakeOf(swarm: string, staying: readonly Letter[]): Stake[] {
    const who = this.whoIn(swarm);
    if (!who) return [];
    const ids = staying.map(({ id }) => id);
    return stakeIn(who, this.sessions.get(swarm)?.mine ?? null, ids);
  }

  /** The posts that were begun while no swarm was open, and that this one did not take. */
  private returningFrom(swarm: string): Letter[] {
    const mine = this.sessions.get(swarm)?.mine;
    if (mine) return mine.returning.flatMap(({ returning }) => returning ?? []);
    const who = this.whoIn(swarm);
    return who ? new Kept(who.swarm, who.name).returning() : [];
  }

  /** She signs out there. They stay hers if she was in another one when she began them. */
  private giveBack(who: Remembered): void {
    const bringBack: BringBack = (letter, drop) => this.anywhere.bringBack(letter, true, who, drop);
    const mine = this.sessions.get(who.swarm)?.mine;
    if (mine?.me === who.name) return mine.giveBack(bringBack);
    // It has let nobody in on this page.
    const kept = new Kept(who.swarm, who.name);
    for (const letter of kept.returning()) bringBack(letter, () => kept.dropLetter(letter));
  }

  /** She has pressed on it, so it is the one on view. */
  private bringBack(swarm: string, letter: Letter, drop: () => void): boolean {
    const by = { swarm, name: letter.by };
    if (!this.anywhere.bringBack(letter, false, by, drop)) return false;
    this.uploads.drop();
    this.draft.showCurrent();
    this.bringFiles();
    this.uploads.follow();
    return true;
  }

  get unkept(): Unkept {
    const words = this.anywhere.hasUnkept ? 'words' : null;
    const inEach = this.known.map((session) => this.unkeptOf(session));
    return unkeptIn([...inEach, words, this.unkeptAnywhere]);
  }

  get unkeptByUpdate(): Unkept {
    if (this.unkept === 'words') return 'words';
    this.hearOthers();
    void this.draft.written;
    const own = this.known.flatMap(({ swarm }) => this.ownIn(swarm));
    const files = own.flatMap(({ words }) => words.files).length;
    const others = this.anywhere.all().flatMap(({ text }) => text.files).length;
    // One that is still being read stands in no text yet.
    return asMany(files + others) ?? this.unkept;
  }

  private get unkeptAnywhere(): Unkept {
    // `unkeptOf` has counted it with the words of the swarm that it goes with.
    const closed = this.known.filter(({ swarm }) => this.isClosed(swarm));
    const going = closed
      .flatMap(({ swarm }) => this.whoIn(swarm) ?? [])
      .flatMap((who) => this.anywhere.goingWith(who).map(({ id }) => id));
    const isClosed = (id: string) => this.isClosed(this.anywhere.placeOf(id)?.swarm ?? null);
    const away = inFiles(this.uploads.awayBut(going, isClosed));
    if (going.includes(this.draft.id)) return away;
    const { place } = this.draft;
    if (place === null || !this.isClosed(place)) return unkeptIn([this.uploads.unkept, away]);
    return unkeptIn([inFiles(this.uploads.list.map(({ upload }) => upload)), away]);
  }

  /** A closed swarm gives no file back, so also one that it has got is only on this page. What was still
   * going up there says nothing: it never ends. */
  private unkeptOf({ swarm, unkept }: LiveSession): Unkept {
    if (unkept === 'words' || !this.isClosed(swarm)) return unkept;
    const isFile = unkept === 'file' || unkept === 'files';
    return inFiles(this.wordsIn(swarm).flatMap(({ files }) => files)) ?? (isFile ? null : unkept);
  }

  private isClosed(swarm: string | null): boolean {
    const refusal = swarm === null ? null : this.sessions.get(swarm)?.refusal;
    return typeof refusal === 'object' && refusal?.code === 'swarm_closed';
  }

  get isUnsettled(): boolean {
    const all = this.known.flatMap(({ writing }) => writing?.unsettled ?? []);
    return (
      all.some(({ state }) => state.type !== 'refused') ||
      this.known.some(({ mine }) => mine?.presses.isOnItsWay)
    );
  }

  get draftBoard(): LiveBoard | null {
    const { place } = this.anywhere;
    const board = place && this.sessions.get(place.swarm)?.mine;
    return board && board.me === place.name ? board : null;
  }

  /** Another tab may have written it, posted it, or signed out. */
  private look(): void {
    // Of an empty text nothing says that she has signed out everywhere.
    if (swarms().length === 0) this.uploads.drop();
    // The lines of files that are still being read may not go into another text of hers.
    if (this.uploads.adding.length > 0) this.draft.catchUp();
    else this.draft.look();
    this.bringFiles();
  }

  private bringFiles(): void {
    this.anywhere.seeWhoIsLeft();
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
          () => this.feed,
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

const asMany = (files: number): Unkept => (files > 1 ? 'files' : files ? 'file' : null);

/** Those whose bytes this page has. */
function inFiles(files: readonly { readonly source: Blob | null }[]): Unkept {
  return asMany(files.filter(({ source }) => source).length);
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
  private readonly broughtRows = $derived.by((): readonly PlacedRow[] =>
    this.merger.brought().flatMap((placed) => this.rowOf(placed)),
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
      LIMITS.feed_max_rows,
    );
  }

  get rows(): readonly PlacedRow[] | null {
    this.follow();
    return this.shownRows;
  }

  get brought(): readonly PlacedRow[] {
    this.follow();
    return this.broughtRows;
  }

  get waiting(): number | 'many' {
    this.follow();
    if (this.parts.some(({ isMany }) => isMany)) return 'many';
    return this.merged.waiting.filter(({ swarm, post }) => this.listOf(swarm)?.isTold(post)).length;
  }

  get waitingRead(): number {
    this.follow();
    if (this.source.type !== 'inbox') return 0;
    const isRead = ({ swarm, post }: Placed<Held>) =>
      post.author !== this.names.get(swarm) && !this.listOf(swarm)?.isTold(post);
    return this.merged.waiting.filter(isRead).length;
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
