// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import type { Server } from '../board/server';
import { test, waitOnce } from '../board/swarms';

// The line that asks where a post goes, and the list below it.

const line = (page: Page) => page.getByRole('combobox', { name: 'Topic' });
const list = (page: Page) => page.getByRole('group', { name: 'Where?' });
const text = (page: Page) => page.getByRole('textbox', { name: 'Text' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const lit = (page: Page) => list(page).locator('.lit');
const place = (page: Page) =>
  page.evaluate(() => {
    const { place, topics, new_topics } = window.together.draft;
    return [place, ...topics, ...new_topics];
  });

function fill({ platform, support }: { platform: Server; support: Server }): void {
  for (const topic of ['releases', 'customers', 'payments'])
    platform.store('heron', null, topic, [topic]);
  for (const topic of ['promises', 'replies', 'payments'])
    support.store('moss', null, topic, [topic]);
}

async function open(page: Page): Promise<void> {
  await page.goto('/where/');
  await expect(text(page)).toBeVisible();
  await button(page, 'Topic').click();
}

test('she types where it goes, and Enter takes it only if it is there once', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  await open(page);
  await expect(list(page).getByRole('button')).toHaveCount(6);
  await expect(lit(page)).toHaveCount(0);

  await page.keyboard.type('payments');
  await expect(button(page, 'payments in platform')).toBeVisible();
  await expect(button(page, 'payments in support')).toBeVisible();
  await expect(lit(page)).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(line(page)).toHaveValue('payments');
  expect(await place(page)).toEqual([null]);

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(lit(page)).toHaveAccessibleName('payments in support');
  await page.keyboard.press('Enter');
  expect(await place(page)).toEqual(['support', 'payments']);
  await expect(text(page)).toBeFocused();
});

test('while a swarm is still on its way nothing is lit', async ({ page, swarms }) => {
  fill(swarms);
  const { promise, resolve } = Promise.withResolvers<boolean>();
  swarms.support.onHello = () => promise;
  await open(page);
  await page.keyboard.type('payments');
  await expect(line(page)).toHaveValue('payments');
  await waitOnce(page);
  await expect(button(page, 'payments in platform')).toBeVisible();
  await expect(lit(page)).toHaveCount(0);
  await page.keyboard.press('Enter');
  expect(await place(page)).toEqual([null]);
  resolve(true);
  await expect(button(page, 'payments in support')).toBeVisible();
  await expect(lit(page)).toHaveCount(0);
});

test('all swarms stand there at once, and a press beside a topic closes nothing', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  const { promise, resolve } = Promise.withResolvers<boolean>();
  swarms.platform.onCall = ({ type }) => type !== 'topics' || promise;
  await open(page);
  await expect
    .poll(() => page.evaluate(() => window.together.boards.map(({ topics }) => topics !== null)))
    .toEqual([false, true]);
  await expect(list(page)).toHaveCount(0);
  resolve(true);
  await expect(list(page).getByRole('button')).toHaveCount(6);
  await list(page).getByText('support', { exact: true }).click();
  await expect(line(page)).toBeFocused();
  await expect(list(page)).toBeVisible();
});

test('a new topic: first she takes the offers away, then she says in which swarm', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  await open(page);
  await page.keyboard.type('pay');
  await expect(button(page, 'payments in support')).toBeVisible();
  await page.keyboard.press('Backspace');
  await expect(line(page)).toHaveValue('pay');
  await expect(page.getByText('Nobody has spoken here yet')).toBeVisible();
  await button(page, 'pay in support').click();
  expect(await place(page)).toEqual(['support', 'pay']);
});

test('a new topic, and one after the other is out of reach: each says why, and nothing claims to know', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  const { platform, support } = swarms;
  support.refusal = { code: 'key_changed' };
  await open(page);
  // One of support, but who knows that now?
  await page.keyboard.type('promises');
  const rows = list(page).locator('p, button');
  await expect(rows).toHaveText([/^platform\s*$/, 'promises', /^support\s*new key$/]);
  const sentence = page.getByText('Nobody has spoken here yet');
  await expect(sentence).toHaveCount(0);
  await expect(page.locator('footer')).toContainText('Where? Choose a swarm');

  platform.refusal = { code: 'swarm_closed' };
  await platform.cut();
  await waitOnce(page);
  await expect(rows).toHaveText([/^platform\s*closed$/, /^support\s*new key$/]);
  await expect(page.locator('footer')).toContainText('None of your swarms can be reached.');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Control+Enter');
  await expect(line(page)).toHaveValue('promises');
  expect(await place(page)).toEqual([null]);
  await expect(button(page, 'Post')).toBeDisabled();
});

test('none can take it from the start: the foot says so, and typing changes nothing in it', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  swarms.platform.refusal = { code: 'swarm_closed' };
  swarms.support.refusal = { code: 'key_changed' };
  await open(page);
  const foot = page.locator('footer');
  const says = foot.locator('p');
  const both = ['None of your swarms can be reached.', 'Go on writing, it is kept here.'];
  await expect(says).toHaveText(both);
  const before = await foot.boundingBox();
  await page.keyboard.type('promises');
  await expect(list(page).getByText('closed')).toBeVisible();
  await expect(says).toHaveText(both);
  expect(await foot.boundingBox()).toEqual(before);
  swarms.support.refusal = null;
  await page.evaluate(() => void window.together.letIn('support'));
  await expect(says).toHaveText(['Where? Choose a swarm', /^\s*Only you see this so far\./]);
});

test('a line drops and is back: the foot says so at once, the list with her next letter', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  await open(page);
  await page.keyboard.type('zebra');
  const sentence = page.getByText('Nobody has spoken here yet');
  await expect(sentence).toBeVisible();
  for (const server of Object.values(swarms)) await server.cut();
  const foot = page.locator('footer');
  await expect(foot).toContainText('No connection. Go on writing, it is kept here.');
  await expect(sentence).toHaveCount(0);
  await expect(list(page).getByRole('button')).toHaveCount(0);
  await waitOnce(page);
  await expect(foot).toContainText('Where? Choose a swarm');
  await expect(list(page).getByText('no connection')).toHaveCount(2);
  await page.keyboard.type('s');
  await expect(button(page, 'zebras in support')).toBeVisible();
  await expect(sentence).toBeVisible();
});

test('the list ends above the edge of the window', async ({ page, swarms }) => {
  fill(swarms);
  const HEIGHT = 400;
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  await open(page);
  await expect(button(page, 'payments in support')).toBeVisible();
  const box = await list(page).boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(HEIGHT - 16);
  // Each swarm has fewer by the same, and nothing is cut off.
  const inside = list(page).locator('> div');
  expect(await inside.evaluate((all) => all.scrollHeight - all.clientHeight)).toBe(0);
  for (const swarm of ['platform', 'support'])
    await expect(list(page).getByRole('button', { name: `in ${swarm}` })).toHaveCount(2);
});

test('on a phone a swarm out of reach keeps its place, and a press on it closes nothing', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  swarms.support.refusal = { code: 'key_changed' };
  await page.setViewportSize({ width: 390, height: 640 });
  await open(page);
  await expect(button(page, 'payments in platform')).toBeVisible();
  await list(page).getByText('new key').click();
  await expect(line(page)).toBeFocused();
  await expect(list(page)).toBeVisible();
});

test('on a phone they stand above the keyboard, whole, and her word is completed', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  await page.setViewportSize({ width: 360, height: 640 });
  await open(page);
  const offers = list(page).getByRole('button');
  await expect(button(page, 'payments in support')).toBeVisible();
  await expect(button(page, 'payments in platform')).toBeVisible();
  // More would have to be cut. Turned over, there is room for all.
  expect(await offers.count()).toBeLessThan(6);
  await page.setViewportSize({ width: 700, height: 640 });
  await expect(offers).toHaveCount(6);
  await page.setViewportSize({ width: 360, height: 640 });
  await expect.poll(() => offers.count()).toBeLessThan(6);
  const edges = await offers.evaluateAll((all) =>
    all.map((one) => one.getBoundingClientRect().right),
  );
  expect(Math.max(...edges)).toBeLessThanOrEqual(360 - 8);

  await page.keyboard.type('prom');
  await expect(page.getByText('ises', { exact: true })).toBeVisible();
  await button(page, 'promises in support').click();
  expect(await place(page)).toEqual(['support', 'promises']);
});
