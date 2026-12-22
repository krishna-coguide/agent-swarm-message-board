// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test } from '@playwright/test';

const row = (page: Page, name: string) => page.getByRole('option', { name });
const asked = (page: Page) => page.evaluate(() => [...window.asked.keys()].sort());
const answer = (page: Page, ...names: string[]) =>
  page.evaluate((all) => all.forEach((name) => window.asked.get(name)?.()), names);

const FIRST = [
  'customers',
  'heron',
  'incidents',
  'kestrel-care',
  'nightly',
  'payments',
  'pricing',
  'refunds',
  'requests',
];

test('numbers of one view come together, and nobody waits for a row that has gone', async ({
  page,
}) => {
  await page.goto('/choosing/?list=480&names&holds');
  await expect.poll(() => asked(page)).toEqual(FIRST);
  await answer(page, ...FIRST.slice(1));
  await expect(row(page, 'heron')).not.toContainText('Thursday');

  // `customers` leaves, and what comes now waits for its own.
  await row(page, 'moss').scrollIntoViewIfNeeded();
  await expect(row(page, 'heron')).toContainText('Thursday');
  await expect.poll(() => asked(page)).not.toContain('customers');
  await expect(row(page, 'moss')).not.toContainText('release branch');
  await answer(page, 'moss', 'tern-lead');
  await expect(row(page, 'moss')).toContainText('release branch');
});

test('a name can be pressed before its number is there, and nothing moves when that comes', async ({
  page,
}) => {
  const long = 'what-our-customers-ask-each-week';
  await page.goto(`/choosing/?width=middle&list=344&names&holds&long=${long}`);
  await expect.poll(async () => (await asked(page)).length).toBeGreaterThan(5);
  const places = () =>
    page
      .getByRole('option')
      .evaluateAll((rows) => rows.map((one) => one.getBoundingClientRect().toJSON()));
  await page.mouse.move(100, 1);
  const before = await places();
  await row(page, 'heron').click();
  await expect(page.getByRole('status')).toHaveText('1');
  await page.mouse.move(700, 20);

  await answer(page, ...(await asked(page)));
  // Where the long words have no room, the short ones stand.
  await expect(row(page, 'payments').getByText(/^since/)).toBeInViewport();
  await expect(row(page, 'payments').getByText('+')).not.toBeInViewport();
  await expect(row(page, long).getByText(/^since/)).not.toBeInViewport();
  await expect(row(page, long).getByText('+')).toBeInViewport();
  expect(await places()).toEqual(before);
});

test('a row that is cut off does not pull the list along under the pointer', async ({ page }) => {
  await page.goto('/choosing/?list=480&names');
  await page.mouse.move(100, 20);
  await page.mouse.move(100, 632);
  await expect(page.getByRole('option', { selected: true })).toContainText('kestrel-care');
  expect(await page.locator('.rows').evaluate((list) => list.scrollTop)).toBe(0);
});

test('on a phone a lit row has one form in both lists, and nothing in it moves', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const formsOf = (role: 'option' | 'listitem', name: string) =>
    page
      .getByRole(role)
      .filter({ has: page.locator('b').getByText(name, { exact: true }) })
      .evaluate((row) => {
        const { left, right } = row.getBoundingClientRect();
        const words = row.querySelector('b')?.getBoundingClientRect();
        const sign = row.querySelector('.sign')?.getBoundingClientRect();
        return {
          form: [left, right, getComputedStyle(row).borderRadius],
          inside: [sign?.left, sign?.top, words?.left, words?.top],
        };
      });
  for (const { role, name, list, lit } of [
    { role: 'option', name: 'customers', list: 'names', lit: '&marked=customers' },
    { role: 'listitem', name: 'lyon', list: 'feeds', lit: '&ends=lyon' },
  ] as const) {
    await page.goto(`/choosing/?width=phone&${list}`);
    const { inside } = await formsOf(role, name);
    await page.goto(`/choosing/?width=phone&${list}${lit}`);
    expect(await formsOf(role, name)).toEqual({ form: [8, 382, '12px'], inside });
  }
});
