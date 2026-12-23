// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test } from '@playwright/test';
import { atOnce, later, laterOpen } from '../press';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const pressed = (page: Page) => page.evaluate(() => window.opened.pressed.map(({ type }) => type));

const twice = async (page: Page, key: string) => {
  await page.keyboard.press(key);
  await page.keyboard.press(key);
};
/** Beyond the half second. */
const held = async (page: Page, key: string) => {
  for (let time = 0; time < 4; time += 1) await page.keyboard.down(key);
  await laterOpen(page);
  for (let time = 0; time < 4; time += 1) await page.keyboard.down(key);
  await page.keyboard.up(key);
};

test.beforeEach(({ page }) => page.clock.install());

for (const key of ['Enter', 'Space'])
  for (const [how, press] of [
    ['twice', twice],
    ['held', held],
  ] as const) {
    test(`${key} ${how} on Keep keeps it once`, async ({ page }) => {
      await page.goto('/naming/?case=morning');
      await page.evaluate(() =>
        window.opened.shaping.takeOut({
          topics: ['refunds'],
          authors: [],
          posts: [],
          everything: false,
        }),
      );
      await button(page, 'Keep').focus();
      await laterOpen(page);
      await press(page, key);
      await expect(button(page, 'End this feed')).toBeFocused();
      expect(await pressed(page)).toEqual(['change']);
    });

    test(`${key} ${how} counts once, whatever the next word is`, async ({ page }) => {
      await page.goto('/naming/?case=morning');
      await button(page, 'End this feed').focus();
      await expect(page.locator('.small').first()).toContainText('morning ends.');
      await laterOpen(page);
      await press(page, key);
      await expect(button(page, 'Bring it back')).toBeFocused();
      expect(await pressed(page)).toEqual(['end']);

      await laterOpen(page);
      await press(page, key);
      await expect(button(page, 'End this feed')).toBeFocused();
      expect(await pressed(page)).toEqual(['end', 'make']);
    });
  }

test('Enter twice where it only asks does not end it', async ({ page }) => {
  await page.goto('/naming/?case=morning');
  await page.evaluate(() => void window.opened.shaping.end('morning'));
  await button(page, 'Bring it back').focus();
  await laterOpen(page);
  await page.keyboard.press('Enter');
  await expect(button(page, 'End this feed')).toBeFocused();
  await laterOpen(page);
  await twice(page, 'Enter');
  await expect(page.locator('.small').first()).toContainText('morning ends.');
  expect(await pressed(page)).toEqual(['end', 'make']);
});

test('two taps of a pen that moves in the first one only ask', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium lends a test a pen');
  await page.goto('/naming/?case=morning');
  await laterOpen(page);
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
  await expect(page.locator('.small').first()).toContainText('morning ends.');
  expect(await pressed(page)).toEqual([]);
});

test('a feed that has slid in under a mouse at rest ends by the next press, and by none that comes at once', async ({
  page,
}) => {
  await page.goto('/naming/?case=nineteen');
  await laterOpen(page);
  const ends = page.getByRole('listitem').getByRole('button');
  const [box, next] = [await ends.nth(2).boundingBox(), await ends.nth(5).boundingBox()];
  if (!box || !next) throw new Error('each has a place from the start');
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, next.y - box.y);
  const under = () =>
    page.evaluate(
      ([x, y]) =>
        document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-feed]')?.dataset.feed,
      [x, y] as const,
    );
  await expect.poll(under).toBe('feed-6');
  const press = async () => {
    await page.mouse.down();
    await page.mouse.up();
  };
  const line = page.locator('.small').first();
  await atOnce(page);
  await press();
  await expect(line).toContainText('feed-6 ends.');
  await press();
  expect(await pressed(page)).toEqual([]);
  await laterOpen(page);
  await press();
  await expect(line).toContainText('feed-6 has ended.');
  expect(await pressed(page)).toEqual(['end']);
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('two taps where the button comes only say which one ends', async ({ page }) => {
    await page.goto('/naming/?case=nineteen');
    await laterOpen(page);
    const row = page.getByRole('list', { name: 'Your feeds' }).getByRole('listitem').nth(2);
    const box = await row.getByRole('button').boundingBox();
    if (!box) throw new Error('it has a place from the start');
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.touchscreen.tap(x, y);
    await page.touchscreen.tap(x, y);
    await expect(page.locator('.small').first()).toContainText('feed-3 ends.');
    expect(await pressed(page)).toEqual([]);
  });

  test('two taps on the end of a word only mark it, though its cross comes there', async ({
    page,
  }) => {
    await page.goto('/naming/?case=morning');
    await laterOpen(page);
    const word = page.locator('[data-word]', { hasText: 'refunds' });
    const box = await word.boundingBox();
    if (!box) throw new Error('no word');
    const tap = () => page.touchscreen.tap(box.x + box.width - 8, box.y + box.height / 2);
    await atOnce(page);
    await tap();
    await tap();
    await expect(button(page, 'Take refunds out')).toBeVisible();
    await laterOpen(page);
    await tap();
    await expect(word).toHaveCount(0);
  });

  test('what the keyboard has had said ends by the first of two taps, and only once', async ({
    page,
  }) => {
    await page.goto('/naming/?case=morning');
    await page.getByLabel('What you want to hear about').focus();
    await page.keyboard.press('Tab');
    await expect(page.locator('.small').first()).toContainText('morning ends.');
    await laterOpen(page);
    const box = await button(page, 'End this feed').boundingBox();
    if (!box) throw new Error('no button');
    const tap = () => page.touchscreen.tap(box.x + box.width - 14, box.y + box.height / 2);
    await atOnce(page);
    await tap();
    await expect(button(page, 'Bring it back')).toBeVisible();
    await tap();
    await expect(page.locator('.small').first()).toContainText('morning has ended.');
    expect(await pressed(page)).toEqual(['end']);
  });

  test('it stays asked by two taps where the shorter word has no room any more, until a later one', async ({
    page,
  }) => {
    await page.goto('/naming/?case=morning');
    await laterOpen(page);
    const box = await button(page, 'End this feed').boundingBox();
    if (!box) throw new Error('no button');
    const tap = () => page.touchscreen.tap(box.x + 12, box.y + box.height / 2);
    await atOnce(page);
    await tap();
    await expect(button(page, 'End it')).toBeVisible();
    await tap();
    await expect(page.locator('.small').first()).toContainText('morning ends.');
    await expect(button(page, 'End it')).toBeVisible();
    await later(page);
    await tap();
    await expect(button(page, 'End this feed')).toBeVisible();
    expect(await pressed(page)).toEqual([]);
  });
});

test.describe('by finger', () => {
  test.use({ hasTouch: true });

  // Its word stays if the server refuses at once, and only Chromium counts the taps of a finger.
  test('a double tap on Bring it back brings it back once', async ({ page }) => {
    await page.goto('/place/?list=344&width=middle&case=two');
    await page.evaluate(() => {
      window.place.stands = { type: 'ended', isResting: false, said: null };
      window.place.bringBack = () => window.place.pressed.push('bringsBack');
    });
    await laterOpen(page);
    await button(page, 'Bring it back').tap();
    await button(page, 'Bring it back').tap();
    expect(await page.evaluate(() => [...window.place.pressed])).toEqual(['bringsBack']);
    await laterOpen(page);
    await button(page, 'Bring it back').tap();
    expect(await page.evaluate(() => window.place.pressed.length)).toBe(2);
  });
});
