// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test as base } from '@playwright/test';
import { NOTHING } from '../../src/feeds/parts';
import { Server } from './server';

const test = base.extend<{ server: Server }>({
  server: async ({ page }, use) => {
    const server = new Server();
    server.store('heron', null, 'Backups');
    server.feeds.set('morning', { ...NOTHING, topics: ['releases'] });
    server.followedTopics = ['payments'];
    await server.open(page);
    await page.goto('/whole/');
    await use(server);
  },
});

const about = (...topics: string[]) => ({ ...NOTHING, topics });
/** Each with its topics. Null until they are known. */
const feeds = (page: Page) =>
  page.evaluate(() => {
    const { feeds } = window.session.board ?? { feeds: null };
    return feeds && Object.fromEntries([...feeds].map(([name, { topics }]) => [name, topics]));
  });
const following = (page: Page) =>
  page.evaluate(() => window.session.board?.following?.topics ?? null);

test('the board knows every feed, and after each call what it holds', async ({ page, server }) => {
  await expect.poll(() => feeds(page)).toEqual({ following: ['payments'], morning: ['releases'] });
  const ask = (call: Parameters<NonNullable<typeof window.session.board>['ask']>[0]) =>
    page.evaluate((call) => window.session.board?.ask(call).then(() => {}), call);
  await ask({ type: 'subscribe', name: 'evening', add: about('refunds') });
  await ask({ type: 'subscribe', name: 'morning', add: about('pricing') });
  // One that has changed keeps its place.
  expect(Object.entries((await feeds(page)) ?? {})).toEqual([
    ['following', ['payments']],
    ['morning', ['releases', 'pricing']],
    ['evening', ['refunds']],
  ]);
  await ask({ type: 'unsubscribe', name: 'morning', remove: { type: 'whole' } });
  expect(await feeds(page)).toEqual({ following: ['payments'], evening: ['refunds'] });
  expect(await following(page)).toEqual(['payments']);
  expect([...server.feeds.keys()]).toEqual(['evening']);
});

test('what a terminal has changed is known when she comes back to the tab', async ({
  page,
  server,
}) => {
  await expect.poll(() => feeds(page)).toHaveProperty('morning');
  server.feeds.delete('morning');
  server.feeds.set('night', about('incidents'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => feeds(page)).toEqual({ following: ['payments'], night: ['incidents'] });
});
