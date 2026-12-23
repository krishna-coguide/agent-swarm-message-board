// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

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

for (const [files, says] of [
  [['october.png'], 'october.png'],
  [['october.png', 'roof.jpg'], 'october.png and roof.jpg'],
  [['october.png', 'roof.jpg', 'plan.md'], 'its 3 files'],
  [['the-wall-of-the-hall-in-october.png'], 'the-wall-of-the-hal….png'],
] as const)
  test(`what she writes elsewhere stays, without ${says}`, async ({ dana, page }) => {
    await begin(page, false, 'begun');
    await page.addInitScript((files) => Object.assign(window, { lostFiles: files }), files);
    await dana.open();
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Sign out of platform' }).click();
    const lines = page.getByRole('alert').getByRole('paragraph');
    await expect(lines.nth(1)).toHaveText('Signing out clears what you have not posted.');
    await expect(lines.nth(2)).toHaveText(`What you are writing stays, without ${says}.`);
  });

for (const [stake, hasFeed, changedFeeds, says] of [
  ['nothing', true, [], 'the feed you have begun'],
  ['begun', true, [], 'what you have not posted, and the feed you have begun'],
  ['unconfirmed', true, [], 'words that may not have arrived, and the feed you have begun'],
  ['nothing', false, ['morning'], 'the changes you have not kept in morning'],
  [
    'begun',
    false,
    ['morning'],
    'what you have not posted, and the changes you have not kept in morning',
  ],
  [
    'nothing',
    true,
    ['morning'],
    'the feed you have begun, and the changes you have not kept in morning',
  ],
  [
    'unconfirmed',
    true,
    ['morning', 'support-escalations-emea-west-24'],
    'words that may not have arrived, the feed you have begun, and the changes you have not kept in morning and support-escalations-emea-west-24',
  ],
] as const)
  test(`what goes of her feeds is named: ${says}`, async ({ dana, page }) => {
    await begin(page, false, stake);
    await page.addInitScript((set) => Object.assign(window, set), { hasFeed, changedFeeds });
    await dana.open();
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Sign out of platform' }).click();
    const lines = page.getByRole('alert').getByRole('paragraph');
    await expect(lines.nth(1)).toHaveText(`Signing out clears ${says}.`);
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

test('the second press of a double one never signs out, wherever the answer comes', async ({
  dana,
  page,
}) => {
  await begin(page, false, 'begun');
  await dana.open();
  await page.getByRole('button', { name: 'Settings' }).click();
  // Looked at within the page: a second press from here could come too late.
  const isHit = await page
    .getByRole('button', { name: 'Sign out of platform' })
    .evaluate(async (row: HTMLElement) => {
      const menu = row.closest('[popover]');
      row.click();
      await new Promise(requestAnimationFrame);
      const answer = [...(menu?.querySelectorAll('[role=group] button') ?? [])].at(-1);
      if (answer?.textContent.trim() !== 'Sign out') throw new Error('it does not ask');
      const { x, y, width, height } = answer.getBoundingClientRect();
      return answer.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    });
  expect(isHit).toBe(false);
  await expect(dana.link(/^platform$/)).toBeVisible();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(dana.link(/^platform$/)).toHaveCount(0);
});

const words = 'Signing out clears what you have not posted.';

test('what has come since she was asked is named at the press, and only the next one signs out', async ({
  dana,
  page,
}) => {
  await begin(page, false, 'nothing');
  await dana.open();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out of platform' }).click();
  const answer = page.getByRole('button', { name: 'Sign out', exact: true });
  await expect(answer).toBeVisible();
  await expect(page.getByText(words)).toHaveCount(0);
  await page.evaluate(() => (window.stake = 'begun'));
  // In its first half second it takes no key either.
  await expect(answer).toHaveCSS('pointer-events', 'auto');
  await answer.press('Enter');
  await expect(page.getByText(words)).toBeVisible();
  // Enter once more, or held, is no answer to it.
  await expect(page.getByRole('button', { name: 'Stay' })).toBeFocused();
  await expect(dana.link(/^platform$/)).toBeVisible();
  // One file more, and the sentence is another one.
  await page.evaluate(() => (window.lostFiles = ['october.png']));
  await answer.click();
  await expect(page.getByText('What you are writing stays, without october.png.')).toBeVisible();
  await expect(page.getByText(words)).toBeVisible();
  await answer.click();
  await expect(dana.link(/^platform$/)).toHaveCount(0);
});

test('the line has dropped, and what has come since is named there too, beside a way to stay', async ({
  dana,
  page,
}) => {
  await begin(page, true, 'nothing');
  await dana.open();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out of all three' }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  const alert = page.getByRole('alert');
  await expect(alert).toHaveText('You are still in office. The connection dropped.');
  await expect(page.getByRole('button', { name: 'Stay' })).toHaveCount(0);
  await page.evaluate(() => (window.stake = 'begun'));
  const answer = page.getByRole('button', { name: 'Sign out of office' });
  await expect(answer).toHaveCSS('pointer-events', 'auto');
  await answer.press('Enter');
  await expect(alert).toHaveText(
    /^You are still in office\. The connection dropped\.\s*Signing out clears what you have not posted\.$/,
  );
  await expect(page.getByRole('button', { name: 'Stay' })).toBeFocused();
  // It has been named, so this one tries.
  await answer.click();
  await expect(alert).toHaveText('You are still in office. The connection dropped.');
});
