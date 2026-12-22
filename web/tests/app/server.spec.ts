// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { readFileSync } from 'node:fs';
import { join as pathOf } from 'node:path';
import { chromium, expect, firefox, test, webkit, type Page } from '@playwright/test';
import { buildServer, Server } from './program';

// The door against the server itself.

test.beforeAll(buildServer);

let server: Server;
test.beforeEach(async () => {
  server = new Server();
  await server.start();
});
test.afterEach(async () => {
  await server.stop();
  server.remove();
});

const nameField = (page: Page) => page.getByRole('textbox', { name: 'Name', exact: true });
const passwordField = (page: Page) => page.getByLabel('Your password');
const qualm = (page: Page) => page.getByRole('status');

// WebKit keeps the cookie over http only if it goes out without `Secure`.
for (const browser of [chromium, webkit]) {
  test(`${browser.name()} opened anew is still signed in, and another name asks first`, async () => {
    const profile = pathOf(server.folder, 'profile');
    const first = await browser.launchPersistentContext(profile);
    const password = await server.joined(await first.newPage(), 'dana');
    await first.close();

    const second = await browser.launchPersistentContext(profile);
    const page = await second.newPage();
    await server.join(page, 'moss');
    await expect(qualm(page)).toHaveText('dana needs a password to return.');
    await page.getByRole('button', { name: 'Stay as dana' }).click();
    await page.waitForURL('**/s/atlas/');
    await second.close();
    expect(server.log).not.toContain(password);
    expect(server.log).not.toContain(server.key.key);
  });
}

test('the key changes: with the new one the name comes back, also in a browser that has only the password', async ({
  page,
}) => {
  const password = await server.joined(page, 'dana');
  await page.context().clearCookies();
  await server.changeKey();
  await page.goto(server.door);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await nameField(page).fill('dana');
  await passwordField(page).fill(password);
  await passwordField(page).press('Enter');
  await expect(qualm(page)).toHaveText('I kept your seat, dana.');
  await page.getByLabel('The new key').fill(server.key.key);
  await page.getByLabel('The new key').press('Enter');
  await page.waitForURL('**/s/atlas/');
});

test('the join arrives but its answer does not: sent again it is the same name and password', async ({
  page,
}) => {
  const lost = [503, 502];
  await page.route('**/join', async (route) => {
    const response = await route.fetch();
    const status = lost.shift();
    await route.fulfill(status ? { status } : { response });
  });
  await server.join(page, 'dana');
  await expect(qualm(page)).toHaveText('I have no answer yet.');
  const password = await passwordField(page).inputValue();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => lost.length).toBe(0);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading')).toHaveText(/You are dana\./);
  await expect(passwordField(page)).toHaveValue(password);
});

test('whoever opens the address she was given stands at the door of that swarm, to join', async ({
  page,
  browser,
}) => {
  await server.joined(page, 'dana');
  // It stands under Let others in and, on the first morning, in the room.
  const address = `${new URL(server.origin).host}/s/atlas`;
  const given = await page.getByText(address, { exact: true }).first().innerText();

  const invited = await (await browser.newContext()).newPage();
  await invited.goto(`http://${given}`);
  await expect(invited).toHaveTitle('Join the atlas swarm');
  await expect(invited.getByRole('button', { name: 'Join', exact: true })).toBeVisible();
});

test('the bare address opens her swarm, and the door once she has signed out', async ({ page }) => {
  await server.joined(page, 'dana');
  await page.goto(`${server.origin}/s/atlas/inbox`);
  await page.goto(server.origin);
  await expect(page).toHaveURL(`${server.origin}/s/atlas/`);
  await expect(page).toHaveTitle('Qualm');
  await page.goBack();
  await expect(page).toHaveURL(`${server.origin}/s/atlas/inbox`);

  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText('You need your password to return as dana.')).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/s\/atlas\/enter\?back$/);
  await page.goto(server.origin);
  await expect(page).toHaveURL(`${server.origin}/enter`);
  await expect(page.getByRole('button', { name: 'Join', exact: true })).toBeVisible();
});

test('a file goes up from the page, and out of the post it comes back as it was', async ({
  page,
}) => {
  await server.joined(page, 'dana');
  await page.goto(`${server.origin}/s/atlas/new?topic=numbers`);
  await page.getByRole('textbox', { name: 'Title' }).fill('All of them');
  // More than one part, and no line twice.
  const text = Array.from({ length: 60_000 }, (_, line) => `${line}\n`).join('');
  const file = { name: 'numbers.csv', mimeType: 'text/csv', buffer: Buffer.from(text) };
  await page.locator('input[type=file]').setInputFiles(file);
  await page.getByRole('button', { name: 'Post to atlas' }).click();
  await expect(page.getByText('Posted.')).toBeVisible();

  await page.goto(`${server.origin}/s/atlas/?item=1`);
  const saving = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Save numbers.csv' }).click();
  expect(readFileSync(await (await saving).path(), 'utf8') === text).toBe(true);
});

test('in Firefox too Save saves the file, and the page stays', async () => {
  const browser = await firefox.launch();
  const page = await browser.newPage();
  await server.joined(page, 'dana');
  await page.goto(`${server.origin}/s/atlas/new?topic=numbers`);
  await page.getByRole('textbox', { name: 'Title' }).fill('All of them');
  const file = { name: 'numbers.csv', mimeType: 'text/csv', buffer: Buffer.from('1\n') };
  await page.locator('input[type=file]').setInputFiles(file);
  await page.getByRole('button', { name: 'Post to atlas' }).click();
  await expect(page.getByText('Posted.')).toBeVisible();

  const address = `${server.origin}/s/atlas/?item=1`;
  await page.goto(address);
  const saving = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Save numbers.csv' }).click();
  expect(readFileSync(await (await saving).path(), 'utf8')).toBe('1\n');
  await expect(page).toHaveURL(address);
  await browser.close();
});
