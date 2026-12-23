// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from './writer';

test('who will be told is said while writing, and never of a name that is not finished', async ({
  writer,
}) => {
  const { page, field } = writer;
  const told = (names: string, nobody = '') =>
    expect(page.getByText(`Told: ${names}. Nobody: ${nobody}.`)).toBeVisible();
  await page.keyboard.type('Ask @sales-lead, not `@heron` or @finch');
  await told('sales-lead');
  await page.keyboard.type('-2 again');
  await told('sales-lead', 'finch-2');
  await page.getByLabel('Title').fill('For @tern-lead');
  await told('tern-lead, sales-lead', 'finch-2');
  await field.fill('Ask @heron');
  await told('tern-lead, heron');
});

test('a name whose question fails is not asked for again at once', async ({ writer }) => {
  await writer.field.fill('Ask @lost about it');
  await expect.poll(() => writer.page.evaluate(() => window.writing.asked)).toBe(1);
});
