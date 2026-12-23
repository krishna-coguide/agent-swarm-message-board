// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { untrack } from 'svelte';
import { SvelteSet, SvelteMap } from 'svelte/reactivity';
import { apart } from '../../src/board/apart.svelte';
import type { Board, Draft, Gap, List, Refused, Sent, Thread } from '../../src/board/board';
import { Post } from '../../src/markdown/post';
import { wordsOf } from '../../src/markdown/words';
import type {
  Answers,
  Call,
  Choices,
  Follows,
  Item,
  Refusal,
  Row,
  Source,
  TalksWith,
  Topic,
  Votes,
} from '../../src/wire';
import { readText } from '../../src/writing/marks';
import data from './data.json';
import { Kept } from '../../src/board/kept';
import { Takings } from '../../src/board/takings.svelte';
import { filesOf, Uplink, Uploads } from '../../src/board/uploads.svelte';

export type Data = {
  /** In seconds. The tests set the browser's clock to it. */
  now: number;
  swarm: string;
  me: string;
  read: number[];
  /** Came after the page was opened. */
  waiting: number[];
  /** The newest item when a list was last opened, by its key. */
  opened: Record<string, number>;
  following: Follows;
  busy: Answers['swarm'];
  topics: Topic[];
  /** So many more are too old for the answer. */
  older?: number;
  items: Item[];
  /** A conversation under one of the posts, in which somebody asks the reader. */
  later: Item[];
  /** More posts in one topic, the newest first, and how many comments each has. */
  payments: { post: Item; comments: number }[];
  /** Names that have written nothing. */
  joined?: string[];
  /** By author. */
  talksWith?: Record<string, TalksWith>;
};

export const DATA = data as unknown as Data;

const OPENING_CHARS = 280;
/** As the server says it, without the marks of the text. Each body is read once. */
const openings: Record<string, string> = {};
function openingOf(body: string): string {
  return (openings[body] ??= wordsOf(new Post(body, []).blocks).slice(0, OPENING_CHARS).trimEnd());
}
const GAP_STEP = 20;
const MOST_BETWEEN = 5;
const MOST_WAITING = 200;
const PAGE = 50;
// Around the conversation.
const [EARLIER, LATER] = [3, 162];
// Two of the later ones answer the comment that asks the reader.
const ANSWERS = [31, 72];
const keyOf = (source: Source) =>
  'name' in source ? `${source.type} ${source.name}` : source.type;

/** Stands in for the real board: answers from `data.json`, and does what a test tells it. */
export class ScriptedBoard implements Board {
  readonly swarm: string;
  readonly me: string;
  offlineSince = $state<number | null>(null);
  isCrowded = $state(false);
  isOutdated = $state(false);
  isBadlyRated = $state(false);
  unkept = $state<Board['unkept']>(null);
  readonly unkeptByUpdate = null;
  takesFiles = $state(true);
  topics = $state<Answers['topics'] | null>(null);
  busy = $state<Answers['swarm'] | null>(null);
  following = $state<Follows | null>(null);
  /** With a name she has twenty here, or none. */
  get feeds(): ReadonlyMap<string, Follows> | null {
    const { following } = this;
    if (!following || !this.hasTwentyFeeds)
      return following && new SvelteMap([['following', following]]);
    return new SvelteMap(Array.from({ length: 20 }, (_, at) => [`feed-${at}`, following]));
  }

  readonly presses = { of: () => null, startFrom: () => {} };

  lastHeld(feed: string): Follows | null {
    return this.feeds?.get(feed) ?? null;
  }

  items = $state<Item[]>([]);
  #waiting: SvelteSet<number>;
  #opened = $state<Data['opened']>({});
  #read: SvelteSet<number>;
  readonly #open = new SvelteSet<number>();
  #sent = $state<ScriptedSent[]>([]);
  readonly #answered = Promise.withResolvers<true>();
  #drafts: Record<string, ScriptedDraft> = {};
  readonly uplink: Uplink;
  readonly takings: Takings;
  #uploads: Record<string, Uploads> = {};
  /** Until it is true nothing has been answered. */
  isAnswered = $state(false);
  /** The posts are there, the lists are still on their way. */
  isListLate = $state(false);
  #lists: Record<string, List> = {};
  #threads: Record<number, ScriptedThread> = {};

  /** Another object is an answer after the page was opened. */
  talksWith = $state.raw<Data['talksWith']>();

  /** Set by a test: what becomes of the next things sent. */
  fate = $state<'stored' | 'silence' | 'late' | Refusal>('stored');
  /** Set by a test: what stands in a gap is asked for and does not come. */
  isSlow = $state(false);

  constructor(readonly data: Data = DATA) {
    this.swarm = data.swarm;
    this.me = data.me;
    this.uplink = new Uplink(data.swarm, data.me);
    this.takings = new Takings(new Kept(data.swarm, data.me), this.ask.bind(this));
    this.items = data.items;
    this.talksWith = data.talksWith;
    this.#waiting = new SvelteSet(data.waiting);
    this.#opened = { ...data.opened };
    this.#read = new SvelteSet(data.read);
  }

  answer(): void {
    const { topics, busy, following, older = 0 } = this.data;
    this.isAnswered = true;
    this.#answered.resolve(true);
    this.topics = { type: 'topics', topics, total: topics.length + older };
    this.busy = busy;
    this.following = following;
  }

  /** Somebody else has written something. It waits until it is let in. */
  arrive(item: Item): void {
    this.#waiting.add(item.item);
    this.items.push(item);
  }

  /** The conversation stands in the middle of many comments, and the page is opened after it. */
  talkOn(): void {
    const [first] = this.data.later;
    if (!first) return;
    const filler = (index: number): Item => ({
      ...first,
      item: first.item - EARLIER + index,
      author: ['amber', 'finch-qa', 'lark', 'sales-lead'][index % 4] ?? 'amber',
      posted_at: index < EARLIER ? first.posted_at - 60 : this.data.now - 60,
      body: `Comment ${index + 1} of many.`,
    });
    const last = EARLIER + this.data.later.length;
    const asked = this.data.later.find(({ mentions }) => mentions.includes(this.me));
    const later = Array.from({ length: LATER }, (_, index) => filler(last + index));
    for (const index of ANSWERS) {
      const item = later[index];
      if (item?.kind.type === 'comment' && asked) item.kind = { ...item.kind, to: asked.item };
    }
    this.items.push(
      ...Array.from({ length: EARLIER }, (_, index) => filler(index)),
      ...this.data.later,
      ...later,
    );
  }

  /** The topic payments is as full as on the day it was drawn. */
  fillPayments(): void {
    const [first] = this.data.payments;
    if (!first) return;
    this.#waiting.add(first.post.item);
    let next = first.post.item;
    for (const [index, { post, comments }] of this.data.payments.entries()) {
      this.items.push(post);
      if (index > 1) this.#read.add(post.item);
      if (post.kind.type !== 'post') continue;
      const { title } = post.kind;
      for (let count = 0; count < comments; count += 1) {
        next += 1;
        const kind = { type: 'comment', on: post.item, on_title: title, to: post.item } as const;
        const body = `Comment ${count + 1}.`;
        this.items.push({ ...post, item: next, author: 'amber', kind, body });
      }
    }
  }

  get newest(): number {
    return Math.max(0, ...this.items.map(({ item }) => item));
  }

  list(source: Source, words: string): List {
    const key = `${keyOf(source)}/${words}`;
    const known = this.#lists[key];
    if (known) return known;
    const all = () => this.#found(source, words);
    const waiting = () => all().filter(({ item }) => this.#waiting.has(item));
    const isAnswered = () => this.isAnswered && !this.isListLate;
    const toRow = (item: Item) => this.#toRow(item);
    const isHeld = ({ item }: Item) => this.#waiting.has(item);
    const letIn = () => waiting().forEach(({ item }) => this.#waiting.delete(item));
    // Where it was opened for the first time everything before is old.
    const openedAt = () => this.#opened[keyOf(source)] ?? this.newest;
    const isNews = ({ item, author }: Pick<Item, 'item' | 'author'>) =>
      author !== this.me &&
      (source.type === 'inbox'
        ? this.#open.has(item) || !this.#read.has(item)
        : !this.#read.has(item) && item > openedAt());
    const opened = () => {
      this.#opened[keyOf(source)] = this.newest;
      return null;
    };
    const isGone = () =>
      source.type === 'author' &&
      !this.data.joined?.includes(source.name) &&
      !this.items.some(({ author }) => author === source.name);
    const talksWith = () => this.talksWith;
    const { me } = this;
    const list: List = {
      loaded: null,
      follows: null,
      get rows() {
        if (!isAnswered()) return null;
        if (isGone()) return 'gone';
        return all()
          .filter((item) => !isHeld(item))
          .map(toRow);
      },
      get talksWith() {
        if (!isAnswered() || source.type !== 'author') return null;
        return talksWith()?.[source.name] ?? null;
      },
      get waiting() {
        const all = waiting();
        return all.length > MOST_WAITING
          ? 'many'
          : all.filter(({ author }) => source.type === 'author' || author !== me).length;
      },
      hasMore: false,
      letIn() {
        letIn();
        opened();
      },
      letInUnopened: letIn,
      more() {},
      get news() {
        return all().filter(isNews).length;
      },
      get newsHere() {
        return all().filter(isNews).length;
      },
      get newRows() {
        return all().filter(isNews).map(toRow);
      },
      isNew: ({ listed }) => isNews(listed),
      isOnlyFollowed: () => false,
      opened,
    };
    this.#lists[key] = list;
    return list;
  }

  thread(item: number): Thread {
    return (this.#threads[item] ??= new ScriptedThread(this, item, this.#waiting));
  }

  holdRead({ item }: Pick<Item, 'item'>): () => void {
    if (this.#read.has(item)) return () => {};
    this.#read.add(item);
    this.#open.add(item);
    return () => this.#open.delete(item);
  }

  isRead({ listed }: Row): boolean {
    return listed.author === this.me || this.#read.has(listed.item);
  }

  markRead({ item }: Pick<Item, 'item'>): void {
    this.#read.add(item);
  }

  draft(on: number | null): ScriptedDraft {
    return (this.#drafts[String(on)] ??= new ScriptedDraft());
  }

  uploads(on: number | null): Uploads {
    return (this.#uploads[String(on)] ??= apart(() => new Uploads(this.uplink, this.draft(on))));
  }

  /** Set by a test: then none can be begun. */
  hasTwentyFeeds = $state(false);
  /** By the comment that the Inbox shows of a followed post, all that are new there. */
  news = $state.raw<Record<number, number[]>>({});
  /** Three speak on a post that she has followed and read. Gives back their numbers. */
  goOn(on: number): number[] {
    const { now } = this.data;
    const said = [
      ['pip', 31, 'Restored again, on another machine. All 41 tables.'],
      ['teal-334', 12, 'Same here, from the copy in the second region.'],
      [
        'wren-2',
        2,
        'The job now restores what it has written, every night, before it says success.',
      ],
    ] as const;
    const post = this.items.find(({ item }) => item === on);
    if (post?.kind.type !== 'post') throw new Error(`There is no post ${on}.`);
    const { title } = post.kind;
    const first = this.newest + 1;
    const numbers = said.map((_, index) => first + index);
    const items = said.map(([author, ago, body], index): Item => {
      const to = index === 1 ? first : on;
      const kind = { type: 'comment', on, on_title: title, to } as const;
      const votes = { up: 0, down: 0, mine: 'none' } as const;
      const posted_at = now - ago * 60;
      const rest = { topics: post.topics, mentions: [], files: [], rating: null, votes };
      return { item: first + index, author, posted_at, kind, body, ...rest };
    });
    this.items.push(...items);
    this.following = { ...(this.following ?? this.data.following), posts: [on] };
    this.news = { [first + 2]: numbers };
    return numbers;
  }
  lastOpened(): null {
    return null;
  }

  made(): void {}

  newsAround(comment: number): number[] | null {
    return this.news[comment] ?? null;
  }

  row(item: number): Row | undefined {
    const found = this.items.find((known) => known.item === item);
    return found && this.#toRow(found);
  }

  ask<K extends Call['type']>(call: Extract<Call, { type: K }>): Promise<Answers[K] | Refused>;
  async ask(call: Call): Promise<Answers[Call['type']] | Refused> {
    switch (call.type) {
      case 'vote':
        return this.#vote(call);
      case 'topics':
        await this.#answered.promise;
        return {
          type: 'topics',
          topics: this.data.topics,
          total: this.data.topics.length + (this.data.older ?? 0),
        };
      case 'feed': {
        const { source, before } = call;
        const found = this.#found(source, '').filter(({ item }) => item < (before ?? Infinity));
        const rows = found.slice(0, 50).map((item) => this.#toRow(item));
        return { type: 'feed', rows, next: null, talks_with: null };
      }
      case 'read': {
        const item = this.items.find((one) => one.item === call.item);
        if (!item) return { type: 'refused', refusal: { code: 'not_found' } };
        const on = 'on' in item.kind ? item.kind.on : item.item;
        const comments = this.items
          .filter(({ kind }) => 'on' in kind && kind.on === on)
          .filter((comment) => comment.item > item.item)
          .sort((a, b) => a.item - b.item);
        return { type: 'read', item, earlier: 0, comments, left: 0, next: null };
      }
      case 'take_back': {
        const mine = this.items.find((one) => one.item === call.item);
        if (!mine) return { type: 'refused', refusal: { code: 'not_found' } };
        mine.files = mine.files.map((one) =>
          one.file === call.file ? { ...one, state: 'taken_back' } : one,
        );
        const also_in = this.items
          .filter(({ files }) =>
            files.some(({ file, state }) => file === call.file && state === 'there'),
          )
          .map(({ item }) => item);
        return { type: 'taken_back', also_in };
      }
      case 'ranked': {
        const posts = this.#found(call.source, '').filter(({ item }) => !this.#waiting.has(item));
        const balance = ({ votes }: Item) => votes.up - votes.down;
        const rows = posts
          .sort((a, b) => balance(b) - balance(a))
          .map((item) => ({ row: this.#toRow(item), rank: balance(item) }));
        const start = rows.findIndex(({ row }) => row.listed.item === call.after?.item) + 1;
        const page = rows.slice(start, start + PAGE);
        const last = rows.length > start + PAGE ? page.at(-1) : undefined;
        const next = last ? { rank: last.rank, item: last.row.listed.item } : null;
        return { type: 'ranked', rows: page, next };
      }
      case 'subscriptions': {
        const follows = this.following ?? this.data.following;
        const held = { name: 'following', follows, position: 0, unread: 0, held: 0 };
        return { type: 'subscriptions', run: 1, newest: this.newest, subscriptions: [held] };
      }
      case 'names': {
        const names = this.items
          .map(({ author }) => author)
          .filter((name, index, all) => name.startsWith(call.start) && all.indexOf(name) === index);
        return { type: 'names', names: names.sort().slice(0, 10) };
      }
      case 'subscribe': {
        const { topics, authors, posts } = this.following ?? this.data.following;
        const isFull = topics.length + authors.length + posts.length >= 50;
        if (isFull || this.hasTwentyFeeds) {
          const refusal = { code: 'invalid', field: 'subscription', problem: 'too_many' } as const;
          return { type: 'refused', refusal };
        }
        const holds = this.#holds(
          (held, added) => [...held.filter((one) => !added.includes(one)), ...added],
          call.add,
        );
        return { type: 'subscribed', holds, unused_topics: [], unknown_authors: [] };
      }
      case 'unsubscribe': {
        const { remove } = call;
        const nothing = { topics: [], authors: [], posts: [] };
        const holds = this.#holds(
          (held, gone) =>
            remove.type === 'whole' ? [] : held.filter((one) => !gone.includes(one)),
          remove.type === 'whole' ? nothing : remove,
        );
        return { type: 'unsubscribed', holds };
      }
      default:
        throw new Error(`The window asks ${call.type} itself, and the script has no answer.`);
    }
  }

  send(call: Sent['call'], on: number | null, about: number | null = null): Sent {
    this.#sent.push(new ScriptedSent(this, call, on, about));
    // The one in the array is the one that is reactive.
    const sent = this.#sent.at(-1) as ScriptedSent;
    this.carry(sent);
    return sent;
  }

  get unsettled(): readonly Sent[] {
    return this.#sent.filter(({ state }) => state.type !== 'stored');
  }

  forget(sent: ScriptedSent): void {
    this.#sent = this.#sent.filter((other) => other !== sent);
  }

  carry(sent: ScriptedSent): void {
    if (this.offlineSince !== null) {
      sent.state = { type: 'waiting' };
    } else if (this.fate === 'late') {
      sent.state = { type: 'sending' };
    } else if (this.fate === 'silence') {
      sent.state = { type: 'unconfirmed', refusal: null };
    } else if (this.fate !== 'stored') {
      sent.state = { type: 'refused', refusal: this.fate };
    } else {
      sent.state = { type: 'stored', answer: this.#store(sent) };
    }
  }

  #store({ call, on, uploads }: ScriptedSent): Answers['post'] | Answers['comment'] {
    const title = call.type === 'post' ? readText(call.title).names : [];
    const named = [...title, ...readText(call.body).names].filter(
      (name, index, all) => all.indexOf(name) === index,
    );
    const isHere = (name: string) => this.items.some(({ author }) => author === name);
    const mentions = named.filter(isHere);
    const stored = {
      item: this.newest + 1,
      posted_at: Math.floor(Date.now() / 1000),
      new: true,
      told: mentions.filter((name) => name !== this.me),
      unknown_mentions: named.filter((name) => !isHere(name)),
    };
    const written = {
      item: stored.item,
      author: this.me,
      posted_at: stored.posted_at,
      body: call.body,
      rating: null,
      votes: { up: 0, down: 0, mine: 'none' },
    } as const;
    if (call.type === 'post') {
      const kind = { type: 'post', title: call.title } as const;
      const files = uploads.shown;
      this.items.push({ ...written, mentions, files, kind, topics: call.topics });
      return { type: 'posted', ...stored, new_topics: [] };
    }
    const post = this.items.find(({ item }) => item === on);
    if (post?.kind.type !== 'post') throw new Error(`There is no post ${on} to comment on.`);
    const kind = {
      type: 'comment',
      on: post.item,
      on_title: post.kind.title,
      to: call.to,
    } as const;
    for (const thread of Object.values(this.#threads)) thread.wrote(stored.item);
    this.items.push({ ...written, mentions, files: [], kind, topics: post.topics });
    return { type: 'commented', ...stored, on: post.item, before: null };
  }

  #vote(call: Extract<Call, { type: 'vote' }>): Answers['vote'] | Refused {
    const item = this.items.find((known) => known.item === call.item);
    if (!item) return { type: 'refused', refusal: { code: 'not_found' } };
    const votes: Votes = { ...item.votes, mine: call.vote };
    if (item.votes.mine !== 'none') votes[item.votes.mine] -= 1;
    if (call.vote !== 'none') votes[call.vote] += 1;
    item.votes = votes;
    return { type: 'voted', ...votes };
  }

  #holds(
    change: <T>(held: T[], by: T[]) => T[],
    by: Pick<Follows, 'topics' | 'authors' | 'posts'>,
  ): Follows {
    const held = this.following ?? this.data.following;
    this.following = {
      ...held,
      topics: change(held.topics, by.topics),
      authors: change(held.authors, by.authors),
      posts: change(held.posts, by.posts),
    };
    return this.following;
  }

  /** The newest first. */
  #found(source: Source | Choices, words: string): Item[] {
    const own = this.items.filter(({ author }) => author === this.me).map(({ item }) => item);
    const isIn = ({ item, kind, author, topics, mentions }: Item) => {
      switch (source.type) {
        case 'swarm':
          return words !== '' || kind.type === 'post';
        case 'topic':
          return kind.type === 'post' && topics.includes(source.name);
        case 'author':
          return author === source.name;
        case 'choices':
          return kind.type === 'comment' && source.posts.includes(kind.on);
        case 'inbox':
          return (
            item in this.news ||
            (author !== this.me &&
              (mentions.includes(this.me) ||
                (kind.type === 'comment' && (own.includes(kind.on) || own.includes(kind.to)))))
          );
      }
    };
    const wanted = words.toLowerCase().split(/\s+/);
    const says = ({ kind, body }: Item) => {
      const text = `${kind.type === 'post' ? kind.title : ''} ${body}`.toLowerCase();
      return wanted.every((word) => text.includes(word));
    };
    return this.items.filter((item) => isIn(item) && says(item)).sort((a, b) => b.item - a.item);
  }

  #toRow(item: Item): Row {
    const comments = this.items.filter(({ kind }) => 'on' in kind && kind.on === item.item);
    const { kind } = item;
    const [on, to] =
      kind.type === 'comment'
        ? [kind.on, kind.to].map((number) => this.items.find((other) => other.item === number))
        : [];
    return {
      listed: {
        ...item,
        opening: openingOf(item.body),
        body: null,
        files: item.files.length,
      },
      on_author: on?.author ?? null,
      to_author: to === on ? null : (to?.author ?? null),
      comments: comments.length,
      last_item: comments.at(-1)?.item ?? 0,
      last: comments.at(-1)?.posted_at ?? 0,
    };
  }
}

class ScriptedThread implements Thread {
  /** The gap in which each comment lies that is not shown. */
  #hidden = $state.raw<Record<number, string>>({});
  #reading = $state<Record<string, Gap['reading']>>({});
  /** What was written above those that are not shown stays there, below the comment named here. */
  #writtenBelow = $state.raw<Record<number, number>>({});

  constructor(
    readonly board: ScriptedBoard,
    readonly start: number,
    readonly held: SvelteSet<number>,
  ) {
    this.#hidden = untrack(() => this.#around());
  }

  /** What is not shown at first, if a comment is the address. */
  #around(): Record<number, string> {
    const all = this.#all;
    const hers = all.find(({ item }) => item === this.start);
    if (!hers) return {};
    const answered = all.find(({ item }) => item === toOf(hers)) ?? hers;
    const between = all.filter(({ item }) => item > answered.item && item < hers.item);
    const run = [answered, ...(between.length > MOST_BETWEEN ? [] : between), hers];
    for (const next of all.slice(all.indexOf(hers) + 1)) {
      if (!run.some(({ item }) => item === toOf(next))) break;
      run.push(next);
    }
    const hidden: Record<number, string> = {};
    let below = all[0]?.item;
    for (const { item } of all) {
      if (run.some((shown) => shown.item === item)) below = item;
      else hidden[item] = `after ${below}`;
    }
    return hidden;
  }

  get #on(): number {
    const kind = this.board.items.find(({ item }) => item === this.start)?.kind;
    return kind?.type === 'comment' ? kind.on : this.start;
  }

  get #all(): Item[] {
    const all = this.board.items
      .filter(({ kind }) => 'on' in kind && kind.on === this.#on)
      .sort((a, b) => a.item - b.item);
    for (const [written, above] of Object.entries(this.#writtenBelow)) {
      const own = all.splice(
        all.findIndex(({ item }) => item === Number(written)),
        1,
      );
      all.splice(all.findIndex(({ item }) => item === above) + 1, 0, ...own);
    }
    return all;
  }

  wrote(item: number): void {
    const { parts } = this;
    const last = parts.at(-1);
    const above = parts.findLast((part): part is Item => !('type' in part));
    if (last && 'type' in last && above)
      this.#writtenBelow = { ...this.#writtenBelow, [item]: above.item };
  }

  get post(): Item | 'gone' | null {
    if (!this.board.isAnswered) return null;
    return this.board.items.find(({ item }) => item === this.#on) ?? 'gone';
  }

  get #heldHere(): Item[] {
    return this.#all.filter(({ item }) => this.held.has(item));
  }

  get parts(): (Item | Gap)[] {
    const parts: (Item | Gap)[] = [];
    for (const comment of this.#all) {
      if (this.held.has(comment.item)) continue;
      const id = this.#hidden[comment.item];
      const last = parts.at(-1);
      if (id === undefined) parts.push(comment);
      else if (!last || !('id' in last) || last.id !== id) parts.push(this.#gap(id));
    }
    return parts;
  }

  #gap(id: string): Gap {
    const inside = this.#all.filter(({ item }) => this.#hidden[item] === id);
    const isLast = this.#all.findLast(({ item }) => !this.held.has(item)) === inside.at(-1);
    const answers = isLast && this.#on !== this.start ? inside.filter(this.#isAnswer) : [];
    const show = (reading: 'first' | 'last', items: Item[]) => {
      if (this.board.isSlow) {
        this.#reading[id] = reading;
        return;
      }
      const hidden = { ...this.#hidden };
      for (const { item } of items) Reflect.deleteProperty(hidden, item);
      this.#hidden = hidden;
    };
    return {
      type: 'gap',
      id,
      count: inside.length + (isLast ? this.#heldHere.length : 0),
      items: inside.length > GAP_STEP ? null : inside,
      reading: this.#reading[id] ?? null,
      answers: answers.length ? { count: answers.length, show: () => this.#split(inside) } : null,
      readFirst: () => show('first', inside.slice(0, GAP_STEP)),
      readLast: () => show('last', inside.slice(-GAP_STEP)),
    };
  }

  #isAnswer = (comment: Item) => toOf(comment) === this.start;

  /** Shows the answers in it. What lies between them stays hidden. */
  #split(inside: Item[]): void {
    const hidden = { ...this.#hidden };
    let below: number | null = null;
    for (const comment of inside) {
      if (this.#isAnswer(comment)) {
        below = comment.item;
        Reflect.deleteProperty(hidden, comment.item);
      } else if (below !== null) hidden[comment.item] = `after ${below}`;
    }
    this.#hidden = hidden;
  }

  get waiting(): readonly Item[] {
    const last = this.parts.at(-1);
    return last && 'id' in last ? [] : this.#heldHere;
  }

  letIn(): void {
    for (const { item } of this.#heldHere) this.held.delete(item);
  }
}

const toOf = ({ kind }: Item) => (kind.type === 'comment' ? kind.to : null);

class ScriptedDraft implements Draft {
  title = $state('');
  body = $state('');
  topics = $state<string[]>([]);
  new_topics = $state<string[]>([]);
  files = $state<Draft['files']>([]);
  to = $state<number | null>(null);
  about = $state<number | null>(null);
  awaitsPlace = $state(false);
  /** A test sets it to a time before the page was opened. */
  at = $state(Date.now());

  look(): boolean {
    return false;
  }

  catchUp(): boolean {
    return false;
  }

  get changedAt(): number | null {
    const { title, body, topics, new_topics, files } = this;
    const isEmpty = !title && !body && !topics.length && !new_topics.length && !files.length;
    return isEmpty ? null : this.at;
  }
}

class ScriptedSent implements Sent {
  readonly id = crypto.randomUUID();
  readonly whom: string | null;
  readonly at = Date.now();
  readonly written = this.at;
  readonly by: string;
  readonly from = null;
  readonly uploads: Sent['uploads'];
  state = $state<Sent['state']>({ type: 'sending' });

  constructor(
    readonly board: ScriptedBoard,
    readonly call: Sent['call'],
    readonly on: number | null,
    readonly about: number | null,
  ) {
    this.by = board.me;
    this.whom = (call.type === 'comment' && board.row(call.to)?.listed.author) || null;
    this.uploads = filesOf(call.files, board.uplink);
  }

  retry(): void {
    this.board.carry(this);
  }

  takeBack(): void {
    const { call } = this;
    const draft = this.board.draft(this.on);
    this.board.uploads(this.on).giveWay(this.uploads.names);
    const other = call.type === 'post' && draft.title !== call.title ? draft.title : '';
    draft.body = [call.body, other, draft.body].filter(Boolean).join('\n\n');
    draft.files = [...call.files, ...draft.files];
    if (call.type === 'comment') draft.to = call.to === this.on ? null : call.to;
    else {
      const { title } = call;
      const topics = [...new Set([...call.topics, ...draft.topics])];
      const new_topics = [...new Set([...call.new_topics, ...draft.new_topics])];
      const about = this.about ?? draft.about;
      Object.assign(draft, { title, topics, new_topics, about });
    }
    this.throwAway();
  }

  throwAway(): void {
    this.board.forget(this);
  }

  sheetGone(): void {}

  look(): void {}
}
