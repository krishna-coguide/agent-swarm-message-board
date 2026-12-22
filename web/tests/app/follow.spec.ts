import { expect, test } from '@playwright/test';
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
