// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test as base } from '@playwright/test';
import { NOTHING } from '../../src/feeds/parts';
import type { Press } from '../../src/feeds/press';
import type { Follows, Refusal } from '../../src/wire';
import { Server } from '../board/server';

const test = base.extend<{ server: Server }>({
  server: async ({ page }, use) => {
    const server = new Server();
    await server.open(page);
    await page.goto('/feeds/');
    await expect.poll(() => page.evaluate(() => window.session.board?.offlineSince)).toBe(null);
    await use(server);
  },
});

const about = (...topics: string[]): Follows => ({ ...NOTHING, topics });
const carryOut = (page: Page, press: Press) =>
  page.evaluate((press) => window.carryOut(press), press);
const change = (saw: Follows, wants: Follows): Press => ({
  type: 'change',
  name: 'morning',
  saw,
  wants,
});
const sent = ({ calls }: Server) =>
  calls.map(({ type }) => type).filter((type) => type.endsWith('subscribe'));

test('the line breaks before her word arrives, and the feed ends: it is not made anew', async ({
  page,
  server,
}) => {
  server.feeds.set('morning', about('releases'));
  server.onCall = ({ type }) => {
    if (type !== 'subscribe') return true;
    server.feeds.delete('morning');
    server.onCall = () => true;
    return false;
  };
  const wants = about('releases', 'pricing');
  expect(await carryOut(page, change(about('releases'), wants))).toEqual({
    type: 'ended',
    brings: wants,
  });
  expect(sent(server)).toEqual([]);
  expect(server.feeds.size).toBe(0);
});

test('the answer is lost: what has arrived is not sent again', async ({ page, server }) => {
  server.feeds.set('morning', about('releases'));
  let isLost = false;
  server.onAnswer = ({ type }) => {
    if (type !== 'subscribe' || isLost) return true;
    isLost = true;
    return false;
  };
  const press = change(about('releases'), about('pricing'));
  expect(await carryOut(page, press)).toMatchObject({ type: 'done', follows: about('pricing') });
  expect(sent(server)).toEqual(['subscribe', 'unsubscribe']);
});

test('the last answer is lost: a word that somebody has taken out does not come back', async ({
  page,
  server,
}) => {
  server.feeds.set('morning', about('b'));
  let isLost = false;
  server.onAnswer = ({ type }) => {
    if (type !== 'unsubscribe' || isLost) return true;
    isLost = true;
    return false;
  };
  const press = change(about('a', 'b'), about('a', 'c'));
  expect(await carryOut(page, press)).toEqual({
    type: 'done',
    follows: about('c'),
    isBack: false,
  });
  expect(isLost).toBe(true);
});

test('pressed without a line, it is done when there is one', async ({ page, server }) => {
  server.feeds.set('morning', about('releases'));
  server.onHello = () => false;
  await server.cut();
  await expect.poll(() => page.evaluate(() => window.session.board?.offlineSince)).not.toBe(null);
  const outcome = carryOut(page, { type: 'end', name: 'morning', saw: about('releases') });
  server.onHello = () => true;
  expect(await outcome).toEqual({ type: 'ended', brings: about('releases') });
  expect(server.feeds.size).toBe(0);
});

test('somebody fills the feed between question and call: it is looked at again', async ({
  page,
  server,
}) => {
  const full = about(...Array.from({ length: 50 }, (_, at) => `topic-${at}`));
  server.feeds.set('morning', about('topic-0'));
  server.onCall = ({ type }) => {
    if (type === 'subscribe') server.feeds.set('morning', full);
    return true;
  };
  const press = change(about('topic-0'), about('topic-0', 'pricing'));
  expect(await carryOut(page, press)).toMatchObject({ type: 'over', follows: full });
  expect(sent(server)).toEqual(['subscribe']);
});

const TOO_MANY: Refusal = { code: 'invalid', field: 'subscription', problem: 'too_many' };
for (const { name, refusal, times } of [
  { name: 'too many twice', refusal: TOO_MANY, times: 2 },
  { name: 'not found', refusal: { code: 'not_found' } as const, times: 1 },
])
  test(`refused as ${name}, it ends there`, async ({ page, server }) => {
    server.feeds.set('morning', about('releases'));
    server.feeds.answer = () => refusal;
    const press = change(about('releases'), about('releases', 'pricing'));
    expect(await carryOut(page, press)).toEqual({ type: 'refused', refusal, press });
    expect(sent(server)).toHaveLength(times);
  });
