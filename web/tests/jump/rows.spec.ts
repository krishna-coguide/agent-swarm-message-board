// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';

test('what is read aloud, what is lit and what Enter opens is one row', async ({ page }) => {
  await page.goto('/jump/?typed=');
  const field = page.getByRole('combobox', { name: 'Search' });
  const lit = page.getByRole('option', { selected: true });
  const table = [
    // Of the same name are a topic of another swarm and a member.
    ['pricing', 0, '#topic/platform/pricing', 'pricing in platform, 2 talking'],
    ['pricing', 1, '#topic/office/pricing', 'pricing in office'],
    // It stops at the last one.
    ['pricing', 3, '#member/platform/pricing', 'pricing Member'],
    ['kes', 2, '#member/support/kestrel-desk', 'kestrel-desk Member in support'],
    ['support', 0, '#swarm/support/support', 'support'],
    ['all t', 0, '#topics/platform/All topics', 'All topics'],
    ['in', 0, '#inbox/platform/Inbox', 'Inbox, 2 new'],
    ['re', 4, '#topic/support/replies', 'replies in support'],
  ] as const;
  for (const [typed, downs, href, name] of table) {
    await field.fill('');
    await field.fill(typed);
    for (let at = 0; at < downs; at += 1) await field.press('ArrowDown');
    await expect(lit).toHaveCount(1);
    await expect(lit).toHaveAttribute('href', href);
    await expect(lit).toHaveAccessibleName(name);
    const id = await field.getAttribute('aria-activedescendant');
    await expect(page.locator(`[id="${id}"]`)).toHaveAttribute('href', href);
    await expect(field).toBeFocused();
    await field.press('Enter');
    await expect.poll(() => page.evaluate(() => decodeURI(location.hash))).toBe(href);
  }
});
