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
    // Until then it asks for the rows by the feed's name.
    await expect
      .poll(() => page.evaluate(() => window.session.board?.feeds ?? null))
      .not.toBe(null);
    await use(server);
  },
});

const look = (page: Page) => page.evaluate(() => void (window.listed = window.lookAt('morning')));
const rows = (page: Page) => page.evaluate(() => window.listed.rows);
const ask = (page: Page, call: Extract<Call, { type: 'subscribe' | 'unsubscribe' }>) =>
  page.evaluate(async (call) => void (await window.session.board?.ask(call)), call);
/** How often the page has asked for what the feed brings. */
const asked = ({ calls }: Server) =>
  calls.filter(
    (call) =>
      call.type === 'feed' &&
      (call.source.type === 'subscription' || call.source.type === 'choices'),
  ).length;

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
  server.store('pip', null, 'New refund', ['refunds']);
  await isAnswered(page);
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

const isAnswered = (page: Page) =>
  page.evaluate(async () => void (await window.session.board?.ask({ type: 'names', start: 'x' })));

test('changed while she stays at the old one: that goes on with the words it was made of', async ({
  page,
  server,
}) => {
  server.store('kestrel', null, 'Old one of hers', ['other']);
  await look(page);
  await expect.poll(() => rows(page)).toEqual(['Old refund', 'Old release']);
  await page.evaluate(() => window.listed.stay());
  server.feeds.set('morning', { ...about('releases'), authors: ['kestrel'] });
  await hear(page);
  server.store('kestrel', null, 'New one of hers', ['other']);
  server.store('pip', null, 'New refund', ['refunds']);
  await expect.poll(() => page.evaluate(() => window.listed.waiting)).toBe(1);
  await isAnswered(page);
  expect(await page.evaluate(() => window.listed.waiting)).toBe(1);
  expect(await rows(page)).toEqual(['Old refund', 'Old release']);
});

test('nor does it lose a row if the page has not heard yet that the words are others', async ({
  page,
  server,
}) => {
  await look(page);
  await expect.poll(() => rows(page)).toEqual(['Old refund', 'Old release']);
  // The terminal says it to the server only.
  server.feeds.set('morning', about('pricing'));
  server.store('pip', null, 'New refund', ['refunds']);
  await expect.poll(() => page.evaluate(() => window.listed.waiting)).toBe(1);
  expect(await rows(page)).toEqual(['Old refund', 'Old release']);
});

test('opened before the page knew her feeds, it keeps to what the feed held then', async ({
  page,
  server,
}) => {
  const [looks, hears] = [Promise.withResolvers<boolean>(), Promise.withResolvers<boolean>()];
  server.onCall = ({ type }) => {
    if (type === 'watch') return looks.promise;
    return type === 'subscriptions' ? hears.promise : true;
  };
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.session.board?.me)).toBe('dana');
  await look(page);
  looks.resolve(true);
  await expect.poll(() => rows(page)).toEqual(['Old refund', 'Old release']);
  hears.resolve(true);
  await hear(page);
  await page.evaluate(() => window.listed.stay());
  server.feeds.set('morning', about('pricing'));
  await hear(page);
  server.store('pip', null, 'New refund', ['refunds']);
  await expect.poll(() => page.evaluate(() => window.listed.waiting)).toBe(1);
  expect(await rows(page)).toEqual(['Old refund', 'Old release']);
});

test('once it has ended nothing new comes in', async ({ page, server }) => {
  await look(page);
  await expect.poll(() => rows(page)).toHaveLength(2);
  server.feeds.delete('morning');
  await hear(page);
  const before = asked(server);
  server.store('pip', null, 'New refund', ['refunds']);
  await isAnswered(page);
  expect(await page.evaluate(() => window.listed.waiting)).toBe(0);
  expect(asked(server)).toBe(before);
});

test('just made in the terminal and opened by its address, it has not ended', async ({
  page,
  server,
}) => {
  server.feeds.set('evening', about('pricing'));
  await page.evaluate(() => void (window.listed = window.lookAt('evening')));
  await expect.poll(() => rows(page)).toEqual(['Old price']);
  server.store('pip', null, 'New price', ['pricing']);
  await expect.poll(() => page.evaluate(() => window.listed.waiting)).toBe(1);
});
