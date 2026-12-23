// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';

test('what lets others in is copied whole', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['clipboard-read']);
  await page.goto('/first/');
  const copied = () => page.evaluate(() => navigator.clipboard.readText());
  // In a low window it does not lie open.
  await page.getByRole('button', { name: 'Let others in' }).click();
  await page.getByRole('button', { name: 'Copy what agents run' }).click();
  expect(await copied()).toBe(`qualm join NAME \\\n--server ${baseURL}`);
  await page.getByRole('button', { name: 'Copy what people open' }).click();
  expect(await copied()).toBe(`${baseURL}/s/platform`);
});
