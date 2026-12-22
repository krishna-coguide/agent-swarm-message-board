// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Locator } from '@playwright/test';
import { atOnce, later } from './press';
import { expect, test } from './writing/poster';

// The second press of a double one is for nothing that has come under it only since the first. In all
// three browsers and by finger: they count the presses of a finger differently.
test.use({ viewport: { width: 390, height: 792 }, hasTouch: true });

const NEAR = {
  code: 'near_topic',
  topic: 'payment',
  near: { name: 'payments', posts: 41, last: 1 },
} as const;
const TITLE = 'You can promise the export for April';

/** The middle of it, also when something else stands there by then. */
async function middleOf(button: Locator): Promise<[number, number]> {
  const { x, y, width, height } = (await button.boundingBox()) ?? {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  };
  return [x + width / 2, y + height / 2];
}

test('a double tap on a topic takes it, and does not post', async ({ poster }) => {
  const { page } = poster;
  await poster.open();
  await poster.write(TITLE, 'March');
  const at = await middleOf(poster.post);
  await poster.button('Topic').tap();
  await expect(page.getByRole('combobox', { name: 'Topic' })).toBeFocused();
  await atOnce(page);
  await page.touchscreen.tap(...at);
  await expect(poster.post).toBeEnabled();
  await page.touchscreen.tap(...at);
  await page.keyboard.type(' is fine');
  await expect(poster.text).toHaveValue('March is fine');
  await expect(poster.button(/^Take #/)).toHaveCount(1);
  expect(await poster.sent()).toEqual([]);
  await later(page);
  await page.touchscreen.tap(...at);
  await expect.poll(async () => (await poster.sent()).length).toBe(1);
});

test('a double tap on Post that leads back to a word takes no topic for it', async ({ poster }) => {
  const { page } = poster;
  await poster.open();
  await poster.write(TITLE, 'March', 'design');
  await poster.button('Topic').tap();
  const line = page.getByRole('combobox', { name: 'Topic' });
  await line.pressSequentially('re');
  await poster.text.tap();
  const at = await middleOf(poster.post);
  await atOnce(page);
  await page.touchscreen.tap(...at);
  await expect(line).toBeFocused();
  await page.touchscreen.tap(...at);
  await page.keyboard.type('f');
  await expect(line).toHaveValue('ref');
  await expect(poster.button(/^Take #/)).toHaveCount(1);
});

for (const width of [390, 1440])
  test(`at ${width} a double press on "Topic" chooses none and leaves her in its line`, async ({
    poster,
  }) => {
    const { page } = poster;
    await page.setViewportSize({ width, height: 792 });
    await poster.open();
    await poster.write(TITLE, 'March');
    await atOnce(page);
    await poster.button('Topic').click();
    const line = page.getByRole('combobox', { name: 'Topic' });
    await expect(line).toBeFocused();
    // Let go only when it would no longer be the second one of a double press.
    await page.mouse.down();
    await later(page);
    await page.mouse.up();
    await page.keyboard.type('design');
    await expect(line).toHaveValue('design');
    await expect(poster.button(/^Take #/)).toHaveCount(0);
    await expect(poster.text).toHaveValue('March');
  });

test('a double click on Post is no answer to which topic was meant', async ({ poster }) => {
  await poster.open();
  await poster.write(TITLE, 'March', 'payment');
  await poster.meets(NEAR);
  await atOnce(poster.page);
  await poster.post.dblclick();
  await poster.says('Did you mean #payments?');
  expect(await poster.sent()).toHaveLength(1);
});

test('a double tap on Post does not send what she has come back to', async ({ poster }) => {
  const { page } = poster;
  await poster.open();
  await poster.write(TITLE, 'March', 'design');
  await page.getByRole('link', { name: 'Feed' }).click();
  await page.goBack();
  await poster.says('Nobody has seen this.');
  await atOnce(page);
  await poster.post.tap();
  await poster.says('Tell somebody with @');
  await poster.post.tap();
  expect(await poster.sent()).toEqual([]);
  await later(page);
  await poster.post.tap();
  await expect.poll(async () => (await poster.sent()).length).toBe(1);
});
