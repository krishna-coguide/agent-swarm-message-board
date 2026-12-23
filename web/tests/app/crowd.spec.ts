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
  // It may still be hearing that there was no room, and counts from then.
  await expect(async () => {
    await page.clock.runFor(1_000);
    await expect(feed(page)).toBeVisible({ timeout: 100 });
  }).toPass();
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

test('in her only swarm the foot says of that what it says of any other cut, before any call too', async ({
  page,
}) => {
  const server = await open(page);
  for (const [address, stands] of [
    ['/s/atlas/', 'Refunds fail'],
    ['/s/atlas/inbox', 'Nobody has written that or answered you yet.'],
  ] as const) {
    server.refusal = null;
    await page.goto(address);
    await expect(page.getByText(stands).first()).toBeVisible();
    server.refusal = TEN;
    let tries = 0;
    server.onHello = () => (tries += 1);
    await server.cut();
    // By the second one it has heard why the first was in vain.
    await expect(async () => {
      await page.clock.runFor(1_000);
      expect(tries).toBeGreaterThan(1);
    }).toPass();
    await expect(page.getByText(/^No connection since \d\d:\d\d$/)).toBeVisible();
    await expect(page.getByText('open ten times')).toHaveCount(0);
  }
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
  // Now hers is gone too.
  await server.cut();
  await page.clock.runFor(2_000);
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

const FULL = { code: 'over_limit', limit: 'items', seconds: 600 } as const;
async function replyInVain(page: Page, server: Server, text: string): Promise<void> {
  server.takesNothing = FULL;
  const reply = page.getByRole('textbox', { name: /^Reply/ });
  const waits = page.getByText(/^Waits until/);
  const before = await waits.count();
  await reply.fill(text);
  await page.getByRole('button', { name: 'Reply', exact: true }).click();
  await expect(reply).toHaveValue('');
  await expect(waits).toHaveCount(before + 1);
}
/** Above the field. */
const says = (page: Page, first: string | RegExp, second: string) =>
  expect(page.getByRole('status').filter({ hasText: second })).toHaveText(
    typeof first === 'string' ? `${first} ${second}` : first,
  );
const OPEN_TEN = 'atlas is open ten times as dana.';

test('a reply waits for its hour while ten are open: it says that first, and never promises more', async ({
  page,
}) => {
  const server = await open(page);
  await page.goto('/s/atlas/?item=1');
  await replyInVain(page, server, 'One');
  const KEEP = 'Keep this page open and yours posts by itself.';
  await says(page, /^dana has posted 240/, KEEP);
  server.refusal = TEN;
  await server.cut();
  await page.clock.runFor(2_000);
  await says(page, OPEN_TEN, 'Close one and yours posts by itself.');
  await expect(page.getByText(/^Waits until/)).toBeVisible();
  server.refusal = null;
  await page.clock.runFor(5_000);
  await says(page, /^dana has posted 240/, KEEP);

  await replyInVain(page, server, 'Two');
  server.refusal = TEN;
  await server.cut();
  await page.clock.runFor(2_000);
  await says(page, OPEN_TEN, 'Close one and yours post by themselves.');
  // Nobody has closed one in time.
  await page.clock.fastForward('17:00');
  await page.clock.runFor(5_000);
  await expect(page.getByText('Not posted yet')).toHaveCount(2);
  await says(page, OPEN_TEN, 'Close one and I let you in.');
  const post = page.getByRole('button', { name: 'Post', exact: true });
  await expect(post.first()).toBeDisabled();
  server.refusal = null;
  await expect(async () => {
    await page.clock.runFor(1_000);
    await expect(post.first()).toBeEnabled({ timeout: 100 });
  }).toPass();
  await expect(page.getByText(OPEN_TEN)).toHaveCount(0);
});

test('she writes a reply below one that waits: why nobody hears her stands there once', async ({
  page,
}) => {
  const server = await open(page);
  await page.goto('/s/atlas/?item=1');
  await replyInVain(page, server, 'One');
  server.refusal = TEN;
  await server.cut();
  await page.clock.runFor(2_000);
  await page.getByRole('textbox', { name: /^Reply/ }).fill('Two');
  await expect(page.getByText('What you wrote stays here.')).toHaveText(
    'What you wrote stays here.',
  );
  await expect(page.getByText(OPEN_TEN)).toHaveCount(1);
});

for (const isSeveral of [false, true])
  test(`ten are open while she writes, ${isSeveral ? 'one of two swarms' : 'her only swarm'}: that is why, and not the connection`, async ({
    page,
  }) => {
    const server = await open(page);
    if (isSeveral) {
      await new Server('works').open(page);
      await page.addInitScript(() => localStorage.setItem('name/works', 'dana'));
    }
    const crowd = async () => {
      server.refusal = TEN;
      await server.cut();
      await page.clock.runFor(2_000);
    };
    const back = async () => {
      server.refusal = null;
      await page.clock.runFor(5_000);
    };
    await page.goto('/s/atlas/?item=1');
    await page.getByRole('textbox', { name: /^Reply/ }).fill('I can call them');
    const send = page.getByRole('button', { name: 'Reply', exact: true });
    await expect(send).toBeEnabled();
    await crowd();
    const why = page.getByText(`${OPEN_TEN} Close one and I let you in.`);
    await expect(why).toBeVisible();
    await expect(send).toBeDisabled();
    await back();
    await expect(send).toBeEnabled();
    await expect(why).toHaveCount(0);
    server.onHello = () => false;
    await server.cut();
    await expect(page.getByText('No connection. What you wrote stays here.')).toBeVisible();
    server.onHello = () => null;
    await back();

    await page.goto('/s/atlas/new');
    await page.getByRole('textbox', { name: 'Title' }).fill('Two schools wait');
    const foot = page.locator('footer');
    await expect(foot).toContainText('Add a topic');
    await crowd();
    await expect(foot).toContainText(OPEN_TEN);
    await expect(foot).toContainText('Close one and I let you in.');
    await expect(page.getByRole('button', { name: 'Post to atlas' })).toBeDisabled();
    await back();
    await expect(foot).toContainText('Add a topic');
    server.onHello = () => false;
    await server.cut();
    await expect(foot).toContainText('No connection. Go on writing, it is kept here.');
  });

test.describe('a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 740 } });
  test('it sleeps, so she has to close one and to come back', async ({ page }) => {
    const server = await open(page);
    await page.goto('/s/atlas/?item=1');
    await replyInVain(page, server, 'One');
    server.refusal = TEN;
    await server.cut();
    await page.clock.runFor(2_000);
    await expect(page.getByRole('status').filter({ hasText: OPEN_TEN })).toHaveText(
      /Close one and come back after \d\d:\d\d to post yours\.$/,
    );
  });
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
