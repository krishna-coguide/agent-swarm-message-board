// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test, webkit } from '@playwright/test';
import { Server } from '../board/server';

test('an address is followed without loading the page, and a reload loads it', async ({ page }) => {
  let loads = 0;
  page.on('load', () => (loads += 1));
  await page.goto('/else');
  await page.evaluate(() => navigation.navigate('/s/atlas/inbox').finished);
  // Nobody has been in here, so any other address is the door.
  const join = page.getByRole('button', { name: 'Join', exact: true });
  await expect(join).toBeHidden();
  await page.goBack();
  await expect(join).toBeVisible();
  expect(loads).toBe(1);
  await page.reload();
  expect(loads).toBe(2);
});

test('the address that others are given leads to the door of its swarm', async ({ page }) => {
  await page.routeWebSocket('**/s/atlas/socket', (socket) => {
    const refusal = { code: 'bad_credential' };
    socket.onMessage(() => socket.send(JSON.stringify({ type: 'refused', id: null, refusal })));
  });
  await page.goto('/s/atlas');
  await expect(page).toHaveTitle(/ the atlas swarm$/);
  await expect(page).toHaveURL(/\/s\/atlas\/$/);
});

test('WebKit too asks whether she wants to leave only when she does, and not at a link inside the page', async ({
  baseURL,
}) => {
  const browser = await webkit.launch();
  // Closing a page that has made its own context asks nothing.
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem('name/atlas', 'dana'));
  const server = new Server();
  server.store('heron', null, 'Refunds fail');
  server.store('mail-desk', null, 'Promises');
  // Her reply is on its way for as long as the page is open.
  const { promise: isSent, resolve: sent } = Promise.withResolvers<null>();
  server.onCall = ({ type }) => {
    if (type !== 'comment') return true;
    sent(null);
    return new Promise(() => {});
  };
  await server.open(page);
  const asked: string[] = [];
  page.on('dialog', (dialog) => {
    asked.push(dialog.type());
    void dialog.dismiss();
  });
  await page.goto('/s/atlas/?item=1');
  await page.getByRole('textbox', { name: /^Reply/ }).fill('On my way');
  await page.getByRole('button', { name: 'Reply', exact: true }).click();
  await isSent;

  const steps = () => page.evaluate(() => navigation.entries().length);
  const before = await steps();
  const row = page.getByRole('link', { name: /^Promises/ });
  await row.click();
  await expect(page).toHaveURL('/s/atlas/?item=2');
  await row.click();
  expect(await steps()).toBe(before + 1);
  expect(asked).toEqual([]);

  await page.close({ runBeforeUnload: true });
  await expect.poll(() => asked).toEqual(['beforeunload']);
  await browser.close();
});
