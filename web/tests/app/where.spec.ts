// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test as base } from '@playwright/test';
import { Server } from '../board/server';

const test = base.extend<{ platform: Server }>({
  platform: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    const platform = new Server('platform');
    await platform.open(page);
    await use(platform);
    expect(problems).toEqual([]);
  },
});

/** Meant for a swarm that she has signed out of since. Its topics have gone, and it came here. */
const TITLE = 'Two schools';
const leaveText = (page: Page, body: string) =>
  page.addInitScript(
    ([title, body]) => {
      if (localStorage.getItem('name/platform')) return;
      localStorage.setItem('name/platform', 'dana');
      const text = { title, body, topics: [], awaitsPlace: true, changedAt: 1 };
      localStorage.setItem('of/platform/dana/draft/new', JSON.stringify(text));
    },
    [TITLE, body] as const,
  );
const isPosted = ({ calls }: Server) => calls.some(({ type }) => type === 'post');

for (const how of ['thrown away and brought back', 'emptied, and undone'])
  test(`a text that was begun without a place, ${how}: no topic is chosen for her`, async ({
    page,
    platform,
  }) => {
    for (const title of ['One', 'Two']) platform.store('heron', null, title);
    await leaveText(page, 'I call them.');
    await page.goto('/s/platform/new');
    const title = page.getByRole('textbox', { name: 'Title' });
    const text = page.getByRole('textbox', { name: 'Text' });
    await expect(title).toHaveValue(TITLE);
    if (how.startsWith('thrown')) {
      await page.getByRole('button', { name: 'Throw it away' }).click();
      await expect(text).toHaveValue('');
      await page.getByRole('button', { name: 'Bring it back' }).click();
    } else {
      await title.fill('');
      await text.fill('');
      await text.press('ControlOrMeta+z');
      await title.fill(TITLE);
    }
    await expect(text).toHaveValue('I call them.');

    // Nobody has posted in this topic, so New post stands in it.
    await page.goto('/s/platform/topic/schools');
    await expect(title).toHaveValue(TITLE);
    await expect(page.getByRole('button', { name: 'Take #schools away' })).toHaveCount(0);
    await text.press('End');
    await page.keyboard.type(' At ten.');
    await expect(page.getByRole('button', { name: 'Take #schools away' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Post to platform' })).toBeDisabled();
    expect(isPosted(platform)).toBe(false);
  });

test('only a title was begun without a place: the first room does not greet with it', async ({
  page,
  platform,
}) => {
  await leaveText(page, '');
  await page.goto('/s/platform/');
  await page.getByRole('link', { name: 'New post' }).click();
  const title = page.getByRole('textbox', { name: 'Title' });
  await expect(title).toHaveValue(TITLE);
  await title.press('End');
  await page.keyboard.type(' on Thursday');
  await expect(page.getByRole('button', { name: /^Take #/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Post to platform' })).toBeDisabled();
  expect(isPosted(platform)).toBe(false);
});
