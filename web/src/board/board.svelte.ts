// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { createSubscriber, SvelteMap } from 'svelte/reactivity';
import { isSame } from '../feeds/parts';
import { Presses } from '../feeds/presses.svelte';
import type { Answers, Call, Follows, Item, Refusal, Row, Source } from '../wire';
import { apart } from './apart.svelte';
import type { Board, Draft, DraftFile, Refused, Sent, Thread, Unkept } from './board';
import type { Anywhere } from './anywhere.svelte';
import { Calls } from './calls';
import type { Connection, Heard } from './connection';
import { Items } from './held.svelte';
import { Kept, type Opened } from './kept';
import { LiveList } from './list.svelte';
import type { Mark } from './named';
import { Queue, type Waits } from './queue';
import { Registry, Shared } from './shared';
import { nowhere } from './stood';
import { LiveThread } from './thread.svelte';
import { Takings } from './takings.svelte';
import { Uplink, Uploads } from './uploads.svelte';
import { draftKey, type Timed, wordsOf } from './words';
import { type BringBack, LiveDraft, LiveSent, type Post, type Shelf } from './writing.svelte';

const ASK_EVERY_MS = 60_000;
/** While somebody watches how the first ones arrive. */
const ASK_EARLY_EVERY_MS = 5_000;
const EARLY_POSTS = 2;
/** The subscription behind Follow. */
const FOLLOWING = 'following';
const SWARM: Source = { type: 'swarm' };
const INBOX: Source = { type: 'inbox' };
const NOBODY: Follows = { topics: [], authors: [], posts: [], everything: false };

/** One swarm as one name sees it, for as long as the page is open. */
export class LiveBoard implements Board {
  offlineSince = $state.raw<number | null>(null);
  isOutdated = $state.raw(false);
  takesFiles = $state.raw(false);
  private lastTopics = $state.raw<Answers['topics'] | null>(null);
  private lastBusy = $state.raw<Answers['swarm'] | null>(null);
  feeds = $state.raw<ReadonlyMap<string, Follows> | null>(null);
  private sents = $state.raw<LiveSent[]>([]);
  private waits = $state.raw<Waits<LiveSent> | null>(null);

  private readonly calls = new Calls();
  private readonly items = new Items();
  private readonly kept: Kept;
  private readonly shared: Shared;
  private readonly post: Post;
  private readonly queue: Queue<LiveSent>;
  private readonly lists = new Registry<LiveList>();
  /** How often what a feed brings has become something else. Then its list is another one. */
  private readonly turns = new SvelteMap<string, number>();
  /** What each held last, also those that have ended. */
  private readonly held = new SvelteMap<string, Follows>();
  private readonly threads = new Registry<LiveThread>();
  private readonly drafts = new Registry<LiveDraft>();
  private readonly files = new Registry<Uploads>();
  readonly uplink: Uplink;
  readonly takings: Takings;
  readonly presses: Presses;
  stood = nowhere();

  private askedAt = 0;
  private clock: ReturnType<typeof setInterval> | undefined;
  /** With several swarms in one page only those are asked by the clock that somebody looks at. */
  private isAttended = false;
  private readonly attend = createSubscriber(() => {
    this.isAttended = true;
    this.askAnew();
    return () => (this.isAttended = false);
  });
  private readonly closed = new AbortController();

  private marksChanged = () => {};
  private readonly watchMarks = createSubscriber((update) => {
    this.marksChanged = update;
  });

  constructor(
    readonly swarm: string,
    readonly me: string,
    bringBack: BringBack,
    private readonly hasNoRoom: () => boolean,
    private readonly lostByUpdate: () => Unkept,
  ) {
    const { calls, items } = this;
    const kept = new Kept(swarm, me);
    this.kept = kept;
    const uplink = new Uplink(swarm, me);
    this.uplink = uplink;
    this.shared = new Shared(
      calls,
      items,
      kept,
      me,
      (item) => {
        this.watchMarks();
        return kept.isRead(item);
      },
      () => this.following?.posts ?? null,
      (feed) => this.feeds && (this.feeds.get(feed) ?? 'gone'),
      () => this.offlineSince ?? Date.now(),
    );
    const queue = new Queue<LiveSent>(
      () => this.offlineSince === null,
      (waits) => (this.waits = waits),
    );
    this.queue = queue;
    this.post = {
      calls,
      kept,
      queue,
      waits: () => this.waits,
      isOffline: () => this.offlineSince !== null,
      newest: () => items.newest,
      arrived: (answer, on, hasRow, then) => this.arrived(answer, on, hasRow, then),
      drop: (sent) => {
        this.sents = this.sents.filter((other) => other !== sent);
      },
      draft: (on) => this.draftAt(on),
      uploads: (on) => this.uploadsAt(on),
      uplink,
      bringBack,
      sentAgain: (files) => this.takings.sentAgain(files),
      forgetFiles: (sent) => {
        // The same text may be on its way once more, with another topic.
        const others = this.sents
          .filter((other) => other !== sent)
          .flatMap(({ call }) => call.files);
        const isOver = ({ file }: DraftFile) => others.every((other) => other.file !== file);
        uplink.forget(sent.call.files.filter(isOver));
      },
    };
    this.takings = new Takings(kept, this.ask.bind(this));
    this.sents = kept.letters().map((letter) => new LiveSent(letter, this.post));
    this.presses = new Presses(this);
    const { signal } = this.closed;
    const hear = (event: StorageEvent) => {
      this.look();
      for (const [, draft] of this.drafts.entries()) draft.crossed(event);
    };
    window.addEventListener('storage', hear, { signal });
    // One that slept may not have heard of it.
    window.addEventListener('focus', () => this.look(), { signal });
    const seen = () => {
      this.look();
      // A terminal may have made or ended one, and nothing tells of it.
      const isSeen = document.visibilityState === 'visible' && this.offlineSince === null;
      if (isSeen) void this.ask({ type: 'subscriptions' });
    };
    document.addEventListener('visibilitychange', seen, { signal });
  }

  // What the window asks.

  get following(): Follows | null {
    return this.feeds && (this.feeds.get(FOLLOWING) ?? NOBODY);
  }

  get topics(): Answers['topics'] | null {
    this.attend();
    return this.lastTopics;
  }

  get busy(): Answers['swarm'] | null {
    this.attend();
    return this.lastBusy;
  }

  list(source: Source, words: string): LiveList {
    const name = 'name' in source ? source.name : '';
    const turn = source.type === 'subscription' ? (this.turns.get(name) ?? 0) : 0;
    return this.lists.get(JSON.stringify([source.type, name, words, turn]), () =>
      apart(() => new LiveList(source, words, this.shared)),
    );
  }

  lastOpened(feed: string): Opened | null {
    return this.kept.lastOpened({ type: 'subscription', name: feed });
  }

  made(feed: string): void {
    const source: Source = { type: 'subscription', name: feed };
    const newest = this.items.last ?? { item: 0, posted_at: 0 };
    this.kept.keepOpened(source, newest, 'made');
    this.list(source, '').readOpened();
  }

  newsAround(item: number): readonly number[] | null {
    return this.list(INBOX, '').newsAround(item);
  }

  thread(item: number): Thread {
    return this.threads.get(String(item), () => apart(() => new LiveThread(item, this.shared)));
  }

  row(item: number): Row | undefined {
    return this.items.get(item)?.asRow;
  }

  get isBadlyRated(): boolean {
    return this.items.badly.has(this.me);
  }

  isRead({ listed }: Row): boolean {
    return this.shared.isRead(listed);
  }

  markRead({ item, posted_at }: Pick<Item, 'item' | 'posted_at'>): void {
    const mark = { item, posted_at };
    if (document.visibilityState === 'hidden') {
      // It arrived behind somebody's back.
      document.addEventListener('visibilitychange', () => this.markRead(mark), { once: true });
      return;
    }
    this.kept.markRead(mark);
    this.marksChanged();
  }

  readOnceActive({ item, posted_at }: Mark): () => void {
    const mark = { item, posted_at };
    if (this.kept.isRead(mark)) return () => {};
    const kept = new AbortController();
    const keep = (): void => {
      if (document.visibilityState === 'hidden' || !navigator.userActivation.hasBeenActive) return;
      this.kept.markRead(mark);
      this.marksChanged();
      kept.abort();
    };
    for (const sign of ['click', 'keydown', 'visibilitychange'])
      document.addEventListener(sign, keep, { signal: kept.signal, capture: true });
    keep();
    return () => {
      if (!kept.signal.aborted) keep();
      kept.abort();
    };
  }

  /** Makes a second password good, by its hash. At once, or it is `lost`. */
  swap(credential_sha256: string): Promise<Answers['swap'] | Refused | 'lost'> {
    return this.calls.ask({ type: 'swap', credential_sha256 });
  }

  async ask<K extends Exclude<Call['type'], 'post' | 'comment' | 'swap'>>(
    call: Extract<Call, { type: K }>,
    signal?: AbortSignal,
  ): Promise<Answers[K] | Refused> {
    const asked: Call = call;
    const voted = asked.type === 'vote' ? this.items.get(asked.item) : undefined;
    if (voted) this.markRead(voted);
    const count = asked.type === 'vote' ? voted?.votes(asked.vote) : undefined;
    const answer = await this.calls.ask(call, { signal, again: true });
    if (answer === 'lost') {
      // Taken back while it was under way, and then the line broke.
      signal?.throwIfAborted();
      throw new Error('these are sent until there is an answer');
    }
    count?.(answer.type === 'voted' ? answer : null);
    this.hear(answer);
    if ('name' in asked && 'holds' in answer && this.feeds) {
      const feeds = new SvelteMap(this.feeds);
      if (answer.holds) feeds.set(asked.name, answer.holds);
      else feeds.delete(asked.name);
      this.hold(feeds);
    }
    return answer;
  }

  lastHeld(feed: string): Follows | null {
    return this.held.get(feed) ?? null;
  }

  draft(on: number | null): Draft {
    return this.draftAt(on === null ? null : this.markOf(on));
  }

  uploads(on: number | null): Uploads {
    return this.uploadsAt(on === null ? null : this.markOf(on));
  }

  send(
    call: Sent['call'],
    on: number | null,
    about: number | null = null,
    from: string | null = null,
  ): Sent {
    // Whatever waits goes first. Kept as refused too, or a page loaded anew would send it.
    const { refusal } = this.queue;
    const now = Date.now();
    const answered = call.type === 'comment' ? this.items.get(call.to) : undefined;
    if (answered) this.markRead(answered);
    const whom = answered?.author;
    const letter = {
      id: crypto.randomUUID(),
      call,
      on: on === null ? null : this.markOf(on),
      whom: whom && whom !== this.me ? whom : null,
      about,
      from,
      by: this.me,
      written: now,
      at: now,
      after: this.items.newest,
      refusal,
    };
    this.kept.keepLetter(letter);
    const sent = new LiveSent(letter, this.post);
    this.sents = [...this.sents, sent];
    this.queue.join(sent);
    return sent;
  }

  /** The only swarm that is left: a New post that was begun without one comes here once her own is
   * empty. First written here, then taken away there, so a crash in between leaves it twice. */
  takeOver(anywhere: Anywhere, uploads: Uploads): void {
    const found = anywhere.current();
    const draft = this.draftAt(null);
    draft.look();
    // A file that is still being read is for a text of its own.
    if (!found || this.uploadsAt(null).isAdding) return;
    const { id, text } = found;
    const { written } = draft;
    if (written) {
      const isCopy = (['changedAt', 'title', 'body'] as const).every((f) => written[f] === text[f]);
      if (isCopy) anywhere.drop(id);
      return;
    }
    const awaitsPlace = text.topics.length + text.new_topics.length === 0;
    if (!this.kept.takeOver({ ...text, awaitsPlace })) return;
    draft.look();
    this.uploadsAt(null).takeOver(uploads);
    anywhere.drop(id);
  }

  get unsettled(): readonly Sent[] {
    return this.sents;
  }

  /** Also while the server lets nobody in. What another tab has kept is not reactive. */
  get words(): Timed[] {
    return wordsOf(this.kept, {
      drafts: this.drafts.entries(),
      sents: this.sents,
      sourceOf: ({ name, file }, draft) => {
        const list = draft === null ? [] : (this.files.known(draft)?.list ?? []);
        const own = list.find(({ upload }) => upload.name === name)?.upload.source;
        return own ?? this.uplink.source(file);
      },
    });
  }

  /** Refused, and to go back to where they were begun. */
  get returning(): readonly LiveSent[] {
    return this.sents.filter(({ returning }) => returning);
  }

  forgetBytes(source: Blob): void {
    for (const [, uploads] of this.files.entries()) uploads.forgetBytes(source);
    this.uplink.forgetBytes(source);
  }

  /** She signs out here, and what was begun while no swarm was open may stay. */
  giveBack(bringBack: BringBack): void {
    this.look();
    for (const sent of this.returning) sent.giveBack(bringBack);
  }

  get unkept(): Unkept {
    const { changed, hasUnkept } = this.presses;
    return this.unkeptBut([]) ?? (changed.length || (hasUnkept ? 'new feed' : null));
  }

  get unkeptByUpdate(): Unkept {
    return this.lostByUpdate();
  }

  /** Not counting the texts with these IDs. */
  unkeptBut(ids: readonly string[]): Unkept {
    if (this.kept.hasUnkeptBut(ids)) return 'words';
    const beingRead = this.files.entries().flatMap(([, { adding }]) => adding);
    const goingUp = this.uplink.goingUp + beingRead.length;
    return goingUp > 1 ? 'files' : goingUp ? 'file' : null;
  }

  // What the connection brings.

  get isCrowded(): boolean {
    return this.hasNoRoom();
  }

  connected(connection: Connection, takesFiles: boolean): void {
    this.offlineSince = null;
    this.isOutdated = false;
    this.takesFiles = takesFiles;
    // What another tab has taken back must not go out from here, and one that slept may not have
    // heard of it.
    this.look();
    this.calls.connected((id, call) => connection.call(id, call));
    this.uplink.connect();
    // Before anything is read, or what is stored in between would never be heard of.
    for (const type of ['swarm', 'inbox'] as const) {
      void this.calls.ask({ type: 'watch', source: { type } });
    }
    for (const sent of this.sents) sent.connected();
    for (const live of this.shared.live()) live.connected();
    this.takings.connected();
    void this.ask({ type: 'subscriptions' });
    this.askedAt = 0;
    this.clock ??= setInterval(() => this.askAgain(), ASK_EARLY_EVERY_MS);
    if (this.isAttended) this.askAnew();
  }

  heard(message: Heard): boolean {
    // The very first one: somebody is waiting for exactly that.
    if (message.type === 'new' && this.lastTopics?.total === 0) void this.ask({ type: 'topics' });
    return this.shared.heard(message);
  }

  lost(): void {
    this.offlineSince ??= Date.now();
    // Whoever writes meanwhile is not heard.
    this.items.knowsLast = false;
    this.calls.disconnected();
  }

  shutOut(refusal: Refusal | 'unexpected'): void {
    if (refusal === 'unexpected' || refusal.code === 'version') {
      this.isOutdated = true;
      this.queue.end();
    }
    if (refusal === 'unexpected') return;
    // She hears that it is not posted, and may write it elsewhere. If that swarm opens again it must
    // not go out behind her back.
    if (refusal.code === 'swarm_closed') this.queue.end();
    for (const sent of this.sents) sent.shutOut(refusal);
  }

  /** The server lets her in no more. What came from it goes, and what she typed stays: this browser
   * may have had no room for it, or a second tab may have kept another text over it. */
  empty(): void {
    // First: without her feeds each of them looks ended, and one she has emptied as if she had not changed it.
    this.presses.empty();
    this.lists.clear();
    this.threads.clear();
    this.items.clear();
    this.lastTopics = null;
    this.lastBusy = null;
    this.feeds = null;
    this.held.clear();
    this.turns.clear();
    for (const sent of this.sents) sent.letGo();
  }

  /** Somebody else has signed in, and nothing of hers goes out by itself any more. */
  giveWay(): void {
    this.queue.end();
    this.presses.end();
  }

  /** She has signed out here, and nobody is in any more who may see what stands in New post. */
  leaveSheet(): void {
    for (const sent of this.sents) sent.leaveSheet();
  }

  close(): void {
    this.stood = nowhere();
    this.queue.end();
    this.presses.end();
    this.closed.abort();
    clearInterval(this.clock);
    this.clock = undefined;
    // A file that is read to its end would open the line once more.
    for (const [, uploads] of this.files.entries()) uploads.drop();
    this.uplink.close();
    this.kept.close();
  }

  // What the parts need.

  private hear(answer: Answers[keyof Answers] | Refused): void {
    switch (answer.type) {
      case 'read':
        this.items.hearText(answer.item);
        break;
      case 'feed':
        for (const row of answer.rows) this.items.hearRow(row);
        break;
      case 'ranked':
        for (const { row } of answer.rows) this.items.hearRow(row);
        break;
      case 'topics':
        this.lastTopics = answer;
        this.items.hearTopics(answer.topics);
        for (const [, list] of this.lists.entries()) list.complete();
        break;
      case 'swarm':
        this.lastBusy = answer;
        break;
      case 'subscriptions':
        this.hold(new SvelteMap(answer.subscriptions.map(({ name, follows }) => [name, follows])));
        break;
    }
  }

  private hold(feeds: ReadonlyMap<string, Follows>): void {
    const before = this.following?.posts;
    const known = this.feeds;
    this.feeds = feeds;
    if (!known) for (const [, list] of this.lists.entries()) list.keepParts();
    for (const [name, holds] of feeds) {
      const last = this.held.get(name);
      this.held.set(name, holds);
      if (last && !isSame(last, holds)) this.turns.set(name, (this.turns.get(name) ?? 0) + 1);
      else if (known && !known.has(name)) this.wake({ type: 'subscription', name });
    }
    if (String(before) !== String(this.following?.posts)) this.wake(INBOX);
  }

  /** Asks again for what it brings. Nobody may look at it now, and then it is asked for later. */
  private wake(source: Source): void {
    const list = this.list(source, '');
    if (this.shared.lists.has(list)) list.connected();
  }

  private askAnew(): void {
    void this.ask({ type: 'swarm' });
    this.askAgain();
  }

  private askAgain(): void {
    if (!this.isAttended || this.offlineSince !== null || document.visibilityState === 'hidden')
      return;
    const { rows, waiting, hasMore } = this.list(SWARM, '');
    const isEarly =
      Array.isArray(rows) && !hasMore && waiting !== 'many' && rows.length + waiting < EARLY_POSTS;
    if (isEarly) void this.ask({ type: 'swarm' });
    if (!isEarly && Date.now() - this.askedAt < ASK_EVERY_MS) return;
    this.askedAt = Date.now();
    void this.ask({ type: 'topics' });
  }

  private arrived(answer: Mark, on: number | null, hasRow: boolean, then: () => void): void {
    this.shared.wrote(answer);
    void this.ask({ type: 'topics' });
    const shown = this.threads
      .entries()
      .map(([, thread]) => thread)
      .filter((thread) => this.shared.threads.has(thread) && thread.isOn(on));
    for (const thread of shown) thread.wrote(answer, then);
    const feed = this.list(SWARM, '');
    if (on === null && hasRow && this.shared.lists.has(feed)) feed.wrote(answer, then);
    else if (shown.length === 0) then();
    // It may stand there as new already, if its answer was lost and it was only found now.
    for (const live of this.shared.live()) live.connected();
  }

  private markOf(item: number): Mark {
    const { posted_at } = this.items.get(item) ?? { posted_at: 0 };
    return { item, posted_at };
  }

  private uploadsAt(on: Mark | null): Uploads {
    return this.files.get(draftKey(on), () =>
      apart(() => new Uploads(this.uplink, this.draftAt(on))),
    );
  }

  private draftAt(on: Mark | null): LiveDraft {
    const key = draftKey(on);
    const arrived = () => this.files.known(key)?.follow();
    return this.drafts.get(key, () => apart(() => new LiveDraft(this.shelfOf(on), arrived)));
  }

  private shelfOf(on: Mark | null): Shelf {
    const { kept } = this;
    return {
      read: () => kept.draft(on),
      newer: (than) => kept.newer(on, than),
      heard: (event) => kept.heard(on, event),
      keep: (text) => kept.keepDraft(on, text),
    };
  }

  /** Another tab may have read or opened something, or written, sent a refused text or taken it back. */
  private look(): void {
    this.kept.readMarks();
    this.marksChanged();
    for (const [, list] of this.lists.entries()) list.readOpened();
    for (const sent of this.sents) sent.look();
    // Refused there, it is a draft no more, and that tab can be closed. One without a refusal is
    // still on its way there.
    const refused = this.kept
      .letters()
      .filter(({ id, refusal }) => refusal && this.sents.every((sent) => sent.id !== id));
    if (refused.length > 0)
      this.sents = [...this.sents, ...refused.map((letter) => new LiveSent(letter, this.post))];
    for (const [, draft] of this.drafts.entries()) draft.look();
  }
}
