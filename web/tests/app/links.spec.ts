// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';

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
