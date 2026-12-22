import { expect, type Page, test } from '@playwright/test';
import { Server } from '../board/server';

const TEN = { code: 'over_limit', limit: 'connections', seconds: 45 } as const;

const door = (page: Page) =>
  page.getByRole('heading', { name: 'This swarm is open ten times as dana.' });
const feed = (page: Page) => page.getByRole('heading', { name: 'Feed', exact: true });

async function open(page: Page): Promise<Server> {
  const server = new Server();
  server.store('heron', null, 'Refunds fail');
  server.store('heron', null, 'Night shift');
  await server.open(page);
  await page.clock.install();
  await page.addInitScript(() => localStorage.setItem('name/atlas', 'dana'));
  return server;
}

test('ten are open under her name: it says so at once, and opens by itself when one closes', async ({
  page,
}) => {
  const server = await open(page);
  server.refusal = TEN;
  await page.goto('/s/atlas/');
  await expect(door(page)).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Close one and I let you in.');
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await page.clock.runFor(12_000);
  await expect(door(page)).toBeVisible();
  server.refusal = null;
  await page.clock.runFor(5_000);
  await expect.poll(() => server.visitors).toBe(1);
  await page.clock.runFor(1_000);
  await expect(feed(page)).toBeVisible();
  await expect(door(page)).toHaveCount(0);
});

test('a window that is loaded stays as it is when its line finds no room any more', async ({
  page,
}) => {
  const server = await open(page);
  await page.goto('/s/atlas/');
  await expect(feed(page)).toBeVisible();
  server.refusal = TEN;
  await server.cut();
  await page.clock.runFor(10_000);
  await expect(feed(page)).toBeVisible();
  await expect(door(page)).toHaveCount(0);
  server.refusal = null;
  await page.clock.runFor(5_000);
  await expect.poll(() => server.visitors).toBe(1);
});
