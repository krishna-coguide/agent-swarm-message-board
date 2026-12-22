// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import type { Named } from '../../src/board/named';
import { type Discussion, isHole, shownIn, ThreadKeeper } from '../../src/board/thread';

const comment = (item: number, to: number): Named => ({
  item,
  author: 'heron',
  posted_at: item,
  kind: { type: 'comment', on: 1, on_title: 'Refunds', to },
});

/** Items 2 to 40 are comments on the post 1. 12 answers 10, and 13, 20 and 31 answer 12. */
const TO: Record<number, number> = { 12: 10, 13: 12, 20: 12, 31: 12 };
const post: Named = {
  item: 1,
  author: 'heron',
  posted_at: 1,
  kind: { type: 'post', title: 'Refunds' },
};

function openAt(address: number, answers: number, most = Infinity) {
  const server = {
    comments: Array.from({ length: 39 }, (_, index) => comment(index + 2, TO[index + 2] ?? 1)),
    /** In one answer. */
    most,
    /** An answer stays on its way until this is done. */
    line: Promise.resolve(),
  };
  const thread: Discussion<Named> = { post: null, parts: [], waiting: [] };
  const asked: number[] = [];
  const keeper = new ThreadKeeper<Named>(
    address,
    answers,
    thread,
    async (number) => {
      asked.push(number);
      const { comments, most, line } = server;
      const all = comments.filter(({ item }) => item > number);
      const answer = {
        item: number === 1 ? post : comment(number, TO[number] ?? 1),
        earlier: comments.filter(({ item }) => item < number).length,
        comments: all.slice(0, most),
        left: Math.max(0, all.length - most),
        next: all[most]?.item ?? null,
      };
      await line;
      return answer;
    },
    ({ author }) => author === 'dana',
  );
  keeper.connected();
  const seen = () =>
    thread.parts.map((part) =>
      isHole(part) ? `${part.loaded.length + part.left} more` : part.item,
    );
  return { server, thread, keeper, asked, seen };
}

test('a comment stands with the one it answers and with what follows', async () => {
  const { thread, keeper, asked, seen } = openAt(12, 10);
  await expect.poll(seen).toEqual(['8 more', 10, 11, 12, 13, '27 more']);
  // The one it answers brought all the rest. The other is the post.
  expect(asked).toEqual([10, 1]);

  const end = thread.parts.at(-1);
  if (!isHole(end)) throw new Error('no gap');
  expect(end.answers).toEqual([20, 31]);
  keeper.showAnswers(end.id);
  expect(seen()).toEqual(['8 more', 10, 11, 12, 13, '6 more', 20, '10 more', 31, '9 more']);
  expect(thread.parts.filter(isHole).flatMap(({ answers }) => answers)).toEqual([]);
});

test('far from the one it answers, a gap stands between them', async () => {
  const { seen } = openAt(31, 12);
  await expect.poll(seen).toEqual(['10 more', 12, '18 more', 31, '9 more']);
});

test('how many answer it is said only if all of them are known', async () => {
  const { thread, seen } = openAt(12, 10, 15);
  await expect.poll(seen).toEqual(['8 more', 10, 11, 12, 13, '27 more']);
  expect(thread.parts.filter(isHole).flatMap(({ answers }) => answers)).toEqual([]);
});

test('her own comment is shown once it stands there, and not only after what is read next', async () => {
  const { server, keeper, asked, seen } = openAt(1, 1);
  await expect.poll(seen).toHaveLength(39);
  let arrive = () => {};
  const hold = () => (server.line = new Promise((resolve) => (arrive = resolve)));
  const store = (item: number) => {
    const stored = { ...comment(item, 1), author: 'dana' };
    server.comments.push(stored);
    return stored;
  };
  const shown: number[] = [];
  hold();
  keeper.wrote(store(41), () => shown.push(41));
  // The news of it comes while the answer to that is on its way.
  keeper.knock(1);
  const first = arrive;
  hold();
  first();
  await expect.poll(() => asked.at(-1)).toBe(41);
  expect(seen().at(-1)).toBe(41);
  expect(shown).toEqual([41]);

  keeper.wrote(store(42), () => shown.push(42));
  arrive();
  await expect.poll(() => shown).toEqual([41, 42]);
});

for (const act of ['showAnswers', 'leave'] as const) {
  test(`${act} while a gap is being read: each comment once, and none forgotten`, async () => {
    const { server, thread, keeper, seen } = openAt(12, 10);
    await expect.poll(seen).toHaveLength(6);
    const store = (item: number) => {
      const stored = comment(item, 1);
      server.comments.push(stored);
      return stored;
    };
    let isShown = false;
    keeper.wrote(store(41), () => (isShown = true));
    await expect.poll(() => isShown).toBe(true);
    expect(seen()).toEqual(['8 more', 10, 11, 12, 13, 41, '27 more']);
    for (let item = 42; item <= 60; item += 1) store(item);
    server.most = 5;
    keeper.knock(1);
    await expect.poll(seen).toContain('46 more');

    const end = thread.parts.at(-1);
    if (!isHole(end)) throw new Error('no gap');
    let arrive = () => {};
    server.line = new Promise((resolve) => (arrive = resolve));
    keeper.readOn(end.id, 'last');
    if (act === 'leave') keeper.leave();
    else keeper.showAnswers(end.id);
    arrive();
    await expect.poll(() => shownIn(thread.parts).at(-1)?.item).toBe(60);
    keeper.leave();
    const loaded = thread.parts.flatMap((part) => (isHole(part) ? part.loaded : part));
    const numbers = loaded.map(({ item }) => item);
    expect(numbers).toEqual(Array.from({ length: 59 }, (_, index) => index + 2));
  });
}
