// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import type { Board } from '../../src/board/board';
import { liveliestOf } from '../../src/frame/voices';
import type { Topic } from '../../src/wire';
import type { Server } from './server';
import { T, test, waitOnce } from './swarms';

const moving = (page: Page) =>
  page.getByRole('list', { name: 'Moving' }).getByRole('listitem').allTextContents();
const again = (page: Page) => page.evaluate(() => void window.moving.again());

function speak(server: Server, topic: string, at: number, ...names: string[]): void {
  server.store('heron', null, `About ${topic}`, [topic], at);
  server.speaking = names;
}

/** It answers everything but this, until it is let go. */
function holdTopics(server: Server): { isAsked: () => boolean; letGo: () => void } {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  let isAsked = false;
  server.onCall = ({ type }) => {
    if (type !== 'topics') return true;
    isAsked = true;
    return promise;
  };
  return { isAsked: () => isAsked, letGo: () => resolve(true) };
}

test('the topics of all swarms stand in one order, and one name can stand there twice', async ({
  page,
  swarms: { platform, support },
}) => {
  speak(platform, 'release', T, 'heron');
  speak(support, 'release', T, 'moss', 'wren');
  await page.goto('/together/?moving');
  await expect.poll(() => moving(page)).toEqual(['release support', 'release platform']);
  await page.evaluate(() => {
    const board = window.together.boards.find(({ swarm }) => swarm === 'platform');
    if (board) window.moving.sit(board, 'dana', ['release']);
  });
  await expect.poll(() => moving(page)).toEqual(['release support', 'release platform dana']);
});

test('a swarm that does not answer holds nobody up, and moves nothing when it does', async ({
  page,
  swarms: { platform, support },
}) => {
  speak(platform, 'release', T, 'heron');
  speak(support, 'refunds', T, 'moss', 'wren');
  const held = holdTopics(support);
  await page.goto('/together/?moving');
  await expect.poll(() => platform.calls.some(({ type }) => type === 'topics')).toBe(true);
  await expect.poll(held.isAsked).toBe(true);
  await expect.poll(() => moving(page)).toEqual(['release platform']);
  await waitOnce(page);
  held.letGo();
  await page.evaluate(() => window.together.session('support').board?.ask({ type: 'topics' }));
  expect(await moving(page)).toEqual(['release platform']);
  await again(page);
  await expect.poll(() => moving(page)).toEqual(['refunds support', 'release platform']);

  const next = holdTopics(support);
  platform.speaking = ['heron', 'pip', 'tern'];
  await again(page);
  await expect.poll(next.isAsked).toBe(true);
  await page.evaluate(() => window.together.session('platform').board?.ask({ type: 'topics' }));
  expect(await moving(page)).toEqual(['refunds support', 'release platform']);
  await waitOnce(page);
  await expect.poll(() => moving(page)).toEqual(['release platform', 'refunds support']);
});

test('what comes late is seen at once if nothing stands there', async ({
  page,
  swarms: { platform, support },
}) => {
  speak(platform, 'release', T);
  speak(support, 'refunds', T, 'moss');
  const held = holdTopics(support);
  await page.goto('/together/?moving');
  await expect.poll(held.isAsked).toBe(true);
  await waitOnce(page);
  held.letGo();
  await expect.poll(() => moving(page)).toEqual(['refunds support']);
});

/** Made-up swarms, by how many ms each takes to answer. Null: it never does. `quiet` has a topic
 * in which nobody speaks. */
const begin = (page: Page, swarms: Record<string, number | null>, comeLater: boolean) =>
  page.evaluate(
    ({ swarms, comeLater }) => {
      const boards = Object.entries(swarms).map(([swarm, ms]) => {
        const hours = [{ items: 1, authors: swarm === 'quiet' ? 0 : 1 }];
        const topic = { name: 'release', posts: 1, last_item: 1, last: 1, hours };
        const topics = [{ ...topic, recent_authors: ['moss'] }];
        const answer = { type: 'topics', total: 1, topics };
        const ask = () => new Promise((done) => ms !== null && setTimeout(() => done(answer), ms));
        return { swarm, offlineSince: null, topics: null, ask } as unknown as Board;
      });
      let here = comeLater ? [] : boards;
      window.moving = new window.Moving(() => here);
      here = boards;
      window.moving.follow();
    },
    { swarms, comeLater },
  );
const madeUp = (page: Page) =>
  page.evaluate(() => window.moving.topics.map(({ board }) => board.swarm));

test('one that never answers holds up none of the others, however late they are', async ({
  page,
}) => {
  await page.goto('/together/?moving');
  await expect(page.getByRole('list', { name: 'Moving' })).toBeAttached();
  await begin(page, { quiet: 100, late: 1_500, never: null }, false);
  await page.clock.runFor(2_000);
  await expect.poll(() => madeUp(page)).toEqual(['late']);

  await begin(page, { early: 200, never: null }, true);
  await page.clock.runFor(500);
  await expect.poll(() => madeUp(page)).toEqual(['early']);
});

test('on a slow line none is late before one has answered', async ({ page }) => {
  await page.goto('/together/?moving');
  await expect(page.getByRole('list', { name: 'Moving' })).toBeAttached();
  for (const comeLater of [false, true]) {
    await begin(page, { first: 1_500, second: 2_000, third: 4_000 }, comeLater);
    await page.clock.runFor(5_000);
    await expect.poll(() => madeUp(page)).toEqual(['first', 'second']);
  }
});

test('the topics of a swarm that lets her in no more go at once, and the others stay', async ({
  page,
  swarms: { platform, support },
}) => {
  speak(platform, 'release', T, 'heron');
  speak(support, 'refunds', T, 'moss', 'wren');
  await page.goto('/together/?moving');
  await expect.poll(() => moving(page)).toEqual(['refunds support', 'release platform']);
  support.turnOut({ code: 'key_changed' });
  await expect.poll(() => moving(page)).toEqual(['release platform']);
  await waitOnce(page);
  support.refusal = null;
  await page.evaluate(() => void window.together.session('support').connect());
  await expect.poll(() => page.evaluate(() => window.together.boards.length)).toBe(2);
  await again(page);
  await expect.poll(() => moving(page)).toEqual(['refunds support', 'release platform']);
});

test('at the same time the swarm comes before the number, whatever order they come in', () => {
  const placed = (swarm: string, name: string, last_item: number) => {
    const hours = [{ items: 1, authors: 1 }];
    const topic: Topic = { name, posts: 1, last_item, last: T, hours, recent_authors: ['moss'] };
    return { board: { swarm } as Board, topic };
  };
  const [z, a] = [placed('platform', 'z', 5), placed('platform', 'a', 3)];
  const m = placed('support', 'm', 4);
  for (const some of [
    [z, a, m],
    [z, m, a],
    [m, z, a],
  ])
    expect(liveliestOf(some).map(({ topic }) => topic.name)).toEqual(['z', 'a', 'm']);
});
