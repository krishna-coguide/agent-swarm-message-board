// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { test } from '@playwright/test';
import { Calls } from '../../src/board/calls';
import type { AnyCall } from '../../src/board/checks';
import { ListKeeper, type Rows } from '../../src/board/list';
import type { Named } from '../../src/board/named';
import { type Discussion, isHole, type Room, shownIn, ThreadKeeper } from '../../src/board/thread';
import type { Item, Row } from '../../src/wire';

// A server, a line and a page in small. Whatever happens in between, at the end the page has what
// the server has, and on the way nothing moves that somebody may be reading.
const HISTORIES = 20_000;
const STEPS = 60;
const PAGE = 3;
const US = 'us';

type Line = { up: (() => void)[]; down: (() => void)[]; watches: boolean };

const isPost = (item: Item) => item.kind.type === 'post';
const isOn = (item: Item, post: number) => item.kind.type === 'comment' && item.kind.on === post;
const nameOf = ({ item, author, posted_at }: Named) => `${item} by ${author} at ${posted_at}`;
const namesOf = (items: readonly Named[]) => items.map(nameOf);

class History {
  private readonly random: () => number;
  private readonly address: number;
  /** The item with the number n stands at n - 1. */
  private items: Item[] = [];
  /** Also those a power cut took. The one stored at the time t stands at t - 1. */
  private readonly ever: Item[] = [];
  /** Stored, and not yet told to who watches. */
  private untold: Item[] = [];
  private line: Line | null = null;

  private readonly calls = new Calls();
  private readonly rows: Rows<Item> = { shown: null, waiting: [], next: null, many: false };
  private readonly thread: Discussion<Item> = { post: null, parts: [], waiting: [] };
  private readonly listKeeper: ListKeeper<Item>;
  private readonly threadKeeper: ThreadKeeper<Item>;
  /** What the reader has pressed and what may therefore still change what is shown. */
  private pressed = { letIn: false, more: false, first: false, last: false, leave: false };

  constructor(seed: number) {
    this.random = randomFrom(seed);
    this.store('post');
    for (let count = this.pick(30); count > 0; count -= 1) this.store();
    this.untold = [];
    const isOurs = ({ author }: Item) => author === US;
    this.address = this.random() < 0.6 ? 1 : 1 + this.pick(this.items.length);
    const way = this.items[this.address - 1]?.kind;
    const answers = way?.type === 'comment' && this.random() < 0.5 ? way.to : null;
    this.listKeeper = new ListKeeper(this.rows, (before) => this.askFeed(before), isOurs);
    this.threadKeeper = new ThreadKeeper(
      this.address,
      answers,
      this.thread,
      (item, room) => this.askRead(item, room),
      isOurs,
    );
  }

  async run(): Promise<void> {
    this.connect();
    for (let step = 0; step < STEPS; step += 1) await this.checked(() => this.step());
    await this.settle();
    // Until nothing changes any more, for a list that starts anew has more to go on to.
    let before = '';
    for (let rounds = 0; before !== this.seen() || this.thread.parts.some(isHole); rounds += 1) {
      if (rounds === 100) throw new Error('a gap that no press closes');
      before = this.seen();
      for (const button of ['letIn', 'more', 'leave', 'first', 'last'] as const) {
        await this.checked(() => this.press(button));
        await this.settle();
      }
    }
    this.expectAll();
  }

  private step(): void {
    const { line } = this;
    const chance = this.random();
    if (chance < 0.18) this.store();
    else if (chance < 0.2) this.storeMany();
    else if (chance < 0.35) this.tell();
    else if (chance < 0.53) line?.up.shift()?.();
    else if (chance < 0.74) line?.down.shift()?.();
    else if (chance < 0.78) this.drop();
    else if (chance < 0.8) this.cutPower();
    else if (chance < 0.84) this.miss();
    else if (chance < 0.89) this.connect();
    else if (chance < 0.92) this.press('more');
    else if (chance < 0.94) this.press('first');
    else if (chance < 0.96) this.press('last');
    else if (chance < 0.97) this.press('leave');
    else this.press('letIn');
  }

  // The server.

  private store(what: 'post' | 'comment' = this.random() < 0.4 ? 'post' : 'comment'): void {
    const posts = this.items.filter(isPost);
    // Most of them on the first post, whose comments the page shows.
    const post = this.random() < 0.7 ? posts[0] : posts[this.pick(posts.length)];
    const on = post?.item ?? 0;
    const others = this.commentsOf(on);
    const to = this.random() < 0.6 ? others.at(-1 - this.pick(3))?.item : undefined;
    const item: Item = {
      item: this.items.length + 1,
      author: this.random() < 0.1 ? US : 'heron',
      posted_at: this.ever.length + 1,
      kind:
        what === 'comment'
          ? { type: 'comment', on, on_title: 'a', to: to ?? on }
          : { type: 'post', title: 'a' },
      topics: ['a'],
      body: '',
      mentions: [],
      files: [],
      rating: null,
      votes: { up: 0, down: 0, mine: 'none' },
    };
    this.items.push(item);
    this.ever.push(item);
    this.untold.push(item);
  }

  /** More than a list goes down for, or a press brings. */
  private storeMany(): void {
    const isPosts = this.random() < 0.5;
    for (let count = 0; count < 25; count += 1) this.store(isPosts ? 'post' : 'comment');
  }

  private tell(): void {
    const item = this.untold.shift();
    if (!item || !this.line?.watches) return;
    this.line.down.push(() => {
      this.listKeeper.knock();
      if (item.kind.type === 'post') return;
      // As if the page had just heard that its own comment is stored.
      const isHere = this.thread.post === this.items[item.kind.on - 1];
      if (item.author === US && isHere) this.threadKeeper.wrote(item, () => undefined);
      else this.threadKeeper.knock(item.kind.on);
    });
  }

  private miss(): void {
    if (!this.line?.watches || this.untold.length === 0) return;
    this.untold = [];
    this.line.down.push(() => {
      this.listKeeper.connected();
      this.threadKeeper.connected();
    });
  }

  private drop(): void {
    this.line = null;
    this.calls.disconnected();
  }

  /** The last items are lost, and their numbers are given out again. */
  private cutPower(): void {
    this.drop();
    this.untold = [];
    this.items.length = Math.max(1, this.items.length - 1 - this.pick(4));
  }

  private connect(): void {
    if (this.line) return;
    const line: Line = { up: [], down: [], watches: false };
    this.line = line;
    this.calls.connected((id, call) => {
      line.up.push(() => {
        const reply = this.answer(call, line);
        // Between the look at its items and the answer it may store more, and tell of it.
        line.up.unshift(() => line.down.push(() => this.calls.answered(id, reply)));
      });
    });
    void this.calls.ask({ type: 'watch', source: { type: 'swarm' } });
    this.listKeeper.connected();
    this.threadKeeper.connected();
  }

  private pick(count: number): number {
    return Math.floor(this.random() * count);
  }

  private answer(call: AnyCall, line: Line): Parameters<Calls['answered']>[1] {
    switch (call.type) {
      case 'watch':
        line.watches = true;
        return { type: 'watching' };
      case 'feed': {
        const before = call.before ?? Infinity;
        const older = this.items.filter((item) => isPost(item) && item.item < before).reverse();
        const rows = older.slice(0, PAGE);
        const next = older.length > PAGE ? (rows.at(-1)?.item ?? null) : null;
        return { type: 'feed', rows: rows.map(rowOf), next, talks_with: null };
      }
      case 'read': {
        const item = this.items[call.item - 1];
        if (!item) return { type: 'refused', refusal: { code: 'not_found' } };
        const all = this.commentsOf(item.kind.type === 'comment' ? item.kind.on : item.item);
        const after = all.filter((comment) => comment.item > item.item);
        const comments = after.slice(0, call.room ? 0 : this.pick(PAGE + 1));
        return {
          type: 'read',
          item,
          earlier: all.filter((comment) => comment.item < item.item).length,
          comments,
          left: after.length - comments.length,
          next: after[comments.length]?.item ?? null,
        };
      }
      default:
        throw new Error(call.type);
    }
  }

  private commentsOf(post: number): Item[] {
    return this.items.filter((item) => isOn(item, post));
  }

  // The page.

  private async askFeed(before: number | null) {
    const call = { type: 'feed', source: { type: 'swarm' }, words: null, before } as const;
    const answer = await this.calls.ask(call);
    if (answer === 'lost') return 'lost';
    if (answer.type === 'refused') throw new Error(answer.refusal.code);
    return {
      rows: answer.rows.flatMap(({ listed }) => this.ever[listed.posted_at - 1] ?? []),
      next: answer.next,
    };
  }

  private async askRead(item: number, room: Room) {
    const answer = await this.calls.ask({
      type: 'read',
      item,
      room: room === 'least' ? 1_700 : null,
    });
    if (answer === 'lost') return 'lost';
    return answer.type === 'refused' ? 'gone' : answer;
  }

  private press(button: keyof History['pressed']): void {
    this.pressed[button] = true;
    if (button === 'more') this.listKeeper.more();
    if (button === 'first' || button === 'last') {
      const holes = this.thread.parts.filter(isHole);
      const hole = holes[this.pick(holes.length)];
      if (hole && this.random() < 0.3) this.threadKeeper.showAnswers(hole.id);
      else if (hole) this.threadKeeper.readOn(hole.id, button);
    }
    if (button === 'leave') this.threadKeeper.leave();
    if (button !== 'letIn') return;
    this.listKeeper.letIn();
    this.threadKeeper.letIn();
  }

  /** Everything on its way arrives. */
  private async settle(): Promise<void> {
    this.connect();
    for (;;) {
      const next = this.line?.up.shift() ?? this.line?.down.shift();
      if (next) await this.checked(next);
      else if (this.untold.length > 0) await this.checked(() => this.tell());
      else return;
    }
  }

  // What must hold.

  private async checked(act: () => void): Promise<void> {
    const rows = this.shownRows();
    const comments = this.shownComments();
    const wasEndInSight = !isHole(this.thread.parts.at(-1));
    const waited = this.thread.waiting.length;
    act();
    await everyPromise();
    const { letIn, more, first, last, leave } = this.pressed;
    const { parts, waiting } = this.thread;
    this.expectOrder([...this.shownRows()].reverse(), this.rows.waiting);
    const loaded = parts.flatMap((part) => (isHole(part) ? part.loaded : part));
    // What the reader has written stands where it was written.
    const isAtPlace = ({ author }: Item) => leave || author !== US;
    this.expectOrder(loaded.filter(isAtPlace), waiting);
    if (new Set(loaded).size < loaded.length) throw new Error(`doubled: ${namesOf(loaded)}`);
    const isBefore = ({ item }: Item) => loaded.some((shown) => shown.item > item);
    if (waiting.some(isBefore)) throw new Error('it would push down what is shown');
    this.expectStill(rows, this.shownRows(), letIn, more, letIn);
    this.expectStill(comments, this.shownComments(), letIn || first || last, false, leave);
    this.pressed.leave = false;
    if (!wasEndInSight && waiting.length > waited) {
      throw new Error('called new, though it only comes after what was not read');
    }
    if (parts.some((part) => isHole(part) && part.loaded.length + part.left === 0)) {
      throw new Error('a gap with nothing in it');
    }
    if (this.rows.shown !== null && !this.rows.many) this.pressed.letIn = false;
    if (!parts.some((part) => isHole(part) && part.reading)) {
      Object.assign(this.pressed, { first: false, last: false });
    }
  }

  private shownComments(): readonly Item[] {
    return shownIn(this.thread.parts);
  }

  private shownRows(): readonly Item[] {
    return Array.isArray(this.rows.shown) ? this.rows.shown : [];
  }

  private seen(): string {
    return JSON.stringify([namesOf(this.shownRows()), namesOf(this.shownComments())]);
  }

  private expectOrder(shown: readonly Item[], waiting: readonly Item[]): void {
    const numbers = shown.map(({ item }) => item);
    if (numbers.some((item, index) => index > 0 && item <= (numbers[index - 1] ?? 0))) {
      throw new Error(`doubled or out of order: ${numbers}`);
    }
    const twice = waiting.filter(({ item }) => numbers.includes(item));
    if (twice.length > 0) throw new Error(`shown and waiting: ${namesOf(twice)}`);
  }

  private expectStill(
    before: readonly Item[],
    after: readonly Item[],
    mayComeIn: boolean,
    mayGoOn: boolean,
    mayStartAnew: boolean,
  ): void {
    const isThere = (item: Item) => this.items[item.item - 1] === item;
    const kept = before.filter((item) => after.includes(item));
    const gone = before.filter((item) => !after.includes(item) && isThere(item));
    if (gone.length > 0 && !mayStartAnew) throw new Error(`taken away: ${namesOf(gone)}`);
    if (kept.length === 0 || mayComeIn) return;
    const come = after.filter((item) => !before.includes(item));
    // What was there before hers comes with it, in a discussion.
    const own = come.findLast(({ author }) => author === US)?.item ?? 0;
    const numbers = kept.map(({ item }) => item);
    const oldest = Math.min(...numbers);
    const moved = come.filter(({ item, author, kind }) => {
      const isWithHers = author === US || (kind.type === 'comment' && item < own);
      return !isWithHers && !(mayGoOn && item < oldest);
    });
    if (moved.length > 0) throw new Error(`came by itself: ${namesOf(moved)}`);
  }

  private expectAll(): void {
    this.expectSame(this.shownRows(), this.items.filter(isPost).reverse());
    const { post } = this.thread;
    if (post && post !== 'gone') this.expectSame(this.shownComments(), this.commentsOf(post.item));
    else if (this.items[this.address - 1]) throw new Error('the page misses the post');
  }

  private expectSame(shown: readonly Item[], stored: readonly Item[]): void {
    if (shown.length === stored.length && shown.every((item, index) => item === stored[index])) {
      return;
    }
    throw new Error(`the page has ${namesOf(shown)}\nthe server has ${namesOf(stored)}`);
  }
}

/** What follows from an answer has happened. A timer would do, and take a minute in all. */
async function everyPromise(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) await null;
}

const rowOf = (item: Item): Row => ({
  listed: { ...item, opening: '', body: null, files: 0 },
  on_author: null,
  to_author: null,
  comments: 0,
  last_item: 0,
  last: 0,
});

/** The same numbers for the same seed (mulberry32). */
function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

test('through any history the page ends up with what the server has', async () => {
  for (let seed = 1; seed <= HISTORIES; seed += 1) {
    try {
      await new History(seed).run();
    } catch (error) {
      throw new Error(`history ${seed}`, { cause: error });
    }
  }
});
