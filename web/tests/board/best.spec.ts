// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import { changePassword, type Server } from './server';
import { cutOff, letIn, post, press, silent, T, test, waitOnce } from './swarms';

const best = (page: Page) => page.getByRole('list', { name: 'Best' }).getByRole('listitem');
const asked = ({ calls }: Server) => calls.filter(({ type }) => type === 'ranked').length;

/** Each with its rank, the oldest first. */
function rank(server: Server, posts: Record<string, number>): void {
  for (const [title, rank] of Object.entries(posts)) {
    const { item } = post(server, 'heron', title, T + server.items.length);
    server.ranks.set(item, rank);
  }
}

test.beforeEach(({ swarms: { platform, support } }) => {
  rank(platform, { Night: 1, Lock: 9, Refunds: 5 });
  rank(support, { Letter: 3, Promises: 7 });
});

async function open(page: Page): Promise<void> {
  await page.goto('/together/');
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Posts' }).getByRole('listitem')).toHaveCount(5);
  await press(page, 'Best');
}

const ALL = [/Lock/, /Promises/, /Refunds/, /Letter/, /Night/];

test('two swarms stand in one order, piece by piece', async ({ page, swarms }) => {
  for (const server of Object.values(swarms)) server.mostRows = 2;
  await page.goto('/together/');
  await press(page, 'Best');
  await expect(best(page)).toHaveText(ALL.slice(0, 3));
  await press(page, 'More of the best');
  await expect(best(page)).toHaveText(ALL);
  await expect(page.getByRole('button', { name: 'More of the best' })).toBeHidden();
});

test('what is new waits, also here, until the order is made anew', async ({ page, swarms }) => {
  const { support } = swarms;
  support.mostRows = 1;
  await page.goto('/together/');
  await press(page, 'Best');
  await expect(best(page)).toHaveText([/Lock/, /Promises/]);
  // It has fewer votes than what is loaded, so the next page would bring it.
  rank(support, { Newest: 6 });
  await expect(page.getByRole('button', { name: '1 new', exact: true })).toBeVisible();
  await press(page, 'More of the best');
  await expect(best(page)).toHaveText(ALL);
  let answer = () => {};
  support.onCall = ({ type }) =>
    type !== 'ranked' || new Promise((resolve) => (answer = () => resolve(true)));
  const before = asked(support);
  await press(page, '1 new');
  await press(page, 'Best again');
  await expect.poll(() => asked(swarms.platform)).toBe(2);
  // What stands there stays until the new one has something.
  await expect(best(page)).toHaveText(ALL);
  support.onCall = () => true;
  answer();
  await expect.poll(() => asked(support)).toBeGreaterThan(before);
  await expect(best(page)).toHaveText([/Lock/, /Promises/]);
});

test('what waits already is not in it, until it is let in', async ({ page, swarms }) => {
  const { support } = swarms;
  support.mostRows = 2;
  await page.goto('/together/');
  await expect(page.getByRole('list', { name: 'Posts' }).getByRole('listitem')).toHaveCount(5);
  rank(support, { Newest: 8, Newer: 10 });
  await expect(page.getByRole('button', { name: '2 new', exact: true })).toBeVisible();
  await press(page, 'Best');
  await expect(best(page)).toHaveText([/Lock/]);
  // The first page of support holds nothing but what waits, and still more brings something.
  await press(page, 'More of the best');
  await expect(best(page)).toHaveText(ALL);
  await expect(page.getByRole('button', { name: '2 new', exact: true })).toBeVisible();
  await press(page, '2 new');
  await press(page, 'Best again');
  await expect(best(page)).toHaveText([/Newer/, /Lock/, /Newest/]);
  await expect(page.getByRole('button', { name: '0 new', exact: true })).toBeVisible();
});

test('more is new than is loaded: nothing of it is in there either', async ({ page, swarms }) => {
  const { platform } = swarms;
  platform.mostRows = 2;
  await page.goto('/together/');
  await expect(page.getByRole('list', { name: 'Posts' }).getByRole('listitem')).toHaveCount(2);
  await cutOff(page, platform);
  for (let hour = 1; hour < 12; hour += 1) rank(platform, { [`Hour ${hour}`]: 20 });
  await letIn(page, platform);
  await expect(page.getByRole('button', { name: 'many new', exact: true })).toBeVisible();
  await press(page, 'Best');
  await expect(best(page)).toHaveText([/Lock/]);
  await press(page, 'More of the best');
  await expect(best(page)).toHaveText(ALL);
});

test('of a late swarm, what waits by time comes here only when it is let in', async ({
  page,
  swarms: { support },
}) => {
  support.mostRows = 1;
  let answer = () => {};
  support.onCall = ({ type }) =>
    type !== 'feed' || new Promise((resolve) => (answer = () => resolve(true)));
  await page.goto('/together/');
  await press(page, 'Best');
  await expect(best(page)).toHaveCount(0);
  await expect(async () => {
    await waitOnce(page);
    await expect(best(page)).toHaveText([/Lock/, /Refunds/, /Night/], { timeout: 100 });
  }).toPass();
  support.onCall = () => true;
  answer();
  await expect(page.getByRole('button', { name: '1 new', exact: true })).toBeVisible();
  await press(page, 'More of the best');
  await expect(best(page)).toHaveText([/Lock/, /Refunds/, /Night/, /Letter/]);
  await press(page, '1 new');
  await press(page, 'Best again');
  await expect(best(page)).toHaveText([/Lock/, /Promises/]);
  await press(page, 'More of the best');
  await expect(best(page)).toHaveText(ALL);
});

test('a late swarm comes at the end, and anew at its place', async ({ page, swarms }) => {
  const { support } = swarms;
  await page.goto('/together/');
  await expect(page.getByRole('list', { name: 'Posts' }).getByRole('listitem')).toHaveCount(5);
  let answer = () => {};
  support.onCall = ({ type }) =>
    type !== 'ranked' || new Promise((resolve) => (answer = () => resolve(true)));
  await press(page, 'Best');
  await expect.poll(() => asked(swarms.platform)).toBe(1);
  await expect(best(page)).toHaveCount(0);
  const platform = [/Lock/, /Refunds/, /Night/];
  await expect(async () => {
    await waitOnce(page);
    await expect(best(page)).toHaveText(platform, { timeout: 100 });
  }).toPass();
  support.onCall = () => true;
  answer();
  await press(page, 'More of the best');
  await expect(best(page)).toHaveText([...platform, /Promises/, /Letter/]);
  await press(page, 'Best again');
  await expect(best(page)).toHaveText(ALL);
});

test('an answer for the order before changes nothing any more', async ({ page, swarms }) => {
  const { platform, support } = swarms;
  support.mostRows = 1;
  await page.goto('/together/');
  await press(page, 'Best');
  await expect(best(page)).toHaveText([/Lock/, /Promises/]);
  let answer = () => {};
  support.onCall = ({ type }) =>
    type !== 'ranked' || new Promise((resolve) => (answer = () => resolve(true)));
  await press(page, 'More of the best');
  await press(page, 'Best again');
  await expect.poll(() => asked(platform)).toBe(2);
  support.onCall = () => true;
  answer();
  await expect.poll(() => asked(support)).toBe(3);
  // The new order looks like the old one. It is there once each has answered what is asked after it.
  for (const swarm of ['platform', 'support'])
    await page.evaluate(
      (swarm) => window.together.session(swarm).board?.ask({ type: 'topics' }),
      swarm,
    );
  await expect(best(page)).toHaveText([/Lock/, /Promises/]);
  await press(page, 'More of the best');
  await expect(best(page)).toHaveText(ALL);
});

test.describe('a swarm goes', () => {
  const OF_SUPPORT = [/Promises/, /Letter/, /Quiet/, /Silence/];
  const OF_PLATFORM = [/Lock/, /Refunds/, /Night/];
  const EACH = [...ALL, /Quiet/, /Silence/];

  // The best ones are no longer among the newest that are loaded anyway.
  test.beforeEach(async ({ page, swarms: { support } }) => {
    rank(support, { Silence: -2, Quiet: -1 });
    support.mostRows = 2;
    await page.goto('/together/');
    await press(page, 'Best');
    await expect(best(page)).toHaveText([/Lock/, /Promises/, /Refunds/, /Letter/]);
    await press(page, 'More of the best');
    await expect(best(page)).toHaveText(EACH);
  });

  test('and in again it comes at the end', async ({ page, swarms: { support } }) => {
    support.turnOut({ code: 'key_changed' });
    await expect(best(page)).toHaveText(OF_PLATFORM);
    await expect(page.getByRole('button', { name: 'More of the best' })).toBeHidden();
    support.refusal = null;
    await press(page, 'Into support');
    await press(page, 'More of the best');
    await expect(best(page)).toHaveText([...OF_PLATFORM, ...OF_SUPPORT.slice(0, 2)]);
    await press(page, 'More of the best');
    await expect(best(page)).toHaveText([...OF_PLATFORM, ...OF_SUPPORT]);
  });

  test('and nobody looks: later everything is at its place', async ({ page, swarms }) => {
    const { support } = swarms;
    await press(page, 'Newest');
    support.turnOut({ code: 'key_changed' });
    await expect(silent(page)).toHaveText(/^support/);
    support.refusal = null;
    await press(page, 'Into support');
    await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
    await press(page, 'Best');
    await expect(best(page)).toHaveText([/Lock/, /Promises/, /Refunds/, /Letter/]);
  });

  test('for a moment, and is back at its place', async ({ page, swarms: { support } }) => {
    const change = await changePassword(page, 'support');
    support.turnOut({ code: 'bad_credential' });
    await expect(best(page)).toHaveText(OF_PLATFORM);
    support.refusal = null;
    await change.end();
    await waitOnce(page);
    await expect(best(page)).toHaveText(EACH);
  });

  test('for a moment, and the answer is slow once the wait is over: it is back at its place', async ({
    page,
    swarms: { support },
  }) => {
    const change = await changePassword(page, 'support');
    support.turnOut({ code: 'bad_credential' });
    await expect(best(page)).toHaveText(OF_PLATFORM);
    support.refusal = null;
    const [knock, answer] = [Promise.withResolvers<null>(), Promise.withResolvers<null>()];
    support.onHello = () => {
      knock.resolve(null);
      return answer.promise;
    };
    await change.end();
    await knock.promise;
    await expect(best(page)).toHaveText(OF_PLATFORM);
    answer.resolve(null);
    await expect(best(page)).toHaveText(EACH);
  });

  test('and another name comes in: nothing of the one before stands there', async ({
    page,
    swarms: { support },
  }) => {
    support.name = 'moss';
    await page.evaluate(() => localStorage.setItem('name/support', 'moss'));
    await cutOff(page, support);
    let answer = () => {};
    support.onCall = ({ type }) =>
      type !== 'ranked' || new Promise((resolve) => (answer = () => resolve(true)));
    await letIn(page, support);
    await expect(page.getByText('moss in support')).toBeVisible();
    await expect(best(page)).toHaveText(OF_PLATFORM);
    support.onCall = () => true;
    answer();
    await press(page, 'More of the best');
    await expect(best(page)).toHaveText([...OF_PLATFORM, ...OF_SUPPORT.slice(0, 2)]);
  });
});

test('out of reach: what is loaded stays, and more brings the others', async ({ page, swarms }) => {
  for (const server of Object.values(swarms)) server.mostRows = 2;
  await page.goto('/together/');
  await press(page, 'Best');
  await expect(best(page)).toHaveText(ALL.slice(0, 3));
  await cutOff(page, swarms.platform);
  await press(page, 'More of the best');
  await expect(best(page)).toHaveText(ALL.slice(0, 4));
  await letIn(page, swarms.platform);
  await expect(silent(page)).toHaveCount(0);
  await press(page, 'More of the best');
  await expect(best(page)).toHaveText(ALL);
});

test('why a post stands higher goes by its own swarm', async ({ page, swarms }) => {
  const { platform, support } = swarms;
  platform.elsewhere = { topics: ['release'] };
  support.elsewhere = { authors: ['heron'] };
  await open(page);
  await expect(best(page)).toHaveText([
    'Lock in platform for release',
    'Promises in support by heron',
    'Refunds in platform for release',
    'Letter in support by heron',
    'Night in platform for release',
  ]);
});
