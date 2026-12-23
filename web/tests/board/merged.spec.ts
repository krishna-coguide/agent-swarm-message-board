// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { ListKeeper, type Rows } from '../../src/board/list';
import { type Merged, Merger, type Part, type Placed } from '../../src/board/merged';
import { isIn, type Named } from '../../src/board/named';
import { everyPromise, randomFrom } from './random';

// Several servers of different pace in small, and one list over all of them. Whatever happens in
// between, nothing moves that somebody may be reading, and at the end the list has everything.
const HISTORIES = 1_000;
const STEPS = 40;
const PAGE = 5;
const US = 'us';
const SWARMS = ['office', 'platform', 'support'];

type Post = Named & { readonly swarm: string };

/** One server, its line, and what the page keeps of it. */
class Swarm {
  readonly stored: Post[] = [];
  readonly rows: Rows<Post> = { shown: null, waiting: [], next: null, many: false };
  readonly keeper: ListKeeper<Post>;
  isUp = true;
  /** An answer takes too long. */
  isLate = false;
  /** The server lets nobody in any more. */
  isOut = false;

  constructor(
    readonly swarm: string,
    /** Seconds between two posts, at most. */
    readonly pace: number,
    private readonly changed: () => void,
  ) {
    this.keeper = new ListKeeper(
      this.rows,
      async (before) => {
        await null;
        if (!this.isUp) return 'lost';
        const older = this.stored.filter(({ item }) => item < (before ?? Infinity)).reverse();
        const rows = older.slice(0, PAGE);
        return { rows, next: older.length > PAGE ? (rows.at(-1)?.item ?? null) : null };
      },
      ({ author }) => author === US,
    );
  }

  get loaded(): Post[] | null {
    const { shown, waiting } = this.rows;
    if (!Array.isArray(shown)) return null;
    return [...waiting, ...shown].sort((a, b) => b.item - a.item);
  }

  get hasMore(): boolean {
    return this.rows.next !== null;
  }

  get isAwaited(): boolean {
    return this.isUp && !this.isLate;
  }

  get isMany(): boolean {
    return this.rows.many;
  }

  more(): void {
    this.keeper.more();
  }

  startAnew(): void {
    this.keeper.letIn();
  }

  store(author: string, posted_at: number): void {
    const item = this.stored.length + 1;
    this.stored.push({
      ...{ swarm: this.swarm, item, author, posted_at },
      kind: { type: 'post', title: 'a' },
    });
    if (this.isUp) this.keeper.knock();
  }

  drop(): void {
    this.isUp = false;
    this.changed();
  }

  /** The last ones are lost, and their numbers are given out again. */
  cutPower(count: number): void {
    this.drop();
    this.stored.length = Math.max(0, this.stored.length - count);
  }

  /** What came from it goes out of the page, and in again it begins with nothing. */
  leave(): void {
    this.isOut = true;
    Object.assign(this.rows, { shown: null, waiting: [], next: null, many: false });
    this.drop();
  }

  /** Another name is let in, and has another board. */
  rename(): void {
    Object.assign(this.rows, { shown: null, waiting: [], next: null, many: false });
    this.connect();
  }

  connect(): void {
    this.isOut = false;
    this.isUp = true;
    this.keeper.connected();
    this.changed();
  }
}

class History {
  private readonly random: () => number;
  private clock = 100_000;
  private readonly swarms: Swarm[];
  private readonly list: Merged<Post> = { shown: null, waiting: [], hasMore: false };
  private readonly merger: Merger<Post>;
  /** None was missing since the list began at the top. */
  private isSmooth = false;
  /** When that was. */
  private madeAt = 0;
  /** What was on view since then. */
  private seen = new Set<Post>();

  constructor(seed: number) {
    this.random = randomFrom(seed);
    this.swarms = SWARMS.map((name) => {
      const pace = [1, 3, 8, 30][this.pick(4)] ?? 1;
      const swarm = new Swarm(name, pace, () => this.change());
      const times = Array.from({ length: this.pick(40) }, () => this.pick(2 * pace + 1));
      let time = this.clock - times.reduce((sum, step) => sum + step, 0);
      swarm.isUp = false;
      for (const step of times) swarm.store('heron', (time += step));
      return swarm;
    });
    this.merger = new Merger(
      this.list,
      () => this.swarms.filter(({ isOut }) => !isOut),
      ({ post }) => post.author === US,
      PAGE,
    );
  }

  async run(): Promise<void> {
    const late = this.swarms[this.pick(6)];
    const inTime = this.swarms.filter((swarm) => swarm !== late);
    this.change();
    for (const swarm of inTime) swarm.isUp = true;
    // One answers after the other.
    for (const swarm of inTime) {
      swarm.connect();
      await this.settle();
    }
    for (let step = 0; step < STEPS; step += 1) await this.step();
    for (const swarm of this.swarms) {
      swarm.isLate = false;
      swarm.connect();
    }
    await this.settle();
    this.merger.letIn();
    await this.settle();
    await this.goToEnd();
    // What has waited meanwhile comes in too.
    this.merger.letIn();
    await this.goToEnd();
    this.expectWhole();
    const all = this.swarms.flatMap(({ stored }) => stored);
    expect(this.shown.length).toBe(all.length);
  }

  private async goToEnd(): Promise<void> {
    for (let rounds = 0; this.list.hasMore; rounds += 1) {
      if (rounds === 100) throw new Error('never at the end');
      const { length } = this.shown;
      this.merger.more();
      await this.settle();
      if (this.shown.length > length + PAGE) throw new Error('too many at once');
    }
  }

  private async letIn(): Promise<void> {
    const isThere = this.swarms.every(
      ({ isAwaited, loaded, isMany }) => isAwaited && loaded && !isMany,
    );
    this.merger.letIn();
    // One that is late lets its own wait again.
    if (isThere && this.list.waiting.length > 0) throw new Error('not let in');
    await this.settle();
    this.expectWhole();
    this.madeAt = this.clock;
    this.seen = new Set(this.shown.map(({ post }) => post));
    this.isSmooth = this.swarms.every(({ isAwaited }) => isAwaited);
    if (this.isSmooth && this.list.waiting.length > 0) throw new Error('not let in');
  }

  private async step(): Promise<void> {
    let before = this.shown;
    for (const { post } of before) this.seen.add(post);
    const swarm = this.swarms[this.pick(this.swarms.length)];
    const chance = this.random();
    if (chance < 0.4) {
      const { hasMore } = this.list;
      const waited = this.list.waiting.length;
      this.merger.more();
      await this.settle();
      const isOld = ({ post }: Placed<Post>) => post.posted_at < this.madeAt;
      if (this.isSmooth && this.list.waiting.some(isOld)) throw new Error('old ones as new');
      const last = before.at(-1);
      const isOlder = ({ posted_at }: Post) => !last || posted_at < last.post.posted_at;
      const isLeft = this.swarms.some((other) => other.isAwaited && other.stored.some(isOlder));
      if (isLeft && this.shown.length <= before.length) throw new Error('more brings nothing');
      const hasCome = this.shown.length > before.length;
      // A swarm that is back can bring older ones that belong between those shown.
      if (hasMore ? !hasCome && this.list.waiting.length === waited : hasCome)
        throw new Error('hasMore was wrong');
    } else if (chance < 0.6) {
      this.clock += this.pick(4);
      const isHers = this.random() < 0.1;
      swarm?.store(isHers ? US : 'heron', this.clock);
      if (isHers) swarm?.store(US, this.clock);
    } else if (chance < 0.62) {
      // More than a list goes down for.
      for (let count = 0; count < 25; count += 1) swarm?.store('heron', (this.clock += 1));
    } else if (chance < 0.68) swarm?.drop();
    else if (chance < 0.7) {
      swarm?.cutPower(this.pick(4));
      // Nobody could tell two posts apart that have the same number and the same second.
      this.clock += 1;
    } else if (chance < 0.72) swarm?.leave();
    else if (chance < 0.74 && swarm) {
      this.merger.forget(swarm.swarm);
      const isOther = (post: Post) => post.swarm !== swarm.swarm;
      this.seen = new Set([...this.seen].filter(isOther));
      before = before.filter(({ post }) => isOther(post));
      swarm.rename();
      this.isSmooth = false;
    } else if (chance < 0.82) swarm?.connect();
    else if (chance < 0.86 && swarm) swarm.isLate = !swarm.isLate;
    else return this.letIn();
    this.isSmooth &&= this.swarms.every(({ isAwaited }) => isAwaited);
    await this.settle();
    this.expectWhole();
    this.expectStill(before, chance < 0.4);
    this.expectStored();
    this.expectBrought();
    if (this.list.waiting.some(({ post }) => this.seen.has(post))) throw new Error('seen, and new');
    const isShown = (post: Post) => this.shown.some((placed) => placed.post === post);
    const inside = this.swarms.filter(({ isOut }) => !isOut);
    const isGone = (post: Post) => this.seen.has(post) && !isShown(post);
    if (inside.some(({ loaded }) => loaded?.some(isGone))) throw new Error('seen, and gone');
  }

  /** The page does it once for each change, so each time everything has to be right. */
  private change(): void {
    const isEmpty = this.shown.length === 0;
    this.merger.changed();
    this.expectWhole();
    const inside = this.swarms.filter(({ isOut }) => !isOut);
    const missing = inside.filter(({ loaded }) => !loaded);
    if (inside.length > 0 && missing.length === inside.length && this.list.shown)
      throw new Error('empty before anybody has answered');
    if (this.shown.some(({ swarm }) => missing.some((other) => other.swarm === swarm)))
      throw new Error('of a board that is gone');
    if (isEmpty && this.shown.length > 0 && missing.some(({ isAwaited }) => isAwaited))
      throw new Error('did not wait for the first answer');
  }

  private async settle(): Promise<void> {
    // As the page does it: whenever anything has changed.
    for (let before = ''; before !== this.state();) {
      before = this.state();
      await everyPromise();
      this.change();
    }
  }

  private state(): string {
    const parts = this.swarms.map(({ loaded, isUp }) => [loaded?.length, isUp]);
    return JSON.stringify([parts, this.shown.length, this.list.waiting.length]);
  }

  private get shown(): readonly Placed<Post>[] {
    return this.list.shown ?? [];
  }

  private pick(count: number): number {
    return Math.floor(this.random() * count);
  }

  private expectWhole(): void {
    const { shown } = this;
    const times = shown.map(({ post }) => post.posted_at);
    if (times.some((time, index) => time > (times[index - 1] ?? Infinity))) {
      throw new Error(`out of order: ${times}`);
    }
    const posts = [...shown, ...this.list.waiting].map(({ post }) => post);
    if (new Set(posts).size < posts.length) throw new Error('doubled');
    const last = shown.at(-1)?.post.posted_at ?? Infinity;
    const isHers = ({ author, posted_at }: Post) => author === US && posted_at > last;
    const loaded = this.swarms.flatMap(({ isOut, loaded }) => (isOut ? [] : (loaded ?? [])));
    const isShown = (post: Post) => shown.some((placed) => placed.post === post);
    if (!loaded.filter(isHers).every(isShown)) throw new Error('her own does not stand there');
  }

  private expectBrought(): void {
    const waiting = new Set(this.list.waiting.map(({ post }) => post));
    const brought = new Set(this.merger.brought().map(({ post }) => post));
    const inside = this.swarms.filter(({ isOut }) => !isOut);
    const loaded = inside.flatMap(({ loaded }) => loaded ?? []);
    const due = this.list.shown ? loaded.filter((post) => !waiting.has(post)) : [];
    if (brought.size !== due.length || !due.every((post) => brought.has(post)))
      throw new Error('brought is not all that waits no more');
  }

  private expectStored(): void {
    const isLost = ({ post }: Placed<Post>) => {
      const swarm = this.swarms.find((other) => other.swarm === post.swarm);
      // Below what is loaded nobody knows yet.
      const end = swarm?.hasMore ? (swarm.loaded?.at(-1)?.posted_at ?? 0) : 0;
      const isKnown = swarm?.isUp && !swarm.isMany && post.posted_at > end;
      return isKnown && !isIn(swarm.stored, post);
    };
    if (this.shown.some(isLost)) throw new Error('the server no longer has it');
  }

  private expectStill(before: readonly Placed<Post>[], mayGoOn: boolean): void {
    const known = new Set(before.map(({ post }) => post));
    const kept = this.shown.filter(({ post }) => known.has(post));
    const isThere = (post: Post) => {
      const swarm = this.swarms.find((other) => other.swarm === post.swarm);
      return swarm?.isOut === false && swarm.stored.includes(post);
    };
    const gone = before.filter(
      ({ post }) => isThere(post) && !this.shown.some((p) => p.post === post),
    );
    if (gone.length > 0) throw new Error('taken away');
    const isLeft = this.shown.every(({ swarm }) =>
      this.swarms.some((o) => o.swarm === swarm && !o.isOut),
    );
    if (!isLeft) throw new Error('left behind');
    const last = this.shown.findLastIndex(({ post }) => known.has(post));
    const come = this.shown.filter(
      ({ post }) => !known.has(post) && !this.seen.has(post) && post.author !== US,
    );
    const isBelow = (placed: Placed<Post>) => mayGoOn && this.shown.indexOf(placed) > last;
    if (kept.length > 0 && !come.every(isBelow)) throw new Error('came by itself');
  }
}

test('through any history of several swarms nothing moves, and nothing is missing', async () => {
  for (let seed = 1; seed <= HISTORIES; seed += 1) {
    try {
      await new History(seed).run();
    } catch (error) {
      throw new Error(`history ${seed}`, { cause: error });
    }
  }
});

/** All that it has, each a second after one of another swarm. */
function partOf(swarm: string, at: number): Part<Named> {
  const loaded = Array.from({ length: PAGE }, (_, back) => ({
    item: PAGE - back,
    author: 'heron',
    posted_at: 1_000 - SWARMS.length * back - at,
    kind: { type: 'post', title: 'a' } as const,
  }));
  const isThere = { hasMore: false, isMany: false, isAwaited: true };
  return { swarm, loaded, ...isThere, more: () => {}, startAnew: () => {} };
}

test('of all that three swarms have brought one page stands there, and one more comes each time', () => {
  const all = SWARMS.map(partOf);
  let parts = all.map((part) =>
    part.swarm === 'support' ? { ...part, loaded: null, isAwaited: false } : part,
  );
  const list: Merged<Named> = { shown: null, waiting: [], hasMore: false };
  const merger = new Merger(
    list,
    () => parts,
    () => false,
    PAGE,
  );
  merger.changed();
  expect(list.shown).toHaveLength(PAGE);
  expect(list.hasMore).toBe(true);
  const first = list.shown;
  // The late one answers in between.
  parts = all;
  merger.changed();
  expect(list.shown).toEqual(first);
  merger.more();
  expect(list.shown).toHaveLength(2 * PAGE);
  expect(list.shown?.slice(0, PAGE)).toEqual(first);
  // Let in, and still as far down as before.
  merger.letIn();
  expect(list.shown).toHaveLength(2 * PAGE);
  expect(list.waiting).toEqual([]);
  while (list.hasMore) merger.more();
  const seconds = Array.from({ length: SWARMS.length * PAGE }, (_, back) => 1_000 - back);
  expect(list.shown?.map(({ post }) => post.posted_at)).toEqual(seconds);
});
