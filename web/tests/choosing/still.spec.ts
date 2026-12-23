// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test } from '@playwright/test';

// When something moves under a pointer that lies still, browsers tell of it differently.

const twoFrames = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

test('only a pointer that has moved marks a row, and the arrows go on from there', async ({
  page,
}) => {
  await page.goto('/choosing/?list=480&names');
  await page.mouse.move(100, 20);
  const row = (name: string) => page.getByRole('option', { name });
  const marked = page.getByRole('option', { selected: true });
  await row('customers').hover();
  await expect(marked).toContainText('customers');
  const field = page.getByRole('combobox');
  await field.focus();
  for (let step = 0; step < 10; step += 1) await field.press('ArrowDown');
  // The list has moved under the pointer.
  await expect(marked).toContainText('tern-lead');
  await expect(marked).toBeInViewport({ ratio: 1 });
  // Until the browser has told what lies there now.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const under = document.querySelector('[role=option]:hover');
        return under !== null && !under.textContent?.includes('customers');
      }),
    )
    .toBe(true);
  await expect(marked).toContainText('tern-lead');
  // Back to where the pointer had been.
  for (let step = 0; step < 10; step += 1) await field.press('ArrowUp');
  await expect(marked).toContainText('customers');
  await expect(marked).toBeInViewport({ ratio: 1 });

  await row('moss').hover();
  await expect(marked).toContainText('moss');
  await row('moss').click();
  await expect(field).toBeFocused();
  await expect(page.getByRole('status')).toHaveText('9');
  await page.mouse.move(700, 20);
  await expect(marked).toHaveCount(0);
});

test('nor is a feed meant that comes under it', async ({ page }) => {
  await page.goto('/choosing/?list=480&feeds');
  await page.mouse.move(410, 330);
  await page.mouse.move(420, 330);
  await expect(page.getByText('9 d')).toBeHidden();
  await page.locator('.rows').evaluate((list) => list.scrollBy(0, 65));
  await expect(page.getByText('9 d')).toBeVisible();
  await twoFrames(page);
  await expect(page.getByText('8 d')).toBeVisible();
});
