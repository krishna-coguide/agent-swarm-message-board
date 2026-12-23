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
  const field = page.getByRole('combobox', { name: 'Search' });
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
test('a second Enter is not for what the first has brought', async ({ page }) => {
  await search(page, 'checkout failed');
  await expect(title(page)).not.toHaveText(/^Checkout failed/);
  await page.keyboard.press('Enter');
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

test('nor one that a busy page hears much later', async ({ page }) => {
  await search(page, 'checkout failed');
  // It says when it was made, as a pressed one says when it was pressed.
  const early = await page.evaluateHandle(
    () => new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
  );
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText(/^Checkout failed/);
  await expect(isFolded(page)).toBeVisible();
  // The half second begins with the first frame, and under load that comes long after the post.
  const seen = await page.evaluate(
    () => new Promise<number>((done) => requestAnimationFrame(() => done(performance.now()))),
  );
  await page.waitForFunction((seen) => performance.now() > seen + 600, seen);
  await early.evaluate((early) => document.body.dispatchEvent(early));
  await heard(page, 2);
  await expect(isFolded(page)).toBeVisible();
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
