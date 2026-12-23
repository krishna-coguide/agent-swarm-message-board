// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

// Without the clock of `dana.ts`: it gives a key the time at which it is heard.
import { expect, type Page, test } from '@playwright/test';
import { numberOf } from './dana';

const CHECKOUT = numberOf('Checkout failed');
const post = (page: Page) => page.getByRole('region', { name: 'Open post' });
const title = (page: Page) => post(page).getByRole('heading', { level: 1 });
/** Of the post, whose button comes before those of the comments. */
const isFolded = (page: Page) => post(page).locator('.text .unfold').first();

async function search(page: Page, words: string, address = '') {
  await page.goto(`/window/${address}`);
  const field = page.getByRole('textbox', { name: 'Search' });
  await field.fill(words);
  await expect(page.locator('.rows a').first()).toContainText(/Checkout failed/);
  await field.focus();
  await page.evaluate(() => {
    let heard = 0;
    addEventListener('keydown', () => (document.body.dataset.heard = String((heard += 1))));
  });
}
const heard = (page: Page, keys: number) =>
  expect(page.locator('body')).toHaveAttribute('data-heard', String(keys));
/** From the next moment on. */
const keepBusy = (page: Page) =>
  page.evaluate(() => {
    setTimeout(() => {
      const end = performance.now() + 500;
      while (performance.now() < end);
    });
  });

for (const isBusy of [false, true])
  test(`a second Enter is not for what the first has brought${isBusy ? ', on a busy page' : ''}`, async ({
    page,
    browserName,
  }) => {
    test.skip(
      isBusy && browserName === 'firefox',
      'Playwright gives it no time of the press there.',
    );
    await search(page, 'checkout failed');
    await expect(title(page)).not.toHaveText(/^Checkout failed/);
    if (isBusy) await keepBusy(page);
    await page.keyboard.press('Enter');
    if (isBusy) await keepBusy(page);
    await page.keyboard.press('Enter');
    await heard(page, 2);
    await expect(title(page)).toHaveText(/^Checkout failed/);
    await expect(isFolded(page)).toBeVisible();
    // Once she has seen it, Enter is for it.
    await expect(async () => {
      await page.keyboard.press('Enter');
      await expect(isFolded(page)).toHaveCount(0, { timeout: 100 });
    }).toPass();
  });

test('what lay open before unfolds by the second Enter', async ({ page }) => {
  await search(page, 'checkout failed', `?item=${CHECKOUT}`);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await heard(page, 2);
  await expect(isFolded(page)).toHaveCount(0);
});

test('a held Enter unfolds nothing', async ({ page }) => {
  await page.goto(`/window/?item=${CHECKOUT}`);
  await expect(isFolded(page)).toBeVisible();
  await page.evaluate(() => {
    const held = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true });
    document.body.dispatchEvent(held);
  });
  await expect(isFolded(page)).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(isFolded(page)).toHaveCount(0);
});
