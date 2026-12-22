// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test } from '@playwright/test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const pressed = (page: Page) => page.evaluate(() => window.opened.pressed.map(({ type }) => type));
/** The half second is over. */
const later = (page: Page) =>
  page.evaluate(() => document.getAnimations().forEach((calm) => calm.finish()));

const twice = async (page: Page, key: string) => {
  await page.keyboard.press(key);
  await page.keyboard.press(key);
};
const held = async (page: Page, key: string) => {
  for (let time = 0; time < 4; time += 1) await page.keyboard.down(key);
  await page.keyboard.up(key);
};

for (const key of ['Enter', 'Space'])
  for (const [how, press] of [
    ['twice', twice],
    ['held', held],
  ] as const) {
    test(`${key} ${how} on Keep keeps it once`, async ({ page }) => {
      await page.goto('/naming/?case=made');
      await page.getByLabel('Call it').fill('morning');
      await page.keyboard.press('Tab');
      await expect(button(page, 'Keep')).toBeFocused();
      await later(page);
      await press(page, key);
      expect(await pressed(page)).toEqual(['make']);
    });

    test(`${key} ${how} counts once, whatever the next word is`, async ({ page }) => {
      await page.goto('/naming/?case=morning');
      await button(page, 'End this feed').focus();
      await expect(page.locator('.small')).toContainText('morning ends.');
      await later(page);
      await press(page, key);
      await expect(button(page, 'Bring it back')).toBeFocused();
      expect(await pressed(page)).toEqual(['end']);

      await later(page);
      await press(page, key);
      await expect(button(page, 'End this feed')).toBeFocused();
      expect(await pressed(page)).toEqual(['end', 'make']);
    });

    test(`${key} ${how} where it only asks does not end it`, async ({ page }) => {
      await page.goto('/naming/?case=morning');
      await page.evaluate(() => void window.opened.shaping.end('morning'));
      await button(page, 'Bring it back').focus();
      await later(page);
      await page.keyboard.press(key);
      await expect(button(page, 'End this feed')).toBeFocused();
      await later(page);
      await press(page, key);
      await expect(page.locator('.small')).toContainText('morning ends.');
      expect(await pressed(page)).toEqual(['end', 'make']);
    });
  }

test('two taps of a pen that moves in the first one only ask', async ({ page }) => {
  await page.goto('/naming/?case=morning');
  await later(page);
  const box = await button(page, 'End this feed').boundingBox();
  if (!box) throw new Error('no button');
  const line = await page.context().newCDPSession(page);
  const send = (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', by: number) =>
    line.send('Input.dispatchMouseEvent', {
      ...{ type, pointerType: 'pen', button: 'left', clickCount: 1 },
      ...{ x: box.x + 20 + by, y: box.y + 12 },
    });
  await send('mousePressed', 0);
  await send('mouseMoved', 2);
  await send('mouseReleased', 2);
  await send('mousePressed', 2);
  await send('mouseReleased', 2);
  await expect(page.locator('.small')).toContainText('morning ends.');
  expect(await pressed(page)).toEqual([]);
});
