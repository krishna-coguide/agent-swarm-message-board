// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { createSubscriber } from 'svelte/reactivity';
import type { Choices, Follows, Row, Source, TalksWith } from '../wire';
import { broughtBy } from '../feeds/brought';
import { isSame } from '../feeds/parts';
import type { List } from './board';
import { LIMITS } from './contract';
import type { Held } from './held.svelte';
import { isNewer } from './kept';
import { type AskPage, ListKeeper, type Rows } from './list';
import type { Mark, Named } from './named';
import { besides, waitingIn } from './followed';
import { keyOf, type Live, type Shared } from './shared';
import { LiveTalks } from './talks.svelte';

/** Rows in one answer. */
const PAGE = LIMITS.feed_max_rows;

class LiveRows implements Rows<Held> {
  shown = $state.raw<Held[] | 'gone' | null>(null);
  waiting = $state.raw<Held[]>([]);
  next = $state.raw<number | null>(null);
  many = $state.raw(false);
}

/** She looks at one of her feeds. */
export class Look {
  /** How far the swarm had come then. Too low until its newest item is known. */
  upTo: Mark = $state.raw({ item: 0, posted_at: 0 });
  /** The same by the first item that has come since. */
  before: Mark | null = null;

  constructor(upTo: Mark) {
    this.upTo = upTo;
  }
}

export class LiveList implements List, Live {
  private readonly held = new LiveRows();
  private readonly keeper: ListKeeper<Held>;
  /** Only the Inbox has them. */
  private readonly talks: LiveTalks | null;
  /** The newest row when the list was last opened, for the inbox her own last word when this browser
   * began. Null until the first page is there. */
  private mark = $state.raw<Mark | null>(null);
  talksWith = $state.raw<TalksWith | null>(null);
  /** What the server said last. It would move the faces while somebody looks at them. */
  private lastTalksWith: TalksWith | null = null;
  private takesTalksWith = true;
  /** More than 200 were let in. The first page then says what is newest. */
  private isComingAnew = false;
  private readonly shownRows = $derived.by(() => {
    const { shown } = this.held;
    if (!Array.isArray(shown)) return shown;
    // Together, or the later ones would push down what she is about to press.
    if (this.talks && !this.talks.shown) return null;
    const talks = besides(shown, this.hasMore, this.talks?.shown ?? []);
    return inOrder([...shown, ...talks]).flatMap(({ asRow }) => asRow ?? []);
  });
  /** What others have said last on each post she follows, unless the list has it anyway. */
  private readonly said = $derived.by(() => {
    const { shown, waiting } = this.held;
    if (!this.talks || !Array.isArray(shown)) return [];
    return besides([...shown, ...waiting], this.hasMore, this.talks.latest);
  });
  private readonly all = $derived.by(() => {
    if (!Array.isArray(this.held.shown) || (this.talks && !this.talks.shown)) return null;
    // Both what stands there of a talk and what will take its place.
    const talks = this.talks ? [...(this.talks.shown ?? []), ...this.talks.latest] : [];
    const own = newestOf(this.held);
    const said = besides(own, this.hasMore, talks);
    return inOrder([...own, ...said.filter((row, at) => said.indexOf(row) === at)]);
  });
  private readonly newest = $derived(
    inOrder([...newestOf(this.held), ...this.said])
      .slice(0, PAGE)
      .filter((row) => this.isNewer(row)),
  );

  /** Of one of her feeds: what it held when the list was made. When it is changed the board has another
   * list for it, and this one goes on with these, or its rows would go under her eyes. */
  follows = $state.raw<Follows | null>(null);
  /** Until they are asked for again. */
  isMoreRefused = $state.raw(false);

  // A list that only gives a number stands behind one that somebody looks at.
  private lookers = 0;
  /** Of a feed: what the last question about it covers. */
  private asked: { newest: Mark | undefined; isSure: boolean; first: Held | undefined } | null =
    null;
  /** She has opened it before the newest item of the swarm was known, so the mark falls short. */
  private short: Look | null = null;
  private users = 0;
  private unused = new AbortController();
  private readonly count = createSubscriber(() => this.use());
  private readonly look = createSubscriber(() => {
    if (this.lookers === 0) this.takesTalksWith = true;
    this.lookers += 1;
    const stop = this.use();
    return () => {
      this.lookers -= 1;
      if (this.lookers === 0) this.short = null;
      stop();
    };
  });

  constructor(
    private readonly source: Source,
    private readonly words: string,
    private readonly shared: Shared,
  ) {
    this.mark = words ? null : shared.kept.lastOpened(source);
    this.keepParts();
    this.keeper = new ListKeeper(
      this.held,
      (before) => this.ask(before),
      shared.isOurs,
      () => !this.talks?.shown?.length,
    );
    const isOld = (row: Held) => !this.mark || !isNewer(row, this.mark);
    this.talks =
      source.type === 'inbox' && !words
        ? new LiveTalks(shared, isOld, () => this.unused.signal)
        : null;
  }

  get rows(): readonly Row[] | 'gone' | null {
    this.look();
    return this.shownRows;
  }

  /** All that is here, the newest first, also what waits. For a list of several swarms. */
  get loaded(): readonly Held[] | null {
    this.look();
    return this.all;
  }

  get waiting(): number | 'many' {
    this.look();
    const { many, waiting } = this.held;
    // On her own page everything is hers, and nothing else would say that something is missing.
    const isTold = ({ author }: Held) => this.source.type === 'author' || author !== this.shared.me;
    if (many) return 'many';
    const said = this.said.filter((row) => this.isNewer(row));
    return waiting.filter(isTold).length + (this.talks ? waitingIn(said, this.talks).length : 0);
  }

  get hasMore(): boolean {
    return this.held.next !== null;
  }

  get news(): number | 'many' {
    this.count();
    return this.newsHere;
  }

  get newsHere(): number | 'many' {
    const count = this.newest.length;
    return this.held.many || count === PAGE ? 'many' : count;
  }

  get newRows(): readonly Row[] {
    this.count();
    return this.newest.flatMap(({ asRow }) => asRow ?? []);
  }

  isNew({ listed }: Row): boolean {
    return this.isNewer(listed);
  }

  letIn(): void {
    if (this.held.many) {
      this.takesTalksWith = true;
      // There a call that is not read stays new.
      this.isComingAnew = this.source.type !== 'inbox';
    } else this.talksWith = this.lastTalksWith;
    this.keeper.letIn();
    this.talks?.letIn();
    this.opened();
  }

  letInUnopened(): void {
    this.keeper.letIn();
    this.talks?.letIn();
  }

  /** Of a post that waits in a list of several swarms: whether the number there counts it. */
  isTold(row: Held): boolean {
    if (row.author === this.shared.me) return false;
    const { shown, waiting } = this.held;
    // What others say on a post she follows counts only until she has read it.
    return (
      waiting.includes(row) || (Array.isArray(shown) && shown.includes(row)) || this.isNewer(row)
    );
  }

  isOurs(row: Mark): boolean {
    return this.shared.isOurs(row);
  }

  more(): void {
    this.isMoreRefused = false;
    this.keeper.more();
  }

  /** A post of this page is stored. Calls back when its row is there, or nobody looks. */
  wrote(post: Mark, then: () => void): void {
    this.keeper.wrote(post, then);
    this.unused.signal.addEventListener('abort', then);
  }

  opened(): Look | null {
    const { shown, waiting, many } = this.held;
    // Before the rows are there, the first page says what is newest.
    if (this.source.type === 'inbox' || !Array.isArray(shown)) return null;
    // Only what she was shown: what waits is still new to her, also below what she has just written.
    const oldest = waiting.at(-1);
    let seen: Mark | undefined = oldest ? shown.find((row) => isNewer(oldest, row)) : shown[0];
    const isFeed = this.source.type === 'subscription';
    if (isFeed && !oldest && !many) seen = this.covered(shown);
    const isKnown = this.mark && (!seen || !isNewer(seen, this.mark));
    if (!isKnown) this.setMark(seen);
    if (isFeed && this.mark)
      this.shared.kept.keepOpened(this.source, this.mark, this.shared.heardUntil());
    if (!isFeed || !this.mark) return null;
    const look = this.short ?? new Look(this.mark);
    this.short = this.asked?.isSure ? null : look;
    this.complete();
    return look;
  }

  /** An address that is opened directly asks for its rows before anything else. So it asks once more as
   * soon as the newest item is known. */
  complete(): void {
    const isLookedAt = this.lookers > 0;
    if (this.short && isLookedAt && this.shared.items.knowsLast) this.keeper.connected();
  }

  /** The newest item of the swarm that would stand here if the feed brought it. So one that a word added
   * later brings is not new if it was there when she looked. */
  private covered(shown: readonly Held[]): Mark | undefined {
    const [top] = shown;
    // Until its rows are here, an answer covers nothing. Nor does it once the feed holds something else.
    if (!this.asked || !this.isCurrent || (this.asked.first && !shown.includes(this.asked.first)))
      return top;
    return later(this.asked.newest, top);
  }

  private reachFurther(look: Look): void {
    this.short = null;
    const { shown, waiting, many } = this.held;
    if (!Array.isArray(shown) || waiting.length > 0 || many) return;
    look.upTo = later(this.asked?.newest, look.upTo) ?? look.upTo;
    const seen = this.covered(shown);
    if (seen && this.mark && isNewer(seen, this.mark)) this.setMark(seen);
  }

  /** Another tab may have opened it. What is kept is older than what is known here if the browser has
   * no room. */
  readOpened(): void {
    if (this.words) return;
    const opened = this.shared.kept.lastOpened(this.source);
    if (opened && (!this.mark || isNewer(opened, this.mark))) this.mark = opened;
  }

  connected(): void {
    // What was posted without a line looks like what was there before.
    this.short = null;
    this.keeper.connected();
  }

  knock(row: Row, isForInbox: boolean): void {
    const { source, short } = this;
    // Every post of the swarm comes by here, not only those of this feed.
    if (short) short.before ??= rightBefore(row.listed);
    const isAsked =
      source.type === 'subscription'
        ? isIn(this.partsOf(source.name), row)
        : isAbout(source, row, isForInbox);
    if (isAsked) this.keeper.knock();
    const { kind } = row.listed;
    const isOnFollowed = kind.type === 'comment' && this.shared.followed()?.includes(kind.on);
    if (isOnFollowed && this.mark) this.talks?.ask();
  }

  isOnlyFollowed({ listed: { item } }: Row): boolean {
    const { shown } = this.held;
    return Array.isArray(shown) && shown.every((row) => row.item !== item);
  }

  /** The comments that are new to her in the talk that this one belongs to, the oldest first. Null if
   * she does not follow its post. */
  newsAround(item: number): readonly number[] | null {
    const { shown, latest } = this.talks ?? { shown: null, latest: [] };
    const talk = [...latest, ...(shown ?? [])].find(({ rows }) =>
      rows.some((row) => row.item === item),
    );
    if (!talk) return null;
    const news = talk.rows.filter((row) => this.isNewer(row)).map((row) => row.item);
    return news.reverse();
  }

  private isNewer(row: Named): boolean {
    if (row.author === this.shared.me || !this.mark || !isNewer(row, this.mark)) return false;
    const isOpen = this.source.type === 'inbox' && this.shared.held.has(keyOf(row));
    return isOpen || !this.shared.isRead(row);
  }

  private hearTalksWith(heard: TalksWith | null): void {
    this.lastTalksWith = heard;
    if (this.takesTalksWith) this.talksWith = heard;
    this.takesTalksWith = false;
  }

  private setMark(newest: Mark | undefined): void {
    // A search has no number beside it.
    if (this.words) return;
    this.mark = newest ?? { item: 0, posted_at: 0 };
    this.shared.kept.keepOpened(this.source, this.mark);
  }

  private use(): () => void {
    this.users += 1;
    this.shared.lists.add(this);
    this.keeper.connected();
    return () => {
      this.users -= 1;
      if (this.users > 0) return;
      this.shared.lists.delete(this);
      this.unused.abort();
      this.unused = new AbortController();
    };
  }

  /** Also before it asks for the first time, or it would begin with what the feed has become since. */
  keepParts(): void {
    if (this.source.type === 'subscription') this.partsOf(this.source.name);
  }

  private get isCurrent(): boolean {
    const { follows, source } = this;
    const now = source.type === 'subscription' ? this.shared.partsOf(source.name) : null;
    return follows === null || now === null || (now !== 'gone' && isSame(follows, now));
  }

  private partsOf(feed: string): Follows | null {
    const now = this.shared.partsOf(feed);
    if (now !== 'gone') this.follows ??= now;
    return this.follows;
  }

  /** By its name only while nobody has said what the feed holds. */
  private get question(): Source | Choices {
    const { source } = this;
    const parts = source.type === 'subscription' && this.partsOf(source.name);
    return parts ? { type: 'choices', ...parts } : source;
  }

  /** Her feed has ended. The posts stay, and so do the rows that stand there. One whose words nobody has
   * said yet has just been made in a terminal. */
  private get isEnded(): boolean {
    const { source, held } = this;
    const isGone = source.type === 'subscription' && this.shared.partsOf(source.name) === 'gone';
    // What was announced before the end is still found.
    return isGone && this.follows !== null && Array.isArray(held.shown) && !held.many;
  }

  private async ask(before: number | null): ReturnType<AskPage<Held>> {
    const { calls, items } = this.shared;
    // Nothing comes above any more. As lost it would stay wanted, and older ones would wait for it.
    if (this.isEnded && before === null) return { rows: this.all ?? [], next: this.held.next };
    // One that is heard of while the question is under way may be missing in the answer.
    const [newest, isSure] = [this.short?.before ?? items.last, items.knowsLast];
    const answer = await calls
      .ask(
        { type: 'feed', source: this.question, words: this.words || null, before },
        { wished: this.lookers > 0, signal: this.unused.signal },
      )
      // Nobody looks at it any more.
      .catch(() => 'lost' as const);
    if (answer === 'lost') return 'lost';
    if (answer.type === 'refused') {
      if (before !== null) this.isMoreRefused = true;
      // Words without a letter, or too many, are found nowhere.
      if (answer.refusal.code === 'invalid') return { rows: [], next: null };
      const { code } = answer.refusal;
      if (code !== 'subscription_gone' && code !== 'not_found') return 'lost';
      // The posts of her feed stay, whatever has become of it.
      const stays = this.source.type === 'subscription' && Array.isArray(this.held.shown);
      return stays ? 'lost' : 'gone';
    }
    const rows = answer.rows.map((row) => items.hearRow(row));
    if (before === null) {
      if (this.source.type === 'subscription') this.asked = { newest, isSure, first: rows[0] };
      if (this.short && isSure) this.reachFurther(this.short);
      if (!this.words && (!this.mark || this.isComingAnew)) {
        const last = this.source.type === 'inbox' ? await this.askOwnLast() : rows[0];
        if (last === 'lost') return 'lost';
        this.setMark(this.asked ? later(this.asked.newest, last) : last);
        this.isComingAnew = false;
      }
      this.hearTalksWith(answer.talks_with);
      // Only now it is known what is new.
      this.talks?.ask();
    }
    return { rows, next: answer.next };
  }

  /** In a new browser new is what came to her after her own last word. If she has never written,
   * everything is. */
  private async askOwnLast(): Promise<Mark | undefined | 'lost'> {
    const { calls, me } = this.shared;
    const source = { type: 'author', name: me } as const;
    const answer = await calls
      .ask(
        { type: 'feed', source, words: null, before: null },
        { wished: this.lookers > 0, signal: this.unused.signal },
      )
      .catch(() => 'lost' as const);
    if (answer === 'lost') return 'lost';
    if (answer.type === 'feed') return answer.rows[0]?.listed;
    return answer.refusal.code === 'not_found' ? undefined : 'lost';
  }
}

function newestOf({ shown, waiting }: Rows<Held>): Held[] {
  return inOrder([...waiting, ...(Array.isArray(shown) ? shown : [])]);
}

const inOrder = (rows: Held[]) => rows.sort((a, b) => b.item - a.item);

const rightBefore = ({ item, posted_at }: Mark): Mark => ({ item: item - 1, posted_at });

const later = (one: Mark | undefined, other: Mark | undefined) =>
  one && other ? (isNewer(other, one) ? other : one) : (one ?? other);

function isAbout(
  source: Exclude<Source, { type: 'subscription' }>,
  { listed }: Row,
  isForInbox: boolean,
): boolean {
  switch (source.type) {
    case 'swarm':
      return true;
    case 'inbox':
      return isForInbox;
    case 'topic':
      return listed.topics.includes(source.name);
    case 'author':
      return listed.author === source.name;
  }
}

/** While nobody has said what the feed holds, it can be about anything. */
const isIn = (parts: Follows | null, row: Row): boolean =>
  !parts || parts.everything || broughtBy(parts, row) !== null;
