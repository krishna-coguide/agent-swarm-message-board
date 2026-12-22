import type { Page } from '@playwright/test';
import type { Stake } from '../../src/board/stake';
import { expect, test } from './dana';

const begin = (page: Page, isAll: boolean, stake: Stake) =>
  page.addInitScript((set) => Object.assign(window, set), { isAll, stake });

test('signing out of one of several asks, and Escape is Stay', async ({ dana, page }) => {
  await begin(page, false, 'begun');
  await dana.open();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out of platform' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    /^You need your password to return to platform as dana\.\s*Signing out clears what you have not posted\.$/,
  );
  await expect(page.getByRole('button', { name: 'Stay' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sign out of platform' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Settings' })).toBeFocused();
});

test('signing out of all: the line drops before the last, and that one is named', async ({
  dana,
  page,
}) => {
  await begin(page, true, 'unconfirmed');
  await dana.open();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('button', { name: 'Let others in' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out of all three' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    /^You need all three passwords to return\.\s*Signing out clears words that may not have arrived\.$/,
  );
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'You are still in office. The connection dropped.',
  );
  await expect(page.getByRole('button', { name: 'Sign out of office' })).toBeVisible();
  await expect(dana.link(/^support/)).toHaveCount(0);
  await expect(dana.link(/^office/)).toBeVisible();
});
