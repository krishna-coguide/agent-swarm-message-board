// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import {
  type RankedList,
  type RankedPart,
  type RankedPost,
  RankedMerger,
} from '../../src/board/ranked';
import type { Place } from '../../src/wire';
import { everyPromise, randomFrom } from './random';

// Several servers in small that give their posts best first, while votes move them. Nothing that is
// shown moves, no post stands there twice, and whatever has not moved is there at the end.
const HISTORIES = 1_000;
const STEPS = 30;
const PAGE = 5;
const SWARMS = ['office', 'platform', 'support'];

const isAfter = (a: Place, b: Place) => a.rank < b.rank || (a.rank === b.rank && a.item < b.item);
const keyOf = ({ swarm, item }: RankedPost) => `${swarm} ${item}`;
const isLike = (one: readonly RankedPost[], other: readonly RankedPost[]) =>
  String(one.map(keyOf)) === String(other.map(keyOf));

/** One server, its line, and what the page has of its order. */
class Swarm implements RankedPart {
  posts: Place[];
  loaded: Place[] | null = null;
  next: Place | null = null;
  /** In the list by time. */
  readonly waiting = new Set<number>();
  readonly isLetIn = (item: number) => !this.waiting.has(item);
  isUp = true;
  /** An answer takes too long. */
  isLate = false;
  /** The server lets nobody in any more. */
  isOut = false;
  /** Voted on since the list was made. */
  readonly moved = new Set<number>();
  private isAsking = false;

  constructor(
    readonly swarm: string,
    ranks: readonly number[],
  ) {
    this.posts = ranks.map((rank, at) => ({ rank, item: at + 1 }));
  }

  get isAwaited(): boolean {
    return this.isUp && !this.isLate;
  }

  begin(): void {
    Object.assign(this, { loaded: null, next: null, isAsking: true });
    this.moved.clear();
  }

  more(): void {
    if (this.isAsking) throw new Error('asked twice');
    this.isAsking = true;
  }

  /** A question that the line has lost is asked again on the next one. */
  answer(): void {
    if (!this.isAsking || !this.isAwaited) return;
    this.isAsking = false;
    const { next, loaded } = this;
    const left = this.posts
      .filter((post) => !next || isAfter(post, next))
      .sort((a, b) => (isAfter(a, b) ? 1 : -1));
    const page = left.slice(0, PAGE);
    this.loaded = [...(loaded ?? []), ...page];
    this.next = left.length > PAGE ? (page.at(-1) ?? null) : null;
  }

  vote(item: number, by: number): void {
    this.moved.add(item);
    this.posts = this.posts.map((post) =>
      post.item === item ? { item, rank: post.rank + by } : post,
    );
  }
}

class History {
  private readonly random: () => number;
  private readonly swarms: Swarm[];
  private list: RankedList = { shown: null, hasMore: false };
  private merger = this.make();
  /** Nothing has moved and none was missing since the list was made. */
  private isSmooth = true;

  constructor(seed: number) {
    this.random = randomFrom(seed);
    // Few ranks, so many are equal, also in two swarms.
    this.swarms = SWARMS.map((name) => {
      const most = [10, 40, 120][this.pick(3)] ?? 10;
      return new Swarm(
        name,
        Array.from({ length: this.pick(40) }, () => this.pick(most)),
      );
    });
  }

  async run(): Promise<void> {
    await this.begin();
    for (let step = 0; step < STEPS; step += 1) await this.step();
    for (const swarm of this.swarms) {
      Object.assign(swarm, { isUp: true, isLate: false });
      swarm.waiting.clear();
    }
    await this.settle();
    await this.goToEnd();
    const shown = new Set(this.shown.map(keyOf));
    for (const { swarm, posts, moved, isOut } of this.swarms) {
      const isMissing = ({ item }: Place) => !moved.has(item) && !shown.has(`${swarm} ${item}`);
      if (!isOut && posts.some(isMissing)) throw new Error('missing at the end');
    }
    await this.begin();
    await this.goToEnd();
    if (!isLike(this.shown, this.best())) throw new Error('not the whole order');
  }

  private make(): RankedMerger {
    return new RankedMerger(this.list, () => this.swarms.filter(({ isOut }) => !isOut), PAGE);
  }

  private async begin(): Promise<void> {
    for (const swarm of this.swarms) swarm.begin();
    this.list = { shown: null, hasMore: false };
    this.merger = this.make();
    this.merger.changed();
    await this.settle();
    this.isSmooth = this.isWhole && this.swarms.every(({ waiting }) => waiting.size === 0);
    if (this.isWhole && !this.list.shown) throw new Error('never made');
  }

  private async step(): Promise<void> {
    const before = this.shown;
    const swarm = this.swarms[this.pick(this.swarms.length)];
    if (!swarm) return;
    const chance = this.random();
    if (chance < 0.45) return this.more();
    if (chance < 0.7) {
      swarm.vote(1 + this.pick(swarm.posts.length), this.pick(41) - 20);
      this.isSmooth = false;
    } else if (chance < 0.72) {
      const item = 1 + this.pick(swarm.posts.length);
      const isShown = this.shown.some((post) => keyOf(post) === `${swarm.swarm} ${item}`);
      if (!isShown) swarm.waiting.add(item);
      this.isSmooth = false;
    } else if (chance < 0.74) swarm.waiting.clear();
    else if (chance < 0.78) swarm.isUp = false;
    else if (chance < 0.88) swarm.isUp = true;
    else if (chance < 0.95) swarm.isLate = !swarm.isLate;
    else if (chance < 0.97) swarm.isOut = true;
    else {
      swarm.isOut = false;
      return this.begin();
    }
    await this.settle();
    this.expectStill(before, before.length === 0);
  }

  private async more(): Promise<void> {
    const before = this.shown;
    this.merger.more();
    await this.settle();
    this.expectStill(before, true);
    if (this.shown.length > before.length + PAGE) throw new Error('too many at once');
    if (this.shown.length > before.length) return;
    const isOpen = ({ isOut, isAwaited, loaded, next }: Swarm) =>
      !isOut && isAwaited && (!loaded || next);
    if (this.list.hasMore || this.swarms.some(isOpen)) throw new Error('more brings nothing');
  }

  private async goToEnd(): Promise<void> {
    for (let rounds = 0; this.list.hasMore || !this.list.shown; rounds += 1) {
      if (rounds === 200) throw new Error('never at the end');
      await this.more();
    }
  }

  /** The servers answer one after the other, and the page looks after each. */
  private async settle(): Promise<void> {
    for (let before = ''; before !== this.state();) {
      before = this.state();
      for (const swarm of this.swarms) {
        await everyPromise();
        swarm.answer();
        this.merger.changed();
        this.expectSound();
      }
    }
  }

  private state(): string {
    const parts = this.swarms.map(({ loaded, next }) => [loaded?.length, next]);
    return JSON.stringify([parts, this.shown.length]);
  }

  private expectSound(): void {
    const { shown } = this;
    if (new Set(shown.map(keyOf)).size < shown.length) throw new Error('doubled');
    const isLeft = ({ swarm }: RankedPost) =>
      this.swarms.some((other) => other.swarm === swarm && !other.isOut);
    if (!shown.every(isLeft)) throw new Error('left behind');
    const waits = ({ swarm, item }: RankedPost) =>
      this.swarms.some((other) => other.swarm === swarm && other.waiting.has(item));
    if (shown.some(waits)) throw new Error('it still waits');
    this.isSmooth &&= this.isWhole;
    if (this.isSmooth && !isLike(shown, this.best().slice(0, shown.length)))
      throw new Error('out of order');
  }

  private expectStill(before: readonly RankedPost[], mayGrow: boolean): void {
    const kept = before.filter(({ swarm }) =>
      this.swarms.some((other) => other.swarm === swarm && !other.isOut),
    );
    if (!isLike(this.shown.slice(0, kept.length), kept)) throw new Error('moved');
    if (!mayGrow && this.shown.length > kept.length) throw new Error('came by itself');
  }

  private get isWhole(): boolean {
    return this.swarms.every(({ isOut, isAwaited }) => !isOut && isAwaited);
  }

  private get shown(): readonly RankedPost[] {
    return this.list.shown ?? [];
  }

  /** What the servers have, in one order. */
  private best(): RankedPost[] {
    return this.swarms
      .filter(({ isOut }) => !isOut)
      .flatMap(({ swarm, posts }) => posts.map((post) => ({ ...post, swarm })))
      .sort(
        (a, b) =>
          b.rank - a.rank || (a.swarm < b.swarm ? -1 : a.swarm > b.swarm ? 1 : b.item - a.item),
      );
  }

  private pick(count: number): number {
    return Math.floor(this.random() * count);
  }
}

test('through any history of several swarms the best stand first once, and nothing moves', async () => {
  for (let seed = 1; seed <= HISTORIES; seed += 1) {
    try {
      await new History(seed).run();
    } catch (error) {
      throw new Error(`history ${seed}`, { cause: error });
    }
  }
});

test('nobody is waited for alone while another one is missing too', () => {
  const [office, platform, support] = SWARMS.map((name) => new Swarm(name, [3, 2, 1]));
  if (!office || !platform || !support) throw new Error('three of them');
  const swarms = [office, platform, support];
  const merger = new RankedMerger({ shown: null, hasMore: false }, () => swarms, PAGE);
  office.begin();
  office.answer();
  expect(merger.awaited()).toEqual(['platform', 'support']);
});

test('before the list by time is there, nobody knows what waits, and it is not empty', () => {
  const list: RankedList = { shown: null, hasMore: false };
  const post = { rank: 1, item: 1 };
  let isLetIn: RankedPart['isLetIn'] = null;
  const part = { swarm: 'office', loaded: [post], next: null, isAwaited: true, more: () => {} };
  // Not even if nobody waits for it.
  new RankedMerger(list, () => [{ ...part, isAwaited: false, isLetIn }], PAGE).changed();
  expect(list.shown).toBeNull();
  const other = { ...part, swarm: 'support', isLetIn: () => true };
  const merger = new RankedMerger(list, () => [{ ...part, isLetIn }, other], PAGE);
  merger.changed();
  expect(list.shown).toBeNull();
  isLetIn = () => true;
  merger.changed();
  expect(list.shown?.map(({ swarm }) => swarm)).toEqual(['office', 'support']);
});
