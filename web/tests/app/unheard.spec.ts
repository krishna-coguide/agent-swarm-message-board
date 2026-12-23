// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import type { Server } from '../board/server';
import { post, press, T, test, waitOnce } from '../board/swarms';
import { later } from '../press';

const CLOSED = { code: 'swarm_closed' } as const;
const NEW_KEY = { code: 'key_changed' } as const;

const list = (page: Page) => page.locator('section.list');
const open = (page: Page) => page.getByRole('region', { name: 'Open post' });
const title = (page: Page) => open(page).getByRole('heading', { level: 1 });
const row = (page: Page, name: string | RegExp) => list(page).getByRole('link', { name });
const words = (page: Page) => row(page, /^support is closed. I kept what you had begun/);
const reply = (page: Page) => page.getByRole('textbox', { name: /^Reply/ });
const votes = ({ calls }: Server) => calls.filter(({ type }) => type === 'vote').length;
/** Another tab of hers, without the page. */
async function another(page: Page): Promise<Page> {
  const other = await page.context().newPage();
  await other.route('**/other', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await other.goto('/other');
  return other;
}
const keep = (page: Page, key: string, title: string) =>
  page.evaluate(
    ([key, title]) => {
      const text = { title, body: '', topics: [], new_topics: [], changedAt: 1 };
      localStorage.setItem(key, JSON.stringify(text));
    },
    [key, title] as const,
  );

test.beforeEach(async ({ page, swarms: { platform, support } }) => {
  await page.route('**/sign-out', (route) => route.fulfill({ status: 204 }));
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Promises', T + 10);
});

test('it closes while she writes there: her next letters do nothing, and the row brings back what she had begun', async ({
  page,
  swarms: { platform, support },
}) => {
  await page.goto('/?in=support&item=1');
  await reply(page).pressSequentially('I can c');
  support.turnOut(CLOSED);
  await expect(words(page)).toBeVisible();
  await page.keyboard.type('u');
  await expect(row(page, /^Promises/)).toHaveCount(0);
  await expect(title(page)).toHaveCount(0);
  expect(votes(platform)).toBe(0);
  await words(page).click();
  await expect(page).toHaveURL('/?in=support');
  await expect(open(page).getByRole('article')).toContainText('I can c');
  await expect(words(page)).toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('j');
  await expect(title(page)).toHaveText('Refunds fail');
  await page.keyboard.press('k');
  await expect(page).toHaveURL('/?in=support');
  await expect(open(page).getByRole('article')).toBeVisible();
});

test('her words go in another tab while they are open: nothing takes their place', async ({
  page,
  swarms: { support },
}) => {
  support.refusal = CLOSED;
  const other = await another(page);
  await page.goto('/');
  await expect(title(page)).toHaveText('Refunds fail');
  await keep(other, 'of/support/dana/draft/new', 'Hours');
  await words(page).click();
  await expect(open(page).getByRole('article')).toContainText('Hours');
  await other.evaluate(() => localStorage.removeItem('of/support/dana/draft/new'));
  await expect(list(page).getByText('support is closed')).toBeVisible();
  await expect(words(page)).toHaveCount(0);
  await expect(open(page)).toBeEmpty();
  await expect(page).toHaveURL('/?in=support');
});

test('signed out of a closed swarm by the sheet: only its words go, and she stays with nothing open', async ({
  page,
  swarms: { platform, support },
}) => {
  const kept = () =>
    page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes('/draft/')));
  await page.goto('/');
  await expect(row(page, /^Promises/)).toBeVisible();
  await keep(page, 'of/support/dana/draft/new', 'Hours');
  await keep(page, 'of/platform/dana/draft/new', 'Night shift');
  support.turnOut(CLOSED);
  await words(page).click();
  await press(page, 'Sign out of support');
  await expect(open(page)).toContainText('You need your password to return to support as dana.');
  await later(page);
  await press(page, 'Stay');
  await expect(open(page).getByRole('article')).toContainText('Hours');
  expect(await kept()).toHaveLength(2);
  await later(page);
  await press(page, 'Sign out of support');
  await later(page);
  await press(page, 'Sign out');
  await expect(list(page)).not.toContainText('support');
  await expect(page.getByRole('link', { name: /^support/ })).toHaveCount(0);
  expect(await kept()).toEqual(['of/platform/dana/draft/new']);
  await expect(open(page)).toBeEmpty();
  await page.keyboard.type('u');
  expect(votes(platform)).toBe(0);
  await expect(page).toHaveURL('/?in=support');
});

test('support lets her in again while her words are open: she stays, and nothing opens', async ({
  page,
  swarms: { support },
}) => {
  await page.goto('/');
  await expect(row(page, /^Promises/)).toBeVisible();
  await keep(page, 'of/support/dana/draft/new', 'Hours');
  support.turnOut(CLOSED);
  await words(page).click();
  await expect(open(page).getByRole('article')).toBeVisible();
  support.refusal = null;
  await (
    await another(page)
  ).evaluate(() => {
    localStorage.removeItem('name/support');
    localStorage.setItem('name/support', 'dana');
  });
  await expect(page.getByRole('link', { name: 'support', exact: true })).toBeVisible();
  await expect(words(page)).toHaveCount(0);
  await expect(open(page)).toBeEmpty();
  await expect(page).toHaveURL('/?in=support');
});

test('the address of her words in a swarm that is not closed leads into it, once that is known', async ({
  page,
  swarms: { support },
}) => {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  support.onHello = () => promise;
  await page.goto('/');
  await page.goto('/?in=support');
  await expect(async () => {
    await waitOnce(page);
    await expect(row(page, /^Refunds fail/)).toBeVisible({ timeout: 100 });
  }).toPass();
  await expect(open(page)).toBeEmpty();
  resolve(true);
  await expect(page).toHaveURL('/s/support/');
  await page.goBack();
  await expect(page).toHaveURL('/');
});

test('the key changes while a post of it is open: only the row is left, and it leads to the field for the key', async ({
  page,
  swarms: { support },
}) => {
  await page.goto('/?in=support&item=1');
  await expect(title(page)).toHaveText('Promises');
  support.turnOut(NEW_KEY);
  await expect(list(page).getByText('support has a new key. I kept your seat')).toBeVisible();
  await expect(page.getByText('Promises')).toHaveCount(0);
  await expect(title(page)).toHaveCount(0);
  await page.getByRole('link', { name: 'Go in to support' }).click();
  await expect(page.getByLabel('The new key')).toBeVisible();
});

test('the first swarm of the side refuses her from the start: its row stands first, and the first post is open', async ({
  page,
  swarms: { platform, support },
}) => {
  support.followedTopics = ['release'];
  await page.goto('/');
  await expect(row(page, /^Promises/)).toBeVisible();
  // Only what has come since stands in the group of the row.
  post(support, 'mail-desk', 'Hours', T + 20);
  platform.refusal = NEW_KEY;
  await page.reload();
  await expect(title(page)).toHaveText('Hours');
  await expect(row(page, /^Hours/)).toHaveAttribute('aria-current', 'true');
  await expect(list(page)).toContainText(/each swarm.*platform has a new key.*Hours.*Newest/s);
});

test('it refuses her since yesterday: its row stands last, and another day begins once she was let in', async ({
  page,
  swarms: { platform, support },
}) => {
  const since = () => page.evaluate(() => localStorage.getItem('of/platform/dana/refused'));
  support.followedTopics = ['release'];
  platform.refusal = NEW_KEY;
  await page.goto('/');
  await expect(list(page)).toContainText('platform has a new key');
  const first = await since();
  expect(first).not.toBeNull();

  // A post that she has read stands under "Newest" the next time.
  post(support, 'mail-desk', 'Hours', T + 20);
  await page.clock.setSystemTime('2026-12-23T08:00:00Z');
  await page.reload();
  await expect(list(page)).toContainText(/each swarm.*Hours.*platform has a new key.*Newest/s);
  expect(await since()).toBe(first);

  post(support, 'mail-desk', 'Shifts', T + 30);
  platform.refusal = null;
  await page.reload();
  await expect(row(page, /^Refunds fail/)).toBeVisible();
  expect(await since()).toBeNull();

  // Refused after midnight, with a list made before it.
  await page.clock.setSystemTime('2026-12-24T08:00:00Z');
  platform.turnOut(NEW_KEY);
  await expect(list(page)).toContainText(/each swarm.*platform has a new key.*Shifts.*Newest/s);
});

test('all refuse her: the rows stand there, each with its way', async ({
  page,
  swarms: { platform, support },
}) => {
  [platform.refusal, support.refusal] = [NEW_KEY, CLOSED];
  await page.goto('/');
  await expect(list(page).getByRole('heading', { name: 'From each swarm' })).toBeVisible();
  await expect(list(page)).toContainText(/platform has a new key.*support is closed/s);
  await expect(list(page).getByRole('status', { name: 'Loading' })).toHaveCount(0);
  await page.goto('/?words=refund');
  await expect(list(page).getByText("platform and support weren't searched")).toBeVisible();
  await expect(list(page)).not.toContainText('connection');
});

test('all are open as often as may be: no list comes, and the rows say why', async ({
  page,
  swarms,
}) => {
  for (const server of Object.values(swarms))
    server.refusal = { code: 'over_limit', limit: 'connections', seconds: 45 };
  await page.goto('/');
  await expect(list(page)).toContainText(/platform is open ten times.*support is open ten times/s);
  await expect(list(page).getByRole('status', { name: 'Loading' })).toHaveCount(0);
});

test('one refuses her and the other cannot be reached: the head says that, and only the first has a row', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.refusal = NEW_KEY;
  support.onHello = () => false;
  await page.goto('/');
  await expect(list(page).getByText(/^No connection since/)).toBeVisible();
  await expect(list(page).getByText('platform has a new key')).toBeVisible();
  await expect(list(page)).not.toContainText("can't be reached");
});

test('the last list is made while one is dropped: its row stands right above its own post', async ({
  page,
  swarms: { platform, support },
}) => {
  await page.addInitScript(() => {
    for (const swarm of ['platform', 'support'])
      localStorage.setItem(`of/${swarm}/dana/opened/swarm/`, '{"item":0,"posted_at":0}');
  });
  for (const { items } of [platform, support]) if (items[0]) items[0].votes.up = 1;
  await page.goto('/');
  await expect(row(page, /^Promises/)).toBeVisible();
  await support.cut();
  await expect(page.getByRole('link', { name: 'support, no connection' })).toBeVisible();
  await expect(list(page)).not.toContainText("can't be reached");
  post(platform, 'heron', 'Night shift', T + 20);
  await press(page, '1 new');
  await expect(list(page)).toContainText(/support can't be reached.*Promises/s);
  await waitOnce(page);
  await expect(list(page)).not.toContainText("can't be reached");
});
