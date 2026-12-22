// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test as base } from '@playwright/test';
import type { Item } from '../../src/wire';
import { changePassword, Server } from './server';

/** The swarm that is remembered here and not open. */
const test = base.extend<{ support: Server }>({
  support: async ({ page }, use) => {
    const atlas = new Server();
    atlas.store('heron', null, 'Refunds fail');
    await atlas.open(page);
    const support = new Server('support');
    const seen = support.store('heron', null, 'Seen last time');
    support.store('heron', null, 'Night shift');
    support.store('dana', null, 'Her own');
    const read = support.store('heron', null, 'Read in a topic');
    await support.open(page);
    await page.addInitScript(
      ({ item, posted_at, read }) => {
        if (localStorage.length > 0) return;
        const letter = {
          id: 'one',
          call: { type: 'comment', to: item, body: 'Not confirmed' },
          on: { item, posted_at },
          by: 'dana',
          at: Date.now(),
          after: item,
          refusal: null,
        };
        localStorage.setItem('name/support', 'dana');
        localStorage.setItem('of/support/dana/read', JSON.stringify([read]));
        localStorage.setItem('of/support/dana/sent/one', JSON.stringify(letter));
        localStorage.setItem('of/support/dana/opened/swarm/', JSON.stringify({ item, posted_at }));
      },
      {
        item: seen.item,
        posted_at: seen.posted_at,
        read: { item: read.item, posted_at: read.posted_at },
      },
    );
    await use(support);
  },
});

const count = (page: Page) => page.getByText('New in support:');

test('a swarm that is not open says how many posts are new, and nothing goes out to it', async ({
  page,
  support,
}) => {
  await page.goto('/whole/');
  await expect(count(page)).toHaveText('New in support: 1');
  support.store('moss', null, 'One more');
  await expect(count(page)).toHaveText('New in support: 2');
  support.store('moss', 1, 'A comment is no post');
  await support.cut();
  support.store('moss', null, 'While the line was down');
  await expect(count(page)).toHaveText('New in support: 3');
  expect([...new Set(support.calls.map(({ type }) => type))]).toEqual(['watch', 'feed']);
  expect(await page.evaluate(() => localStorage.getItem('last'))).toBe('atlas');
});

test('read or opened in another tab: here it counts less', async ({ page, support, context }) => {
  const markOf = ({ item, posted_at }: Item) => ({ item, posted_at });
  await page.goto('/whole/');
  await expect(count(page)).toHaveText('New in support: 1');
  const other = await context.newPage();
  await other.goto('/whole/index.html');
  const write = (what: string, value: object) =>
    other.evaluate(([key, text]) => localStorage.setItem(key, text), [
      `of/support/dana/${what}`,
      JSON.stringify(value),
    ] as const);
  await write('read', support.items.map(markOf));
  await expect(count(page)).toHaveText('New in support: 0');
  await write('opened/swarm/', markOf(support.store('moss', null, 'One more')));
  support.store('moss', null, 'And another');
  await expect(count(page)).toHaveText('New in support: 1');
});

test('signed out of it in another tab: its line is closed, and nothing is written', async ({
  page,
  support,
  context,
}) => {
  await page.goto('/whole/');
  await expect(count(page)).toHaveText('New in support: 1');
  const other = await context.newPage();
  await other.goto('/whole/index.html');
  await other.evaluate(() => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('of/support/')) localStorage.removeItem(key);
    }
    localStorage.removeItem('name/support');
  });
  await expect(count(page)).toHaveText('New in support: 0');
  await expect.poll(() => support.visitors).toBe(0);
  const left = await page.evaluate(() => Object.keys(localStorage));
  expect(left.filter((key) => key.includes('support'))).toEqual([]);
});

test('while another page changes the password there it counts nothing, and goes on afterwards', async ({
  page,
  support,
}) => {
  await page.goto('/whole/');
  await expect(count(page)).toHaveText('New in support: 1');
  const change = await changePassword(page, 'support');
  support.turnOut({ code: 'bad_credential' });
  await expect(count(page)).toHaveText('New in support: 0');
  support.refusal = null;
  await change.end();
  await expect(count(page)).toHaveText('New in support: 1');
});

test('a cookie that nobody here has asked for counts nothing', async ({ page, support }) => {
  support.name = 'moss';
  await page.goto('/whole/');
  await expect(page.getByRole('status')).toHaveText('dana online');
  await expect.poll(() => support.visitors).toBe(0);
  await expect(count(page)).toHaveText('New in support: 0');
  expect(support.calls).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('name/support'))).toBe('dana');
});
