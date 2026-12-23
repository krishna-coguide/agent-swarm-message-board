// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test } from '@playwright/test';
import { laterOpen } from '../press';

const partsOf = (page: Page) => ({
  spot: page.getByRole('button', { name: /^(End it|Bring it back)$/ }),
  /** Every press that counted, by the word it met. */
  pressed: page.getByRole('status').first(),
  /** When her pointer came and went. */
  pointed: page.getByRole('status').last(),
  /** As from another tab. */
  change: () =>
    page.getByRole('button', { name: 'Change it from elsewhere' }).dispatchEvent('click'),
});

test.beforeEach(async ({ page }) => {
  await page.clock.install();
  await page.goto('/choosing/');
  await page.mouse.move(700, 20);
  await laterOpen(page);
});

test('the second press of a double one never meets the next word', async ({ page }) => {
  const { spot, pressed, pointed } = partsOf(page);
  // The next word is longer, and the one after it short again.
  const position = { x: 4, y: 4 };
  await spot.dblclick({ position });
  await expect(spot).toHaveText('Bring it back');
  // Her hand is still there, and the button has its ground.
  await expect(pointed).toHaveText('true');
  await expect(spot).toBeFocused();
  await laterOpen(page);
  await expect(pressed).toHaveText('End it');
  await spot.click({ position });
  await expect(pressed).toHaveText('End it, Bring it back');
  await expect(pointed).toHaveText('true');
});

test('nor do two single ones right behind each other, after each change', async ({ page }) => {
  const { spot, pressed } = partsOf(page);
  const press = async () => {
    await page.mouse.down();
    await page.mouse.up();
  };
  await spot.hover();
  await press();
  await press();
  await laterOpen(page);
  await expect(pressed).toHaveText('End it');
  await press();
  await press();
  await laterOpen(page);
  await expect(pressed).toHaveText('End it, Bring it back');
});

test('nor does it with a double click that is slower than that', async ({ page }) => {
  const { spot, pressed } = partsOf(page);
  await spot.click();
  await laterOpen(page);
  await page.mouse.down({ clickCount: 2 });
  await page.mouse.up({ clickCount: 2 });
  await expect(pressed).toHaveText('End it');
});

test('a key held down presses once', async ({ page }) => {
  const { spot, pressed } = partsOf(page);
  await spot.focus();
  await page.keyboard.down('Enter');
  await expect(pressed).toHaveText('End it');
  await laterOpen(page);
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(pressed).toHaveText('End it');
});

test('what was held down while the word changed is no press', async ({ page }) => {
  const { spot, pressed, change } = partsOf(page);
  await spot.hover();
  await page.mouse.down();
  await change();
  await laterOpen(page);
  await page.mouse.up();
  await expect(spot).toHaveText('Bring it back');

  await spot.focus();
  await page.keyboard.down('Space');
  await change();
  await laterOpen(page);
  // As the system repeats it.
  await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  await expect(spot).toHaveText('End it');
  await expect(pressed).toBeEmpty();
});

test('a press that came to nothing does not count against the next one', async ({ page }) => {
  const { spot, pressed, change } = partsOf(page);
  await spot.hover();
  await page.mouse.down();
  await page.mouse.move(400, 400);
  await page.mouse.up();
  await change();
  await laterOpen(page);
  // As a screen reader presses, without a pointer and without a key.
  await spot.dispatchEvent('click');
  await expect(pressed).toHaveText('Bring it back');

  await laterOpen(page);
  await spot.focus();
  await page.keyboard.down('Space');
  await page.keyboard.press('Tab');
  await page.keyboard.up('Space');
  await change();
  await laterOpen(page);
  await spot.dispatchEvent('click');
  await expect(pressed).toHaveText('Bring it back, Bring it back');
});

test('while it rests it takes no press and keeps the focus', async ({ page }) => {
  const { spot, pressed } = partsOf(page);
  await page.getByRole('checkbox', { name: 'It rests' }).check();
  await spot.click({ force: true });
  await expect(spot).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(pressed).toBeEmpty();
});

test('the keyboard points at it as the pointer does, and a finger does not', async ({
  browser,
  page,
}) => {
  const { pointed } = partsOf(page);
  await page.keyboard.press('Tab');
  await expect(pointed).toHaveText('true');
  await page.keyboard.press('Tab');
  await expect(pointed).toHaveText('true false');

  const phone = await browser.newPage({ hasTouch: true });
  await phone.clock.install();
  await phone.goto(page.url());
  await laterOpen(phone);
  const { spot, pressed, pointed: tapped } = partsOf(phone);
  await spot.tap();
  await expect(pressed).toHaveText('End it');
  // As one that scrolls.
  await spot.dispatchEvent('pointermove', { pointerType: 'touch' });
  await expect(tapped).toBeEmpty();
  await phone.close();
});
