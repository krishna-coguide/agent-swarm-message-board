// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { mock } from 'node:test';
import { expect, test } from '@playwright/test';
import { type OverLimit, Queue, type Text, type Waits } from '../../src/board/queue';

const MINUTE = 60_000;
/** 13:50:30. */
const START = Date.UTC(2026, 11, 22, 13, 50, 30);
const QUARTER_PAST = Date.UTC(2026, 11, 22, 14, 15);
const BUSY: OverLimit = { code: 'over_limit', limit: 'swarm_items', seconds: 24 * 60 };
/** With what is added by chance, and the last look. */
const TILL_IT_GOES = QUARTER_PAST - START + 25_000;

/** A board in small: what goes out, and whether the server takes it. */
class Board {
  hasLine = true;
  takesNothing: OverLimit | null = null;
  waits: Waits<Text> | null = null;
  readonly out: string[] = [];
  readonly queue = new Queue<Text>(
    () => this.hasLine,
    (waits) => (this.waits = waits),
  );

  constructor() {
    // Here and not before the test, or the test's own time limit would hear this clock.
    mock.timers.enable({ apis: ['Date', 'setInterval'], now: START });
  }

  text(name: string, written = Date.now()): Text {
    const text = {
      written,
      send: () => {
        if (this.takesNothing) this.queue.refused(text, this.takesNothing);
        else this.out.push(name);
        return Promise.resolve();
      },
    };
    return text;
  }

  /** Each one that goes out waits for the one before. */
  async pass(ms: number): Promise<void> {
    mock.timers.tick(ms);
    await new Promise(setImmediate);
  }
}

test.afterEach(() => mock.timers.reset());

test('what waits goes out once, in the order it was written', async () => {
  const board = new Board();
  const [first, second, third] = ['a', 'b', 'c'].map((name, at) => board.text(name, START + at));
  if (!first || !second || !third) throw new Error('three were made');
  // The first was asked for before the second, and its answer came later.
  board.queue.refused(second, BUSY);
  board.queue.join(third);
  board.queue.refused(first, BUSY);
  expect(board.waits).toMatchObject({ until: QUARTER_PAST, isAgain: false });
  await board.pass(QUARTER_PAST - START - 1);
  expect(board.out).toEqual([]);
  await board.pass(25_001);
  expect(board.out).toEqual(['a', 'b', 'c']);
  expect(board.waits).toBeNull();
  await board.pass(60 * MINUTE);
  expect(board.out).toHaveLength(3);
});

test('refused again: one new time for all, asked for once', async () => {
  const board = new Board();
  const first = board.text('a');
  board.queue.refused(first, BUSY);
  board.queue.join(board.text('b', START + 1));
  board.takesNothing = { ...BUSY, seconds: 5 * 60 };
  await board.pass(TILL_IT_GOES);
  const until = QUARTER_PAST + 6 * MINUTE;
  expect(board.waits).toMatchObject({ until, isAgain: true });
  expect(board.waits?.texts[0]).toBe(first);
  expect(board.waits?.texts).toHaveLength(2);
  board.takesNothing = null;
  await board.pass(6 * MINUTE + 25_000);
  expect(board.out).toEqual(['a', 'b']);
});

test('taken back in time it does not go out', async () => {
  const board = new Board();
  const first = board.text('a');
  board.queue.refused(first, BUSY);
  board.queue.join(board.text('b'));
  board.queue.leave(first);
  await board.pass(TILL_IT_GOES);
  expect(board.out).toEqual(['b']);
});

test('woken six minutes late nothing goes out, with a line or without', async () => {
  for (const hasLine of [true, false]) {
    const board = new Board();
    board.hasLine = hasLine;
    board.queue.refused(board.text('a'), BUSY);
    mock.timers.setTime(QUARTER_PAST + 6 * MINUTE);
    await board.pass(5_000);
    expect(board.waits).toBeNull();
    expect(board.out).toEqual([]);
    mock.timers.reset();
  }
});

test('without a line it waits five minutes more and no longer', async () => {
  for (const minutes of [4, 6]) {
    const board = new Board();
    board.hasLine = false;
    board.queue.refused(board.text('a'), { ...BUSY, limit: 'items' });
    await board.pass(QUARTER_PAST - START + minutes * MINUTE);
    expect(board.waits === null).toBe(minutes === 6);
    board.hasLine = true;
    await board.pass(5_000);
    expect(board.out).toEqual(minutes === 4 ? ['a'] : []);
    mock.timers.reset();
  }
});

test('while the first gets no answer the others wait five minutes and no longer', async () => {
  const board = new Board();
  let answer = () => {};
  const send = () => new Promise<void>((resolve) => (answer = resolve));
  board.queue.refused({ written: START, send }, BUSY);
  board.queue.join(board.text('b', START + 1));
  await board.pass(TILL_IT_GOES + 4 * MINUTE);
  expect(board.waits?.texts).toHaveLength(1);
  await board.pass(2 * MINUTE);
  expect(board.waits).toBeNull();
  answer();
  await board.pass(0);
  expect(board.out).toEqual([]);
});

test('once it has ended nothing goes out', async () => {
  const board = new Board();
  board.queue.refused(board.text('a'), BUSY);
  board.queue.end();
  expect(board.waits).toBeNull();
  await board.pass(TILL_IT_GOES);
  expect(board.out).toEqual([]);
});
