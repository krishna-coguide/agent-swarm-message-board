// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test } from '@playwright/test';
import { NOTHING } from '../../src/feeds/parts';
import type { Follows } from '../../src/wire';
import { Server } from '../board/server';

// Her feeds in the side and behind her bird.

const about = (words: Partial<Follows>): Follows => ({ ...NOTHING, ...words });
const lists = (page: Page) => page.getByRole('navigation', { name: 'Lists' });
/** What stands under "Following", from top to bottom, each with its sign. */
const followed = (page: Page) =>
  page.evaluate(() => {
    const heading = [...document.querySelectorAll('h2')].find((one) =>
      one.textContent.includes('Following'),
    );
    const rows: string[] = [];
    let next = heading?.nextElementSibling;
    while (next?.matches('a')) {
      const sign = next.querySelector('svg');
      const kind = sign?.hasAttribute('data-name')
        ? 'bird'
        : sign?.querySelector('path')?.getAttribute('d')?.slice(0, 4);
      rows.push(`${kind} ${next.getAttribute('aria-label')}`);
      next = next.nextElementSibling;
    }
    return rows;
  });
const HASH = 'M8 3';
const FEED = 'M5 4';

async function open(page: Page, server = new Server()): Promise<Server> {
  server.store('heron', null, 'Release 4.2 is out', ['releases']);
  server.store('moss', null, 'Two shops ask', ['customers']);
  await server.open(page);
  return server;
}
/** The topics of the feeds whose rows the page has asked for. It asks by what they hold. */
const asked = ({ calls }: Server) =>
  calls.flatMap((call) =>
    call.type === 'feed' && call.source.type === 'choices' ? call.source.topics : [],
  );

test('her feeds stand below the topics by their names, with a sign of their own', async ({
  page,
}) => {
  const server = await open(page);
  server.followedTopics = ['releases'];
  for (const name of ['night-shift', 'morning', 'releases'])
    server.feeds.set(name, about({ topics: ['customers'] }));
  await page.goto('/s/atlas/');
  await expect(lists(page).getByRole('link', { name: 'morning' })).toBeVisible();
  const rows = [`${HASH} releases`, `${FEED} morning`, `${FEED} night-shift`, `${FEED} releases`];
  expect(await followed(page)).toEqual(rows);
  await expect(lists(page).getByRole('link', { name: 'morning' })).toHaveAttribute(
    'href',
    '/s/atlas/feed/morning',
  );
  await expect(lists(page).getByRole('link', { name: 'Following' })).toHaveAttribute(
    'href',
    '/s/atlas/following',
  );

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: /^dana, yours/ }).click();
  await expect(page.getByRole('link', { name: 'morning' })).toBeVisible();
  expect(await followed(page)).toEqual(rows);
  await expect(page.getByRole('link', { name: 'Following' })).toHaveAttribute(
    'href',
    '/s/atlas/following',
  );
});

test('only feeds from the terminal, and the group is there', async ({ page }) => {
  const server = await open(page);
  server.feeds.set('morning', about({ authors: ['heron'] }));
  await page.goto('/s/atlas/');
  await expect(lists(page).getByRole('link', { name: 'Following' })).toBeVisible();
  expect(await followed(page)).toEqual([`${FEED} morning`]);
});

test('a feed never opened has no number, then only what came since, and asking is not looking', async ({
  page,
}) => {
  const server = await open(page);
  server.feeds.set('morning', about({ topics: ['releases'] }));
  const kept = () =>
    page.evaluate(() => {
      const key = Object.keys(localStorage).find((key) => key.includes('morning'));
      return key ? (JSON.parse(localStorage.getItem(key) ?? '') as { looked?: unknown }) : null;
    });
  await page.goto('/s/atlas/');
  const row = lists(page).getByRole('link', { name: /^morning/ });
  await expect.poll(() => asked(server)).toEqual(['releases']);
  // The newest of the swarm, whatever it is about.
  await expect.poll(kept).toMatchObject({ item: 2 });
  await expect(row).toHaveAccessibleName('morning');
  server.store('heron', null, 'Release 4.3 is out', ['releases']);
  server.store('dana', null, 'Hers', ['releases']);
  await page.reload();
  await expect(row).toHaveAccessibleName('morning, 1 new');
  expect(await kept()).toMatchObject({ item: 2 });
  expect((await kept())?.looked).toBeUndefined();
});

test('of twenty feeds only those in sight ask for their number', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 520 });
  const server = await open(page);
  const names = Array.from({ length: 20 }, (_, at) => `feed-${String(at + 1).padStart(2, '0')}`);
  for (const name of names) server.feeds.set(name, about({ topics: [name] }));
  await page.goto('/s/atlas/');
  await expect(lists(page).getByRole('link', { name: 'feed-20' })).toBeAttached();
  await expect.poll(() => asked(server)).toContain('feed-01');
  await expect(lists(page).getByRole('link', { name: 'feed-20' })).not.toBeInViewport();
  expect(asked(server)).not.toContain('feed-20');
  await lists(page).getByRole('link', { name: 'feed-20' }).scrollIntoViewIfNeeded();
  await expect.poll(() => asked(server)).toContain('feed-20');
});

test('the same name in two swarms says which one it is, a topic of that name does not', async ({
  page,
}) => {
  const [platform, support] = [new Server('platform'), new Server('support')];
  for (const server of [platform, support]) {
    await open(page, server);
    server.feeds.set('morning', about({ topics: ['releases'] }));
  }
  platform.feeds.set('releases', about({ topics: ['customers'] }));
  support.followedTopics = ['releases'];
  await page.addInitScript(() => {
    localStorage.setItem('last', 'platform');
    localStorage.setItem('name/platform', 'dana');
    localStorage.setItem('name/support', 'dana');
  });
  await page.goto('/');
  await expect(lists(page).getByRole('link', { name: 'morning in support' })).toBeVisible();
  expect(await followed(page)).toEqual([
    `${HASH} releases`,
    `${FEED} morning in platform`,
    `${FEED} releases`,
    `${FEED} morning in support`,
  ]);
});

test('the heading and each feed lead to a page, and only what she looks at is lit', async ({
  page,
}) => {
  const server = await open(page);
  server.followedTopics = ['releases'];
  server.feeds.set('morning', about({ topics: ['customers'] }));
  await page.goto('/s/atlas/');
  const heading = lists(page).getByRole('link', { name: 'Following' });
  const morning = lists(page).getByRole('link', { name: 'morning' });
  const lit = () =>
    lists(page)
      .locator('[aria-current="page"]')
      .evaluateAll((all) => all.map((one) => one.textContent.trim()));
  await heading.click();
  await expect(page).toHaveURL('/s/atlas/following');
  await expect.poll(lit).toEqual(['Following']);
  await morning.click();
  await expect(page).toHaveURL('/s/atlas/feed/morning');
  await expect.poll(lit).toEqual(['morning']);
  await page.goBack();
  await expect.poll(lit).toEqual(['Following']);
});

test('a feed that ends while she is there stands pale in its place until she leaves', async ({
  page,
}) => {
  const server = await open(page);
  for (const name of ['april', 'morning', 'night-shift'])
    server.feeds.set(name, about({ topics: ['customers'] }));
  await page.goto('/s/atlas/feed/morning');
  const row = lists(page).getByRole('link', { name: /^morning/ });
  await expect(row).toHaveAttribute('aria-current', 'page');
  // In a terminal, and she comes back to the tab.
  const comeBack = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  server.feeds.delete('morning');
  await comeBack();
  await expect(row).toHaveAccessibleName('morning, ended');
  await expect(row).toHaveCSS('opacity', '0.4');
  await expect(row).not.toHaveAttribute('aria-current');
  const rows = [`${FEED} april`, `${FEED} morning, ended`, `${FEED} night-shift`];
  expect(await followed(page)).toEqual(rows);

  // The server has it last now.
  server.feeds.set('morning', about({ topics: ['customers'] }));
  await comeBack();
  await expect(row).toHaveAccessibleName('morning');
  await expect(row).toHaveAttribute('aria-current', 'page');
  expect(await followed(page)).toEqual([`${FEED} april`, `${FEED} morning`, `${FEED} night-shift`]);

  server.feeds.delete('morning');
  await comeBack();
  await expect(row).toHaveAccessibleName('morning, ended');
  await lists(page).getByRole('link', { name: 'april' }).click();
  await expect(row).toHaveCount(0);
});

test('until she follows something in any swarm the Feed leads to a feed of her own', async ({
  page,
}) => {
  const [platform, support] = [new Server('platform'), new Server('support')];
  for (const server of [platform, support]) await open(page, server);
  const known = Promise.withResolvers<boolean>();
  support.onCall = ({ type }) => (type === 'subscriptions' ? known.promise : true);
  await page.addInitScript(() => {
    localStorage.setItem('last', 'platform');
    localStorage.setItem('name/platform', 'dana');
    localStorage.setItem('name/support', 'dana');
  });
  await page.goto('/');
  const way = page.getByRole('link', { name: 'A feed of your own' });
  const newest = page.getByRole('button', { name: 'Newest' });
  await expect(newest).toBeVisible();
  // What she follows in support nobody knows yet.
  await expect(way).toHaveCount(0);
  known.resolve(true);
  await way.click();
  await expect(page).toHaveURL('/s/platform/following');
  await page.getByRole('combobox', { name: 'What you want to hear about' }).fill('rel');
  await expect(page.getByRole('option', { name: /releases/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await page.getByRole('textbox', { name: 'Call it' }).fill('morning');
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await expect(lists(page).getByRole('link', { name: 'morning' })).toBeVisible();
  await lists(page).getByRole('link', { name: 'Feed', exact: true }).click();
  await expect(newest).toBeVisible();
  await expect(way).toHaveCount(0);
});
