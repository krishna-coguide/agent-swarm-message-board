// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Page, WebSocketRoute } from '@playwright/test';
import examples from '../../../crates/wire/examples.json' with { type: 'json' };
import type { AnyCall } from '../../src/board/checks';
import type { Step } from '../../src/feeds/press';
import { Feeds } from '../feeds/feeds';
import type {
  Choices,
  Follows,
  Item,
  Refusal,
  Row,
  Source,
  TalksWith,
  Topic,
  Vote,
} from '../../src/wire';

const START = 1_797_902_000;
/** When a page is opened for it: on the day after. By the date of the machine its posts would get older from
 * day to day, and what the page says of them another one. */
export const NOW = Date.UTC(2026, 11, 23, 14);

type Message = { type: string; id: number; call: AnyCall };
/** Whom it was opened for, and the numbers of its `watch` calls. */
type Line = { route: WebSocketRoute; name: string; swarm?: number; inbox?: number };

/** What a page of the same browser does that has a new password. Two can do it at once. */
export async function changePassword(page: Page, swarm: string) {
  const change = await page.evaluateHandle((swarm) => {
    const { promise, resolve } = Promise.withResolvers<null>();
    const address = `ws://${location.host}/s/${swarm}/socket`;
    void navigator.locks.request(address, { mode: 'shared' }, () => promise);
    return { end: () => resolve(null) };
  }, swarm);
  return { end: () => change.evaluate(({ end }) => end()) };
}

/** All that these have said is in the page, and it has asked for nothing since: one answer can lead to
 * the next question. Whatever a test does then, with the clock too, comes after it. */
export async function settled(page: Page, ...servers: Server[]): Promise<void> {
  const exchanged = () => servers.reduce((sum, server) => sum + server.exchanged, 0);
  for (let quiet = 0, before = exchanged(); quiet < 2; before = exchanged()) {
    await page.evaluate(() => {});
    quiet = exchanged() === before ? quiet + 1 : 0;
  }
}

/** A server in small behind the socket of the page: what it stores, it keeps. */
export class Server {
  readonly items: Item[] = [];
  readonly calls: AnyCall[] = [];
  name = 'dana';
  /** In every topic within the last hour. */
  speaking: string[] = [];
  /** Comments in one answer. */
  most = Infinity;
  /** Rows in one answer. */
  mostRows = 50;
  /** The posts in the subscription `following`. */
  following: number[] = [];
  /** The topics in it. */
  followedTopics: string[] = [];
  /** Topics so old that the list of all only counts them. */
  oldTopics: string[] = [];
  /** The people in it. */
  followedAuthors: string[] = [];
  /** In a subscription that she has made in a terminal. */
  elsewhere: Partial<Follows> | null = null;
  /** Those with a name. */
  readonly feeds = new Feeds();
  /** By the number of the post. */
  readonly ranks = new Map<number, number>();
  /** Who is found by the beginning of a name. */
  members: string[] = [];
  /** A name that nobody has. */
  nobody: string | null = null;
  /** Of every author. */
  talksWith: TalksWith | null = null;
  /** Instead of `welcome`. */
  refusal: Refusal | null = null;
  /** Instead of any rows. */
  givesNoRows: Refusal | null = null;
  /** Instead of storing anything. */
  takesNothing: Refusal | null = null;
  /** The hashes of what has gone up. The kinds are no matter here. */
  readonly files = new Set<string>();
  takesFiles = true;
  /** Instead of deleting a file that is taken back. */
  deletesNothing = false;
  /** Before anybody is let in. False: the line breaks. */
  onHello: () => unknown = () => true;
  /** Called with each call before it is worked on. False: it gets lost on the way. */
  onCall: (call: AnyCall) => boolean | Promise<boolean> = () => true;
  /** False: the answer gets lost on the way. */
  onAnswer: (call: AnyCall) => boolean = () => true;
  /** This page alone finds no way to it. */
  away: Page | null = null;
  private lines: Line[] = [];
  /** How much it has heard and said. */
  exchanged = 0;

  constructor(private readonly swarm = 'atlas') {}

  /** Pages that are let in now. */
  get visitors(): number {
    return this.lines.length;
  }

  async open(page: Page): Promise<void> {
    // Only the date is another one. Playwright's clock would take the real frames and timers away too. What a
    // test puts in by `addInitScript` still has that of the machine.
    await page.addInitScript((ahead) => {
      const shift = () => {
        const { Date, requestAnimationFrame } = window;
        // For another server it has been done. A test's own clock is known by its frames.
        const isReal = [Date, requestAnimationFrame].every((one) =>
          `${one}`.includes('[native code]'),
        );
        if (!isReal) return;
        window.Date = class extends Date {
          constructor(...given: [] | [number]) {
            super(...(given.length ? given : ([Date.now() + ahead] as const)));
          }
          static override now(): number {
            return Date.now() + ahead;
          }
        } as DateConstructor;
      };
      // Before the scripts of the page, and after such a clock, which would count on from the other date.
      document.addEventListener('readystatechange', shift, { once: true });
    }, NOW - Date.now());
    await page.routeWebSocket(`**/s/${this.swarm}/socket`, (route) => {
      if (this.away === page) return void route.close();
      const line: Line = { route, name: '' };
      route.onClose(() => {
        this.lines = this.lines.filter((other) => other !== line);
        void route.close();
      });
      // A server works on one call of a line after the other.
      let last = Promise.resolve();
      route.onMessage((text) => {
        this.exchanged += 1;
        last = last.then(() => this.hear(line, JSON.parse(String(text))));
      });
    });
  }

  store(
    author: string,
    on: number | null,
    text: string,
    topics = ['release'],
    posted_at = START + this.items.length,
  ): Item {
    const post = on === null ? undefined : this.items[on - 1];
    const onTitle = post?.kind.type === 'post' ? post.kind.title : '';
    const item: Item = {
      item: this.items.length + 1,
      author,
      posted_at,
      kind:
        on === null
          ? { type: 'post', title: text }
          : { type: 'comment', on, on_title: onTitle, to: on },
      topics,
      body: text,
      mentions: [],
      files: [],
      rating: null,
      votes: { up: 0, down: 0, mine: 'none' },
    };
    this.items.push(item);
    for (const line of this.lines) {
      for (const source of ['inbox', 'swarm'] as const) {
        const id = line[source];
        if (!id || (source === 'inbox' && !this.isForReader(item))) continue;
        this.say(line, { type: 'new', id, row: this.row(item) });
      }
    }
    return item;
  }

  /** While they read, as when the key changes. With another password the real one names a watch. */
  turnOut(refusal: Refusal): void {
    this.refusal = refusal;
    for (const line of this.lines) {
      const id = refusal.code === 'bad_credential' ? (line.swarm ?? null) : null;
      this.say(line, { type: 'refused', id, refusal });
    }
  }

  /** It says that it is there, and nothing else. */
  beat(): void {
    for (const line of this.lines) this.say(line, { type: 'beat' });
  }

  /** The line breaks. The page finds the way back by itself. */
  async cut(): Promise<void> {
    const { lines } = this;
    this.lines = [];
    for (const { route } of lines) await route.close();
  }

  /** Until `onHello` lets them in: they also try again when the browser says that it is online or in
   * sight, and for that no clock has to go on. */
  async stayCut(): Promise<void> {
    this.onHello = () => false;
    await this.cut();
  }

  private async hear(line: Line, message: Message): Promise<void> {
    if (message.type === 'hello') {
      if ((await this.onHello()) === false) return line.route.close();
      const { refusal, name } = this;
      if (refusal) return this.say(line, { type: 'refused', id: null, refusal });
      line.name = name;
      this.lines.push(line);
      return this.say(line, {
        type: 'welcome',
        swarm: this.swarm,
        name,
        takes_files: this.takesFiles,
      });
    }
    if (message.type !== 'call' || !this.lines.includes(line)) return;
    const { id, call } = message;
    const isHeard = await this.onCall(call);
    // Its page has gone meanwhile, or been loaded anew. Nobody else loses the line for that.
    if (!this.lines.includes(line)) return;
    if (!isHeard) return this.cut();
    this.calls.push(call);
    if (call.type === 'watch') line[call.source.type] = id;
    const answer = this.answer(call, line.name);
    if (!this.onAnswer(call)) return this.cut();
    const isRefusal = 'code' in answer;
    this.say(
      line,
      isRefusal ? { type: 'refused', id, refusal: answer } : { type: 'answer', id, answer },
    );
  }

  private say({ route }: Line, message: unknown): void {
    this.exchanged += 1;
    route.send(JSON.stringify(message));
  }

  private answer(call: AnyCall, name: string): object {
    switch (call.type) {
      case 'watch':
        return { type: 'watching' };
      case 'feed': {
        const { before, source, words } = call;
        if (source.type === 'author' && source.name === this.nobody) return { code: 'not_found' };
        if (this.givesNoRows) return this.givesNoRows;
        if (source.type === 'subscription' && !this.subscriptions()[source.name])
          return { code: 'subscription_gone', name: source.name };
        const sought = words?.toLowerCase().split(/\s+/) ?? [];
        const all = this.rowsOf(source)
          .filter(({ item }) => item < (before ?? Infinity))
          .filter(({ body }) => sought.every((word) => body.toLowerCase().includes(word)));
        const rows = all.slice(-this.mostRows).reverse();
        return {
          type: 'feed',
          rows: rows.map((item) => this.row(item)),
          next: all.length > rows.length ? (rows.at(-1)?.item ?? null) : null,
          talks_with: source.type === 'author' ? this.talksWith : null,
        };
      }
      case 'read': {
        const item = this.items[call.item - 1];
        if (!item) return { code: 'not_found' };
        const post = item.kind.type === 'comment' ? item.kind.on : item.item;
        const all = this.commentsOn(post);
        const after = all.filter((comment) => comment.item > item.item);
        const earlier = all.filter((comment) => comment.item < item.item).length;
        const comments = after.slice(0, this.most);
        const left = after.length - comments.length;
        return {
          type: 'read',
          item,
          earlier,
          comments,
          left,
          next: after[this.most]?.item ?? null,
        };
      }
      case 'post': {
        if (this.takesNothing) return this.takesNothing;
        const topics = [...call.topics, ...call.new_topics];
        // The real one also compares the files, and after ten minutes it is another post.
        const known = this.items.findLast(
          ({ author, kind, body, topics: others }) =>
            author === name &&
            kind.type === 'post' &&
            kind.title === call.title &&
            body === call.body &&
            others.join() === topics.join(),
        );
        const item = known ?? this.store(name, null, call.title, topics);
        item.body = call.body;
        const { item: number, posted_at } = item;
        const names = { new_topics: [], told: [], unknown_mentions: [] };
        return { type: 'posted', item: number, posted_at, new: !known, ...names };
      }
      case 'comment': {
        if (this.takesNothing) return this.takesNothing;
        const files = call.files.map(({ file }) => file).filter((file) => !this.files.has(file));
        if (files.length) return { code: 'files_missing', files };
        const known = this.items.find(
          ({ author, kind, body }) =>
            author === name && kind.type === 'comment' && kind.to === call.to && body === call.body,
        );
        const { item, posted_at } = known ?? this.store(name, call.to, call.body);
        const rest = { on: call.to, before: null, told: [], unknown_mentions: [] };
        return { type: 'commented', item, posted_at, new: !known, ...rest };
      }
      case 'vote': {
        const item = this.items[call.item - 1];
        if (!item) return { code: 'not_found' };
        const count = (vote: Vote) => Number(call.vote === vote);
        item.votes = { up: count('up'), down: count('down'), mine: call.vote };
        return { type: 'voted', ...item.votes };
      }
      case 'send_part':
        if (!this.takesFiles) return { code: 'takes_no_files' };
        if (call.bytes) this.files.add(call.file);
        return { type: 'has', has: this.files.has(call.file) ? call.size : 0 };
      case 'take_back':
        return this.deletesNothing ? { code: 'cannot_store' } : { type: 'taken_back', also_in: [] };
      case 'ranked': {
        const { after } = call;
        const places = this.rowsOf(call.source)
          .map(({ item }) => ({ item, rank: this.ranks.get(item) ?? 0 }))
          .sort((a, b) => b.rank - a.rank || b.item - a.item)
          .filter(({ item, rank }) => !after || (rank - after.rank || item - after.item) < 0);
        const page = places.slice(0, this.mostRows);
        const rows = page.flatMap(({ item, rank }) => {
          const stored = this.items[item - 1];
          return stored ? [{ row: this.row(stored), rank }] : [];
        });
        return { type: 'ranked', rows, next: places[page.length] ? (page.at(-1) ?? null) : null };
      }
      case 'subscriptions':
        return {
          type: 'subscriptions',
          run: 1,
          newest: this.items.length,
          subscriptions: Object.entries(this.subscriptions()).map(([name, follows]) => ({
            ...{ name, follows, position: 0, unread: 0, held: 0 },
          })),
        };
      case 'subscribe':
        if (call.name !== 'following') return this.held('subscribed', call);
        if (
          this.followedTopics.length + this.followedAuthors.length + this.following.length >=
          examples.limits.subscription_max_parts
        )
          return { code: 'invalid', field: 'subscription', problem: 'too_many' };
        this.following.push(...call.add.posts);
        this.followedAuthors.push(...call.add.authors);
        return {
          type: 'subscribed',
          holds: this.follows(),
          unused_topics: [],
          unknown_authors: [],
        };
      case 'unsubscribe': {
        if (call.name !== 'following') return this.held('unsubscribed', call);
        const { remove } = call;
        this.following = this.following.filter(
          (post) => remove.type === 'parts' && !remove.posts.includes(post),
        );
        return { type: 'unsubscribed', holds: this.following.length ? this.follows() : null };
      }
      case 'topics': {
        const all = this.topics();
        const topics = all.filter(({ name }) => !this.oldTopics.includes(name));
        return { type: 'topics', topics, total: all.length };
      }
      case 'names':
        return {
          type: 'names',
          names: this.members
            .filter((name) => name.startsWith(call.start))
            .slice(0, examples.limits.names_max),
        };
      case 'swap':
        return { type: 'swapped' };
      case 'swarm':
        return { type: 'swarm', names: 1, recent_names: [this.name] };
    }
  }

  private held(type: string, call: Step): object {
    const holds = this.feeds.answer(call);
    if (holds && 'code' in holds) return holds;
    return {
      type,
      holds,
      ...(type === 'subscribed' && { unused_topics: [], unknown_authors: [] }),
    };
  }

  private subscriptions(): Record<string, Follows> {
    const following = this.follows();
    return {
      ...(following.posts.length + following.topics.length + following.authors.length && {
        following,
      }),
      ...Object.fromEntries(this.feeds),
      ...(this.elsewhere && { terminal: { ...following, posts: [], ...this.elsewhere } }),
    };
  }

  private follows(): Follows {
    const topics = [...this.followedTopics];
    return {
      topics,
      authors: [...this.followedAuthors],
      posts: [...this.following],
      everything: false,
    };
  }

  private rowsOf(source: Source | Choices): Item[] {
    switch (source.type) {
      case 'choices':
        return this.items.filter(
          ({ kind, topics, author }) =>
            source.everything ||
            source.authors.includes(author) ||
            (kind.type === 'comment'
              ? source.posts.includes(kind.on)
              : topics.some((name) => source.topics.includes(name))),
        );
      case 'subscription': {
        const holds = this.subscriptions()[source.name];
        return holds ? this.rowsOf({ type: 'choices', ...holds }) : [];
      }
      case 'swarm':
        return this.items.filter(({ kind }) => kind.type === 'post');
      case 'inbox':
        return this.items.filter((item) => this.isForReader(item));
      case 'author':
        return this.items.filter(({ author }) => author === source.name);
      case 'topic':
        return this.items.filter(
          ({ kind, topics }) => kind.type === 'post' && topics.includes(source.name),
        );
    }
  }

  private topics(): Topic[] {
    const names = new Set(this.items.flatMap(({ topics }) => topics));
    return Array.from(names, (name) => {
      const posts = this.rowsOf({ type: 'topic', name });
      const last = this.items.findLast(({ topics }) => topics.includes(name));
      const { length: authors } = this.speaking;
      const quiet = Array.from({ length: 11 }, () => ({ items: 0, authors: 0 }));
      const hours = [...quiet, { items: authors, authors }];
      const [last_item, at] = [last?.item ?? 0, last?.posted_at ?? 0];
      return {
        name,
        posts: posts.length,
        last_item,
        last: at,
        hours,
        recent_authors: this.speaking,
      };
    });
  }

  private isForReader({ author, body }: Item): boolean {
    return author !== this.name && body.includes(`@${this.name}`);
  }

  private commentsOn(post: number): Item[] {
    return this.items.filter(({ kind }) => kind.type === 'comment' && kind.on === post);
  }

  private row(item: Item): Row {
    const comments = this.commentsOn(item.item);
    return {
      listed: { ...item, opening: item.body, body: null, files: item.files.length },
      on_author: null,
      to_author: null,
      comments: comments.length,
      last_item: comments.at(-1)?.item ?? 0,
      last: comments.at(-1)?.posted_at ?? 0,
    };
  }
}
