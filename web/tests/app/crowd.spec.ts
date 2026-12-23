// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test } from '@playwright/test';
import { NOW, Server } from '../board/server';

const TEN = { code: 'over_limit', limit: 'connections', seconds: 45 } as const;

const door = (page: Page) =>
  page.getByRole('heading', { name: 'This swarm is open ten times as dana.' });
const feed = (page: Page) => page.getByRole('heading', { name: 'Feed', exact: true });

async function open(page: Page): Promise<Server> {
  const server = new Server();
  server.store('heron', null, 'Refunds fail');
  server.store('heron', null, 'Night shift');
  await server.open(page);
  await page.clock.install({ time: NOW });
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

test('files wait while ten are open, and go on when one closes', async ({ page }) => {
  const server = await open(page);
  await page.goto('/s/atlas/?item=1');
  const reply = page.getByRole('textbox', { name: /^Reply/ });
  await reply.fill('See here');
  // Only the line of the files is new.
  server.refusal = TEN;
  const add = (name: string) =>
    page
      .locator('input[type=file]')
      .setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(name) });
  await add('one.txt');
  const says = (text: string) =>
    expect(page.getByRole('status').filter({ hasText: 'atlas' })).toHaveText(
      `atlas is open ten times as dana. ${text} as soon as one is closed.`,
    );
  await says('The file goes on');
  await expect(page.getByRole('button', { name: 'Reply', exact: true })).toBeDisabled();
  // Without it she can post, whatever its line still waits for.
  await page.getByRole('button', { name: 'Take out one.txt' }).click();
  await expect(page.getByText('atlas is open')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reply', exact: true })).toBeEnabled();
  await add('two.txt');
  await says('The file goes on');
  await add('three.txt');
  await says('The files go on');
  server.refusal = null;
  await page.clock.runFor(5_000);
  await expect(page.getByRole('button', { name: 'Reply', exact: true })).toBeEnabled();
  await expect(page.getByText('atlas is open')).toHaveCount(0);
});

test('her password is another one and ten are open: a tab that waited finds its place, not the door', async ({
  page,
}) => {
  const server = await open(page);
  await page.goto('/s/atlas/');
  await page.getByRole('link', { name: /Refunds fail/ }).click();
  const title = page.getByRole('heading', { name: 'Refunds fail' });
  await expect(title).toBeVisible();
  server.turnOut({ code: 'bad_credential' });
  server.refusal = TEN;
  await expect(door(page)).toBeVisible();
  await expect(title).toHaveCount(0);
  await expect(page.getByRole('textbox')).toHaveCount(0);
  server.refusal = null;
  await page.clock.runFor(5_000);
  await expect.poll(() => server.visitors).toBe(1);
  await page.clock.runFor(1_000);
  await expect(title).toBeVisible();
});

test('ten are open and her password was not saved: she is asked once there is room', async ({
  page,
}) => {
  const server = await open(page);
  await page.addInitScript(() => localStorage.setItem('of/atlas/dana/unsaved', ''));
  server.refusal = TEN;
  await page.goto('/s/atlas/');
  await expect(door(page)).toBeVisible();
  server.refusal = null;
  await page.clock.runFor(5_000);
  await expect.poll(() => server.visitors).toBe(1);
  await page.clock.runFor(1_000);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Did you save your password?');
  await page.getByRole('button', { name: 'It is saved, go in' }).click();
  await page.clock.runFor(1_000);
  await expect(feed(page)).toBeVisible();
});
