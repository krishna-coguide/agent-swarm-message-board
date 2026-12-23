// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test } from '@playwright/test';

const LONGEST = 'delivery-times-of-the-north-2026';

async function open(page: Page, name: string, width = 300) {
  await page.goto(`/jump/?${new URLSearchParams({ name, width: String(width) })}`);
  await page.evaluate(() => document.fonts.ready);
  return page.getByRole('textbox', { name: 'Search' });
}

/** What of the rest somebody sees: all of it, or nothing. */
const seen = (page: Page) =>
  page.locator('.rest').evaluate((rest) => {
    const at = rest.getBoundingClientRect();
    const box = rest.parentElement?.getBoundingClientRect();
    if (!box || !at.width || at.top >= box.bottom) return '';
    return at.right <= box.right + 0.5 && at.bottom <= box.bottom + 0.5 ? rest.textContent : 'cut';
  });

test('the rest of the name stands behind the letters, and never in the field', async ({ page }) => {
  const field = await open(page, 'All topics');
  await field.pressSequentially('aL');
  expect(await seen(page)).toBe('l topics');
  await field.press('l');
  await field.press(' ');
  expect(await seen(page)).toBe('topics');
  await expect(field).toHaveValue('aLl ');
  await field.press('Backspace');
  await expect(field).toHaveValue('aLl');
});

test('letters that do not begin the name have no rest', async ({ page }) => {
  const field = await open(page, 'refunds');
  for (const typed of [
    '',
    'unds',
    ' re',
    're ',
    'refunds',
    '\u05e8\u05d9',
    '\u202ere',
    're\u2069',
  ]) {
    await field.fill(typed);
    expect(await seen(page), typed).toBe('');
    await expect(field).toHaveValue(typed);
  }
});

test('a rest is there whole or not at all', async ({ page }) => {
  for (const [width, typed, rest] of [
    [300, 'de', LONGEST.slice(2)],
    [120, 'de', ''],
    [120, LONGEST.slice(0, -1), ''],
  ] as const) {
    await (await open(page, LONGEST, width)).fill(typed);
    expect(await seen(page), `${typed} in ${width}`).toBe(rest);
  }
});
