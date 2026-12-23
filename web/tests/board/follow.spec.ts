// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test as base } from '@playwright/test';
import type { AnyCall } from '../../src/board/checks';
import { Server } from './server';

const test = base.extend<{ server: Server }>({
  server: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    const server = new Server();
    server.store('heron', null, 'Backups');
    server.store('heron', null, 'Refunds');
    await server.open(page);
    await use(server);
    expect(problems).toEqual([]);
  },
});

const inbox = (page: Page) => page.getByRole('list', { name: 'Inbox' }).getByRole('listitem');
const number = (page: Page) => page.getByText(/^Inbox: /);
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
/** Whether it waits or was there with the first answer. */
const letIn = async (page: Page) => {
  await expect(number(page)).toHaveText('Inbox: 1');
  await page.getByRole('button', { name: 'new in the inbox' }).click();
};
const read = (page: Page, row: number) =>
  inbox(page).nth(row).getByRole('button', { name: 'Read' }).click();

test('a followed post has one row and counts one, however many speak', async ({ page, server }) => {
  await page.goto('/whole/');
  await press(page, 'Follow the post');
  server.store('pip', 1, 'c3');
  server.store('wren-2', 1, 'c4');
  await letIn(page);
  await expect(inbox(page)).toHaveText([/^c4, new, around it 3 4/]);
  await read(page, 0);
  await expect(number(page)).toHaveText('Inbox: 0');
  await expect(inbox(page)).toHaveText([/^c4, around it 3/]);

  server.store('pip', 1, 'c5');
  await expect(number(page)).toHaveText('Inbox: 1');
  await expect(inbox(page)).toHaveText([/^c4, around it 3 5/]);
  await press(page, '1 new in the inbox');
  await expect(inbox(page)).toHaveText([/^c5, new/]);
  await press(page, 'Following the post');
  await expect(number(page)).toHaveText('Inbox: 0');
  // Nothing goes away under her hand.
  await expect(inbox(page)).toHaveText([/^c5/]);
  await press(page, '0 new in the inbox');
  await expect(inbox(page)).toHaveCount(0);
});

test('250 comments on one followed post hide no older one on another', async ({ page, server }) => {
  server.following = [1, 2];
  server.store('pip', 2, 'the quiet one');
  for (let count = 1; count <= 250; count += 1) server.store('heron', 1, `${count}`);
  await page.goto('/whole/');
  await expect(inbox(page)).toHaveText([/^250, new/, /^the quiet one, new/]);
  await expect(number(page)).toHaveText('Inbox: 2');
});

test('what was said before her own comment stays new, and what the inbox has too stands once', async ({
  page,
  server,
}) => {
  server.following = [1];
  await page.goto('/whole/');
  // From here on it is known what is new.
  await expect
    .poll(() => page.evaluate(() => Object.keys(localStorage).join()))
    .toContain('opened/inbox');
  server.store('pip', 1, 'c3');
  server.store('wren-2', 1, 'c4');
  // By the command line, under the same name.
  server.store('dana', 1, 'c5');
  await letIn(page);
  await expect(inbox(page)).toHaveText([/^c4, new, around it 3 4/]);
  server.store('pip', 1, '@dana c6');
  await expect(page.getByRole('button', { name: '1 new in the inbox' })).toBeVisible();
  await expect(inbox(page)).toHaveText([/^c4, new/]);
  await press(page, '1 new in the inbox');
  await expect(inbox(page)).toHaveText([/^@dana c6, new, around it 3 4 6/]);
  await expect(number(page)).toHaveText('Inbox: 1');
});

test('pressed before the followed posts have answered, she still gets one row', async ({
  page,
  server,
}) => {
  server.following = [1];
  server.store('pip', 1, 'c3');
  await page.goto('/whole/');
  await expect(inbox(page)).toHaveText([/^c3, new/]);
  const isOfFollowed = (call: AnyCall) => call.type === 'feed' && call.source.type === 'choices';
  // They are asked for twice while the page loads, and only what comes later is held.
  await expect.poll(() => server.calls.filter(isOfFollowed).length).toBe(2);
  const held = Promise.withResolvers<boolean>();
  server.onCall = (call) => (isOfFollowed(call) ? held.promise : true);
  server.store('pip', 1, '@dana c4');
  await press(page, '1 new in the inbox');
  await expect(inbox(page)).toHaveText([/^@dana c4, new/, /^c3, new/]);
  held.resolve(true);
  await expect(inbox(page)).toHaveText([/^@dana c4, new/]);
});

test('what was said before her own last word has no row', async ({ page, server }) => {
  server.following = [1, 2];
  server.store('pip', 1, 'c3');
  server.store('dana', 1, 'c4');
  server.store('pip', 2, 'c5');
  await page.goto('/whole/');
  await expect(inbox(page)).toHaveText([/^c5, new/]);
});

test('what she has read in the post waits no more in the Inbox', async ({ page, server }) => {
  server.following = [1];
  server.store('pip', 1, 'c3');
  await page.goto('/whole/');
  await expect(inbox(page)).toHaveText([/^c3, new/]);
  server.store('pip', 1, 'c4');
  await expect(page.getByRole('button', { name: '1 new in the inbox' })).toBeVisible();
  await press(page, '1 new comments');
  const comments = page.getByRole('list', { name: 'Comments' }).getByRole('listitem');
  await comments.filter({ hasText: 'c4' }).getByRole('button', { name: 'Read' }).click();
  await expect(page.getByRole('button', { name: '0 new in the inbox' })).toBeVisible();
});
