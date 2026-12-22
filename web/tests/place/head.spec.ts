// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test } from '@playwright/test';

const pressed = (page: Page) => page.getByRole('status').last();
const firstRow = async (page: Page) => (await page.locator('.row').first().boundingBox())?.y;
/** The half second is over in which a button that has just come takes no press. */
const later = (page: Page) =>
  page.evaluate(() => document.getAnimations().forEach((calm) => calm.finish()));

test('a press anywhere on the sentence opens it, and the two buttons in it do their own', async ({
  page,
}) => {
  await page.goto('/place/?list=480&case=followsMany');
  const words = page.locator('.sentence b').first();
  const { x, y } = (await words.boundingBox()) ?? { x: 0, y: 0 };
  await page.mouse.click(x + 5, y + 5);
  await expect(pressed(page)).toHaveText('sentence');
  await page.getByRole('button', { name: '3 more', exact: true }).click();
  await page.getByRole('button', { name: 'Add a topic or a member' }).click();
  await expect(pressed(page)).toHaveText('sentence, more, plus');
});

test('it ends elsewhere and comes back: nothing moves, and the focus is not lost', async ({
  page,
}) => {
  await page.goto('/place/?list=344&width=middle&case=two');
  const before = await firstRow(page);
  const sentence = page.getByRole('button', { name: /^Tell me about release-notes/ });
  await expect(sentence).toBeVisible();
  await page.evaluate(() => {
    window.place.stands = { type: 'ended', isResting: false, said: null };
  });
  await expect(page.getByText('This feed has ended.').first()).toBeVisible();
  await expect(sentence).toBeHidden();
  expect(await firstRow(page)).toBe(before);

  await page.getByRole('button', { name: 'Bring it back' }).focus();
  await later(page);
  await page.keyboard.press('Enter');
  await expect(pressed(page)).toHaveText('bringsBack');
  await expect(page.getByRole('heading', { name: 'morning' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Bring it back' })).toHaveCount(0);
  expect(await firstRow(page)).toBe(before);
});
