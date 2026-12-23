// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test } from '@playwright/test';
import { laterOpen } from '../press';

const partsOf = (page: Page) => {
  const row = (name: string) =>
    page.getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) });
  return {
    row,
    spot: (name: string) => row(name).getByRole('button'),
    /** The presses that counted. */
    pressed: page.getByRole('status').first(),
    /** What the small line says beforehand. */
    line: page.getByRole('status').last(),
  };
};
const topsOf = (page: Page) =>
  page
    .getByRole('listitem')
    .evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().top));

test.beforeEach(({ page }) => page.clock.install());

test('the line changes only at the button, and no row moves', async ({ page }) => {
  await page.goto('/choosing/?list=480&feeds');
  await page.mouse.move(700, 20);
  await laterOpen(page);
  const { row, spot, pressed, line } = partsOf(page);
  const before = await topsOf(page);
  await row('lyon').hover({ position: { x: 100, y: 30 } });
  await expect(row('lyon').getByText('17 d')).toBeHidden();
  await expect(line).toBeEmpty();
  await spot('lyon').hover();
  await expect(line).toHaveText('lyon ends');
  expect(await topsOf(page)).toEqual(before);

  await spot('lyon').click();
  await expect(spot('lyon')).toHaveText('Bring it back');
  expect(await topsOf(page)).toEqual(before);
  await laterOpen(page);
  await spot('lyon').click();
  await expect(spot('lyon')).toHaveText('End it');
  await expect(pressed).toHaveText('ends lyon, bringsBack lyon');

  // The word has changed under her hand: only once she comes back to it the line says what it does.
  const box = await spot('lyon').boundingBox();
  if (box) await page.mouse.move(box.x + 8, box.y + 8);
  await expect(line).toBeEmpty();
  await row('lyon').hover({ position: { x: 100, y: 30 } });
  await laterOpen(page);
  await spot('lyon').hover();
  await expect(line).toHaveText('lyon ends');
});

for (const { width, list } of [
  { width: 'full', list: 480 },
  { width: 'phone', list: 390 },
])
  test(`every sentence is whole, and stands the same in every state, at ${list}`, async ({
    page,
  }) => {
    const look = async (state: string) => {
      await page.goto(`/choosing/?list=${list}&width=${width}&feeds${state}`);
      return page.getByRole('listitem').evaluateAll((rows) =>
        rows.map((row) => {
          const sentence = row.querySelector('.sentence > span');
          const button = row.querySelector('button');
          if (!sentence || !button) throw new Error('no feed');
          const own = sentence.getBoundingClientRect();
          const { left, bottom } = button.getBoundingClientRect();
          return {
            top: row.getBoundingClientRect().top,
            at: [own.left, own.top, own.height],
            isCut:
              (sentence.parentElement?.scrollWidth ?? 0) >
              (sentence.parentElement?.clientWidth ?? 0),
            // The line is higher than its letters.
            isCovered: own.right > left && own.top + 2 < bottom,
          };
        }),
      );
    };
    const rest = await look('');
    expect(rest.some(({ isCut }) => isCut)).toBe(false);
    for (const state of ['&ends=what-is-left', '&ended=what-is-left']) {
      const rows = await look(state);
      expect(rows.map(({ top, at }) => ({ top, at }))).toEqual(
        rest.map(({ top, at }) => ({ top, at })),
      );
      expect(rows.filter(({ isCovered }) => isCovered)).toEqual([]);
    }
  });

test('a press ends only what the line has said', async ({ page }) => {
  await page.goto('/choosing/?list=480&feeds');
  await laterOpen(page);
  const { spot, pressed, line } = partsOf(page);
  await spot('april').focus();
  // As a screen reader presses, without a pointer and without a key.
  const press = async () => {
    await spot('april').dispatchEvent('click');
    await laterOpen(page);
  };
  await page.mouse.move(700, 20);
  await press();
  await press();
  await expect(pressed).toHaveText('ends april, bringsBack april');
  await expect(line).toBeEmpty();
  await press();
  await expect(line).toHaveText('april ends');
  await expect(pressed).toHaveText('ends april, bringsBack april');
  await press();
  await expect(pressed).toHaveText('ends april, bringsBack april, ends april');
});

test('a click on the row itself says nothing', async ({ page }) => {
  await page.goto('/choosing/?list=480&feeds');
  const { row, line } = partsOf(page);
  await page.mouse.move(100, 20);
  await row('lyon').click({ position: { x: 100, y: 30 } });
  await expect(line).toBeEmpty();
});

test('while one press has no answer no other one counts', async ({ page }) => {
  await page.goto('/choosing/?list=480&feeds&holds');
  await page.mouse.move(700, 20);
  await laterOpen(page);
  const { row, spot, pressed } = partsOf(page);
  await row('lyon').hover();
  await spot('lyon').click();
  await row('tests').hover();
  await spot('tests').click({ force: true });
  await page.evaluate(() => window.answerPress());
  await expect(spot('lyon')).toHaveText('Bring it back');
  await expect(pressed).toHaveText('ends lyon');
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('the first tap shows what the second one ends', async ({ page }) => {
    await page.goto('/choosing/?width=phone&feeds');
    await laterOpen(page);
    const { row, spot, pressed, line } = partsOf(page);
    // Where the button will be.
    const box = await spot('lyon').boundingBox();
    if (!box) throw new Error('it has a place from the start');
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.touchscreen.tap(60, y);
    await page.touchscreen.tap(x, y);
    await expect(line).toHaveText('lyon ends');
    await expect(pressed).toBeEmpty();

    await page.getByText('Last opened').tap();
    await expect(line).toBeEmpty();
    await row('tests').tap({ position: { x: 100, y: 30 } });
    await expect(line).toHaveText('tests ends');
    await laterOpen(page);
    await spot('tests').tap();
    await expect(pressed).toHaveText('ends tests');
    await expect(spot('tests')).toHaveText('Bring it back');
  });
});
