// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { mock } from 'node:test';
import { expect, test } from '@playwright/test';
import type { Sent } from '../../src/board/board';
import { Calls } from '../../src/board/calls';
import type { AnyCall } from '../../src/board/checks';
import { Delivery, LONG_AGO } from '../../src/board/delivery';
import type { Attached, Item } from '../../src/wire';
import examples from '../../../crates/wire/examples.json' with { type: 'json' };

const MINUTE = 60;
const START = 1_797_902_000;
const POST = {
  type: 'post',
  title: 'Nightly build failed',
  body: 'On the second machine.',
  topics: ['builds'],
  new_topics: [],
  files: [],
} as const;
const HOURS = { name: 'hours.png', file: 'a'.repeat(64), size: 9, kind: null, remarks: [] };

/** A server that keeps what it is sent, and a line that can lose a call or its answer. */
class Server {
  readonly items: Item[] = [];
  readonly lacks = new Set<string>();
  readonly calls = new Calls();
  private losing: 'call' | 'answer' | null = null;

  /** Yesterday's report, letter for letter the same. */
  constructor() {
    // Here and not before the test, or the test's own time limit would hear this clock.
    mock.timers.enable({ apis: ['Date', 'setTimeout'], now: START * 1_000 });
    this.store(START - 24 * 60 * MINUTE);
  }

  lose(what: 'call' | 'answer'): void {
    this.losing = what;
  }

  connect(): void {
    this.calls.connected((id, call) => {
      const { losing } = this;
      this.losing = null;
      const answer = losing === 'call' ? undefined : this.answer(call);
      if (losing) this.calls.disconnected();
      else if (answer) queueMicrotask(() => this.calls.answered(id, answer));
    });
  }

  store(posted_at: number, files: readonly Attached[] = []): Item {
    const item: Item = {
      item: this.items.length + 1,
      author: 'dana',
      posted_at,
      kind: { type: 'post', title: POST.title },
      topics: [...POST.topics],
      body: POST.body,
      mentions: [],
      files: files.map((file) => ({
        ...file,
        size: 9,
        kind: { type: 'other' },
        state: 'there',
      })),
      rating: null,
      votes: { up: 0, down: 0, mine: 'none' },
    };
    this.items.push(item);
    return item;
  }

  private answer(call: AnyCall): Parameters<Calls['answered']>[1] {
    const now = Date.now() / 1_000;
    switch (call.type) {
      case 'post': {
        const files = call.files.map(({ file }) => file).filter((file) => this.lacks.has(file));
        if (files.length) return { type: 'refused', refusal: { code: 'files_missing', files } };
        const last = this.items.at(-1);
        const isNew = !last || now - last.posted_at >= 10 * MINUTE;
        const { item, posted_at } = isNew ? this.store(now, call.files) : last;
        return {
          type: 'posted',
          item,
          posted_at,
          new: isNew,
          new_topics: [],
          told: [],
          unknown_mentions: [],
        };
      }
      case 'feed': {
        const rows = [...this.items].reverse().map((item) => ({
          listed: { ...item, opening: null, body: null, files: 0 },
          on_author: null,
          to_author: null,
          comments: 0,
          last_item: 0,
          last: 0,
        }));
        return { type: 'feed', rows, next: null, talks_with: null };
      }
      case 'read': {
        const item = this.items[call.item - 1];
        if (!item) break;
        return { type: 'read', item, earlier: 0, comments: [], left: 0, next: null };
      }
    }
    throw new Error(call.type);
  }
}

test.afterEach(() => mock.timers.reset());

function send(
  server: Server,
  bring: (files: readonly string[], signal: AbortSignal) => Promise<boolean> = () =>
    Promise.resolve(false),
) {
  const states: Sent['state'][] = [];
  const letter = {
    call: { ...POST, topics: [...POST.topics], new_topics: [], files: [HOURS] },
    on: null,
  };
  const delivery = new Delivery(
    {
      ...letter,
      id: 'a',
      whom: null,
      about: null,
      from: null,
      by: 'dana',
      written: Date.now(),
      at: Date.now(),
      after: server.items.length,
      refusal: null,
    },
    server.calls,
    examples.limits,
    () => server.items.length,
    bring,
    (state) => states.push(state),
  );
  return { delivery, sent: delivery.start(), last: () => states.at(-1) };
}

const stored = (isNew: boolean) => ({
  type: 'stored',
  answer: expect.objectContaining({ item: 2, new: isNew }),
});

for (const what of ['call', 'answer'] as const) {
  test(`the ${what} is lost: once the line is back there is one post, and it says so`, async () => {
    const server = new Server();
    server.lose(what);
    server.connect();
    const { sent, last } = send(server);
    server.connect();
    await sent;
    expect(last()).toEqual(stored(what === 'call'));
    expect(server.items).toHaveLength(2);
  });
}

test('the key changed after it was stored: not confirmed, and later it is found', async () => {
  const server = new Server();
  server.lose('answer');
  server.connect();
  const { delivery, sent, last } = send(server);
  delivery.shutOut({ code: 'key_changed' });
  await sent;
  expect(last()).toEqual({ type: 'unconfirmed', refusal: { code: 'key_changed' } });
  server.connect();
  await delivery.retry();
  expect(last()).toEqual(stored(false));
  expect(server.items).toHaveLength(2);
});

for (const what of ['call', 'answer'] as const) {
  test(`the ${what} is lost and the line is back after eleven minutes: one post`, async () => {
    const server = new Server();
    server.lose(what);
    server.connect();
    const { delivery, sent, last } = send(server);
    mock.timers.tick(11 * MINUTE * 1_000);
    await sent;
    expect(last()).toEqual({ type: 'unconfirmed', refusal: null });
    server.connect();
    await delivery.retry();
    expect(last()).toEqual(stored(what === 'call'));
    expect(server.items).toHaveLength(2);
  });
}

test('the same words with another file are not the same post', async () => {
  const server = new Server();
  server.lose('call');
  server.connect();
  const { delivery, sent, last } = send(server);
  server.store(START, [{ ...HOURS, file: 'b'.repeat(64) }]);
  mock.timers.tick(11 * MINUTE * 1_000);
  await sent;
  server.connect();
  await delivery.retry();
  expect(last()).toMatchObject({ type: 'stored', answer: { item: 3, new: true } });
});

test('after a sleep it does not go out by itself, although no clock has rung', async () => {
  const server = new Server();
  const { sent, last } = send(server);
  mock.timers.setTime((START + 11 * MINUTE) * 1_000);
  server.connect();
  await sent;
  expect(last()).toEqual({ type: 'unconfirmed', refusal: null });
  expect(server.items).toHaveLength(1);
});

test('a file the server lacks is brought once, and then the person decides', async () => {
  for (const comes of [true, false]) {
    const server = new Server();
    server.lacks.add(HOURS.file);
    server.connect();
    let times = 0;
    const { sent, last } = send(server, ([file]) => {
      times += 1;
      if (comes) server.lacks.delete(file ?? '');
      return Promise.resolve(true);
    });
    await sent;
    expect(times).toBe(1);
    if (comes) expect(last()).toEqual(stored(true));
    else expect(last()).toMatchObject({ type: 'refused', refusal: { code: 'files_missing' } });
    expect(server.items).toHaveLength(comes ? 2 : 1);
    mock.timers.reset();
  }
});

test('its swarm closes while a missing file is brought: nothing goes out by itself', async () => {
  const server = new Server();
  server.lacks.add(HOURS.file);
  server.connect();
  const { delivery, sent, last } = send(server, () => {
    server.lacks.clear();
    delivery.letter.at = LONG_AGO;
    return Promise.resolve(true);
  });
  await sent;
  expect(last()).toMatchObject({ type: 'refused', refusal: { code: 'files_missing' } });
  expect(server.items).toHaveLength(1);
});

for (const [what, minutes, isAsleep] of [
  ['comes too late', 6, false],
  ['comes too late, and the computer slept', 6, true],
  ['is there in time, but the line is not', 4, false],
] as const)
  test(`a file the server lacks ${what}: nothing goes out by itself`, async () => {
    const server = new Server();
    server.lacks.add(HOURS.file);
    server.connect();
    let arrive = () => {};
    let isOver = false;
    const { sent, last } = send(server, (_, signal) => {
      signal.addEventListener('abort', () => (isOver = true));
      return new Promise((resolve) => (arrive = () => resolve(!isOver)));
    });
    // The page's clock is the test's, so this waits for no time.
    await new Promise(setImmediate);
    server.calls.disconnected();
    const later = minutes * MINUTE * 1_000;
    if (isAsleep) mock.timers.setTime(Date.now() + later);
    else mock.timers.tick(later);
    expect(isOver).toBe(minutes > 5 && !isAsleep);
    server.lacks.clear();
    arrive();
    await new Promise(setImmediate);
    mock.timers.tick(2 * MINUTE * 1_000);
    server.connect();
    await sent;
    expect(server.items).toHaveLength(1);
    if (minutes > 5)
      expect(last()).toMatchObject({ type: 'refused', refusal: { code: 'files_missing' } });
    else expect(last()).toEqual({ type: 'unconfirmed', refusal: null });
  });
