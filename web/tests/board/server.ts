// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Page, WebSocketRoute } from '@playwright/test';
import type { AnyCall } from '../../src/board/checks';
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
const PAGE = 50;

type Message = { type: string; id: number; call: AnyCall };
/** The numbers of its `watch` calls. */
type Line = { route: WebSocketRoute; swarm?: number; inbox?: number };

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

/** A server in small behind the socket of the page: what it stores, it keeps. */
export class Server {
  readonly items: Item[] = [];
  readonly calls: AnyCall[] = [];
  name = 'dana';
  /** In every topic within the last hour. */
  speaking: string[] = [];
  /** Comments in one answer. */
  most = Infinity;
  /** The posts in the subscription `following`. */
  following: number[] = [];
  /** Of every author. */
  talksWith: TalksWith | null = null;
  /** Instead of `welcome`. */
  refusal: Refusal | null = null;
  /** Instead of storing anything. */
  takesNothing: Refusal | null = null;
  /** The hashes of what has gone up. The kinds are no matter here. */
  readonly files = new Set<string>();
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

  constructor(private readonly swarm = 'atlas') {}

  /** Pages that are let in now. */
  get visitors(): number {
    return this.lines.length;
  }

  async open(page: Page): Promise<void> {
    // Only the date is another one. Playwright's clock would take the real frames and timers away too.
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
      const line: Line = { route };
      route.onClose(() => {
        this.lines = this.lines.filter((other) => other !== line);
        void route.close();
      });
      // A server works on one call of a line after the other.
      let last = Promise.resolve();
      route.onMessage((text) => {
        last = last.then(() => this.hear(line, JSON.parse(String(text))));
      });
    });
  }

  store(author: string, on: number | null, text: string, topics = ['release']): Item {
    const post = on === null ? undefined : this.items[on - 1];
    const onTitle = post?.kind.type === 'post' ? post.kind.title : '';
    const item: Item = {
      item: this.items.length + 1,
      author,
      posted_at: START + this.items.length,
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

  /** The line breaks. The page finds the way back by itself. */
  async cut(): Promise<void> {
    const { lines } = this;
    this.lines = [];
    for (const { route } of lines) await route.close();
  }

  private async hear(line: Line, message: Message): Promise<void> {
    if (message.type === 'hello') {
      if ((await this.onHello()) === false) return line.route.close();
      const { refusal, name } = this;
      if (refusal) return this.say(line, { type: 'refused', id: null, refusal });
      this.lines.push(line);
      return this.say(line, { type: 'welcome', swarm: this.swarm, name, takes_files: true });
    }
    if (message.type !== 'call' || !this.lines.includes(line)) return;
    const { id, call } = message;
    if (!(await this.onCall(call)) || !this.lines.includes(line)) return this.cut();
    this.calls.push(call);
    if (call.type === 'watch') line[call.source.type] = id;
    const answer = this.answer(call);
    if (!this.onAnswer(call)) return this.cut();
    const isRefusal = 'code' in answer;
    this.say(
      line,
      isRefusal ? { type: 'refused', id, refusal: answer } : { type: 'answer', id, answer },
    );
  }

  private say({ route }: Line, message: unknown): void {
    route.send(JSON.stringify(message));
  }

  private answer(call: AnyCall): object {
    switch (call.type) {
      case 'watch':
        return { type: 'watching' };
      case 'feed': {
        const { before } = call;
        const all = this.rowsOf(call.source).filter(({ item }) => item < (before ?? Infinity));
        const rows = all.slice(-PAGE).reverse();
        return {
          type: 'feed',
          rows: rows.map((item) => this.row(item)),
          next: all.length > rows.length ? (rows.at(-1)?.item ?? null) : null,
          talks_with: call.source.type === 'author' ? this.talksWith : null,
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
        const item = this.store(this.name, null, call.title, topics);
        item.body = call.body;
        const { item: number, posted_at } = item;
        const names = { new_topics: [], told: [], unknown_mentions: [] };
        return { type: 'posted', item: number, posted_at, new: true, ...names };
      }
      case 'comment': {
        if (this.takesNothing) return this.takesNothing;
        const files = call.files.map(({ file }) => file).filter((file) => !this.files.has(file));
        if (files.length) return { code: 'files_missing', files };
        const known = this.items.find(
          ({ author, kind, body }) =>
            author === this.name &&
            kind.type === 'comment' &&
            kind.to === call.to &&
            body === call.body,
        );
        const { item, posted_at } = known ?? this.store(this.name, call.to, call.body);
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
        if (call.bytes) this.files.add(call.file);
        return { type: 'has', has: this.files.has(call.file) ? call.size : 0 };
      case 'take_back':
        return this.deletesNothing ? { code: 'cannot_store' } : { type: 'taken_back', also_in: [] };
      case 'ranked': {
        const rows = this.rowsOf(call.source).map((item) => ({ row: this.row(item), rank: 0 }));
        return { type: 'ranked', rows, next: null };
      }
      case 'subscriptions':
        return {
          type: 'subscriptions',
          run: 1,
          newest: this.items.length,
          subscriptions: this.following.length
            ? [{ name: 'following', follows: this.follows(), position: 0, unread: 0, held: 0 }]
            : [],
        };
      case 'subscribe':
        this.following.push(...call.add.posts);
        return {
          type: 'subscribed',
          holds: this.follows(),
          unused_topics: [],
          unknown_authors: [],
        };
      case 'unsubscribe': {
        const { remove } = call;
        this.following = this.following.filter(
          (post) => remove.type === 'parts' && !remove.posts.includes(post),
        );
        return { type: 'unsubscribed', holds: this.following.length ? this.follows() : null };
      }
      case 'topics': {
        const topics = this.topics();
        return { type: 'topics', topics, total: topics.length };
      }
      case 'swarm':
        return { type: 'swarm', names: 1, recent_names: [this.name] };
    }
    throw new Error(call.type);
  }

  private follows(): Follows {
    return { topics: [], authors: [], posts: [...this.following], everything: false };
  }

  private rowsOf(source: Source | Choices): Item[] {
    switch (source.type) {
      case 'choices':
        return this.items.filter(
          ({ kind }) => kind.type === 'comment' && source.posts.includes(kind.on),
        );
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
