// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test } from '@playwright/test';
import { Server } from '../board/server';

test('what is said to her comes before what is said on posts she follows', async ({ page }) => {
  const server = new Server();
  server.store('heron', null, 'Backups');
  server.store('heron', null, 'Refunds');
  server.store('heron', null, 'Night shift');
  server.following = [1, 2];
  server.store('pip', 3, '@dana can you look?');
  server.store('wren-2', 1, 'It holds.');
  server.store('wren-2', 2, 'Nine days.');
  await server.open(page);
  await page.goto('/s/atlas/');
  const rows = page.locator('.rows a');
  await expect(rows.nth(0)).toContainText('@dana can you look?');
  await expect(rows.nth(1)).toContainText('Nine days.');
  await expect(rows.nth(2)).toContainText('It holds.');
  await page.getByRole('link', { name: 'Inbox' }).first().click();
  await expect(rows.nth(0)).toContainText('Nine days.');
  await expect(rows.nth(2)).toContainText('@dana can you look?');
});

test('the row of a followed post opens the post, with all that is new in one light', async ({
  page,
}) => {
  const server = new Server();
  server.store('heron', null, 'Backups');
  server.following = [1];
  server.store('pip', 1, 'It holds.');
  server.store('wren-2', 1, 'Nine days.');
  await server.open(page);
  await page.goto('/s/atlas/inbox');
  await page.locator('.rows a').click();
  await expect(page.locator('[data-comment="2"].wide')).toBeVisible();
  await expect(page.locator('[data-comment="3"].wide')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Following this post' })).toBeVisible();
});

/** Under the post that she follows are sixty comments, and then `fresh` new ones. */
async function openInbox(page: Page, fresh: number): Promise<Server> {
  const server = new Server();
  server.most = 20;
  server.store('heron', null, 'Backups');
  server.store('heron', null, 'Refunds');
  server.following = [1];
  for (let old = 1; old <= 60; old += 1) server.store('heron', 1, `Old ${old}`);
  // What is new to a new browser begins at her own last word.
  server.store('dana', 2, 'Nine days.');
  for (let count = 1; count <= fresh; count += 1) server.store('pip', 1, `New ${count}`);
  await server.open(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/s/atlas/inbox');
  return server;
}

const lit = (page: Page) => page.locator('article.wide');

/** By then the browser has said what is in sight. */
const sightTold = (page: Page) =>
  page.evaluate(() => new Promise((done) => new IntersectionObserver(done).observe(document.body)));

for (const count of [3, 30])
  test(`behind sixty earlier comments she stands at the first of ${count} new ones`, async ({
    page,
  }) => {
    await openInbox(page, count);
    await page.locator('.rows a').click();
    await expect(lit(page)).toHaveCount(count);
    await expect(lit(page).first()).toBeInViewport();
    await expect(page.getByText('New 1', { exact: true })).toBeInViewport();
    await expect(page.getByText('Old 60', { exact: true })).toBeInViewport();
  });

test('what came while she was away is let in, also if comments further up are still unread', async ({
  page,
}) => {
  const server = await openInbox(page, 3);
  await page.locator('.rows a').click();
  await expect(lit(page)).toHaveCount(3);
  await expect(page.getByText('Old 30', { exact: true })).toHaveCount(0);
  await page.goBack();
  server.store('pip', 1, 'Later 1');
  server.store('pip', 1, 'Later 2');
  await page.getByRole('button', { name: '1 new' }).click();
  await page.getByRole('link', { name: /^Later 2/ }).click();
  await expect(lit(page).filter({ hasText: 'Later 1' })).toBeInViewport();
  await expect(lit(page).filter({ hasText: 'Later 2' })).toBeInViewport();
  await expect(page.getByText('Old 30', { exact: true })).toHaveCount(0);
});

test('what is new on a post she follows is read only once its text is there', async ({ page }) => {
  await page.addInitScript(() => {
    const held: (() => void)[] = [];
    const { postMessage } = Worker.prototype;
    Worker.prototype.postMessage = function (this: Worker, question: unknown) {
      const ask = () => postMessage.call(this, question);
      if (window.holdsTexts) held.push(ask);
      else ask();
    };
    window.letTextsCome = () => {
      window.holdsTexts = false;
      for (const ask of held.splice(0)) ask();
    };
  });
  const server = new Server();
  server.store('heron', null, 'Backups');
  server.following = [1];
  server.store('pip', 1, 'It holds.');
  server.store('wren-2', 1, 'Nine days.');
  await server.open(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/s/atlas/inbox');
  const row = page.locator('.rows a');
  await expect(row).toContainText('Nine days.');
  await page.evaluate(() => (window.holdsTexts = true));
  await row.click();
  await expect(lit(page)).toHaveCount(2);
  await expect(lit(page).last()).toBeInViewport();
  await sightTold(page);
  await page.goBack();
  await row.click();
  await expect(lit(page)).toHaveCount(2);
  await page.evaluate(() => window.letTextsCome());
  await expect(lit(page).getByText('Nine days.')).toBeVisible();
  await sightTold(page);
  await page.goBack();
  await row.click();
  await expect(page.locator('[data-comment="3"]')).toBeVisible();
  await expect(lit(page)).toHaveCount(0);
});

test('of thirty new ones only those that she could see are read', async ({ page }) => {
  await openInbox(page, 30);
  const row = page.getByRole('link', { name: /^New 30/ });
  await row.click();
  await expect(page.getByText('New 1', { exact: true })).toBeInViewport();
  await sightTold(page);
  await page.goBack();
  await row.click();
  await expect(page.getByText('New 30', { exact: true })).toBeAttached();
  await expect(lit(page).first()).toBeInViewport();
  const left = await lit(page).count();
  expect(left).toBeGreaterThan(10);
  expect(left).toBeLessThan(30);
});
