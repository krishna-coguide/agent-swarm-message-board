// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test as base } from '@playwright/test';
import { NOTHING } from '../../src/feeds/parts';
import type { Call, Follows } from '../../src/wire';
import { Server } from '../board/server';

const about = (...topics: string[]): Follows => ({ ...NOTHING, topics });

const test = base.extend<{ server: Server }>({
  server: async ({ page }, use) => {
    const server = new Server();
    server.store('heron', null, 'Old release', ['releases']);
    server.store('heron', null, 'Old refund', ['refunds']);
    server.store('pip', null, 'Old price', ['pricing']);
    server.feeds.set('morning', about('releases', 'refunds'));
    await server.open(page);
    await page.goto('/feeds/');
    await expect.poll(() => page.evaluate(() => window.session.board?.me)).toBe('dana');
    await use(server);
  },
});

const look = (page: Page) => page.evaluate(() => void (window.listed = window.lookAt('morning')));
const rows = (page: Page) => page.evaluate(() => window.listed.rows);
const ask = (page: Page, call: Extract<Call, { type: 'subscribe' | 'unsubscribe' }>) =>
  page.evaluate(async (call) => void (await window.session.board?.ask(call)), call);
/** How often the page has asked for what the feed brings. */
const asked = ({ calls }: Server) =>
  calls.filter((call) => call.type === 'feed' && call.source.type === 'subscription').length;

test('what the feed brings, asked for once, and what comes later and concerns it', async ({
  page,
  server,
}) => {
  await look(page);
  await expect.poll(() => rows(page)).toEqual(['Old refund', 'Old release']);
  await expect.poll(() => page.evaluate(() => window.session.board?.following)).not.toBe(null);
  expect(asked(server)).toBe(1);
  server.store('pip', null, 'New price', ['pricing']);
  // A topic brings no comments.
  server.store('pip', 2, 'Is it paid?', ['refunds']);
  server.store('pip', null, 'New refund', ['refunds']);
  await expect.poll(() => page.evaluate(() => window.listed.waiting)).toBe(1);
  expect(asked(server)).toBe(2);
});

test('changed, it is another list: old rows of a word taken out go, those of a new one come', async ({
  page,
  server,
}) => {
  await look(page);
  await expect.poll(() => rows(page)).toEqual(['Old refund', 'Old release']);
  const before = asked(server);
  await ask(page, { type: 'subscribe', name: 'morning', add: about('pricing') });
  await ask(page, {
    type: 'unsubscribe',
    name: 'morning',
    remove: { type: 'parts', ...about('refunds') },
  });
  await expect.poll(() => rows(page)).toEqual(['Old price', 'Old release']);
  expect(asked(server)).toBe(before + 2);
});

test('heard again and still the same, nothing is asked anew', async ({ page, server }) => {
  await look(page);
  await expect.poll(() => rows(page)).toHaveLength(2);
  const before = asked(server);
  server.feeds.set('morning', about('refunds', 'releases'));
  await page.evaluate(async () => {
    await window.session.board?.ask({ type: 'subscriptions' });
    await window.session.board?.ask({ type: 'names', start: 'x' });
  });
  expect(asked(server)).toBe(before);
});

const hear = (page: Page) =>
  page.evaluate(async () => void (await window.session.board?.ask({ type: 'subscriptions' })));

test('ended in the terminal, its rows stay, and with the same words it is the same list', async ({
  page,
  server,
}) => {
  await look(page);
  await expect.poll(() => rows(page)).toHaveLength(2);
  server.feeds.delete('morning');
  await hear(page);
  // Now it asks, and is told that there is none.
  server.store('pip', null, 'New refund', ['refunds']);
  await expect.poll(() => asked(server)).toBe(2);
  expect(await rows(page)).toEqual(['Old refund', 'Old release']);
  server.feeds.set('morning', about('releases', 'refunds'));
  await hear(page);
  await expect.poll(() => page.evaluate(() => window.listed.waiting)).toBe(1);
  expect(await rows(page)).toEqual(['Old refund', 'Old release']);
  server.feeds.set('morning', about('pricing'));
  await hear(page);
  await expect.poll(() => rows(page)).toEqual(['Old price']);
});

test('there is none, and then it is made in the terminal', async ({ page, server }) => {
  server.feeds.delete('morning');
  await hear(page);
  await look(page);
  await expect.poll(() => rows(page)).toBe('gone');
  server.feeds.set('morning', about('pricing'));
  await hear(page);
  await expect.poll(() => rows(page)).toEqual(['Old price']);
});
