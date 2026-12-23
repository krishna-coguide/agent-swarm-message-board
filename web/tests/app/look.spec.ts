// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test, webkit } from '@playwright/test';

for (const [colorScheme, ground] of [
  ['light', 'rgb(239, 239, 241)'],
  ['dark', 'rgb(11, 11, 12)'],
] as const)
  test(`the page opens ${colorScheme}, in its own typeface`, async ({ page }) => {
    const problems: string[] = [];
    page.on('console', (message) => problems.push(message.text()));
    page.on('pageerror', (error) => problems.push(error.message));
    await page.emulateMedia({ colorScheme });
    await page.goto('/else');
    await expect(page.locator('body')).toHaveCSS('background-color', ground);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const loaded = await page.evaluate(() =>
      [...document.fonts].filter((f) => f.status === 'loaded'),
    );
    expect(loaded).toHaveLength(1);
    expect(problems).toEqual([]);
  });

test('Safari draws nothing before the styles are there, and draws all the same if they never come', async ({
  baseURL,
}) => {
  const browser = await webkit.launch();
  const page = await browser.newPage({ baseURL });
  const sheet = '**/*.css';
  const styles = Promise.withResolvers<null>();
  await page.route(sheet, async (route) => {
    await styles.promise;
    await route.continue();
  });
  // The script starts it at once, before it draws anything.
  const reader = page.waitForEvent('worker');
  await page.goto('/else', { waitUntil: 'commit' });
  await reader;
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveCount(0);
  styles.resolve(null);
  await expect(heading).toBeVisible();

  await page.unroute(sheet);
  await page.route(sheet, (route) => route.abort());
  await page.goto('/else');
  await expect(heading).toBeVisible();
  await browser.close();
});
