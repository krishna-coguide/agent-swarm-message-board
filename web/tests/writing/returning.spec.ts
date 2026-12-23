// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import { test } from '../board/swarms';

// Another text of hers lies there while she writes in New post among all swarms.

const title = (page: Page) => page.getByRole('textbox', { name: 'Title' });
const text = (page: Page) => page.getByRole('textbox', { name: 'Text' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const said = (page: Page) => page.getByText('You have another draft in support.');
const MEANWHILE = 'What you were writing comes back after this one.';
const choose = (page: Page, swarm: string) =>
  page.evaluate((swarm) => window.together.draft.choose(swarm, ['schools'], []), swarm);

async function write(page: Page, words: string): Promise<void> {
  await title(page).fill(words);
  await text(page).fill(`${words}.`);
}

/** Its own New post. */
const beginInSupport = (page: Page) =>
  page.evaluate(() => {
    const draft = window.together.session('support').board?.draft(null);
    if (draft) Object.assign(draft, { title: 'Hers', body: 'Only for support' });
  });

async function open(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/where/');
  await expect(title(page)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.together.boards.length)).toBe(2);
}

for (const how of ['posted', 'thrown away'])
  test(`another draft lies in the swarm she chooses: once this one is ${how} it comes, and only once`, async ({
    page,
  }) => {
    await open(page);
    await beginInSupport(page);
    await write(page, 'Two schools');
    await expect(said(page)).toHaveCount(0);
    await choose(page, 'platform');
    await expect(said(page)).toHaveCount(0);
    await choose(page, 'support');
    await expect(said(page)).toBeVisible();
    // It has no room beside the topics, and stays below while she looks for another one.
    const top = async () => (await text(page).boundingBox())?.y;
    const before = await top();
    await button(page, 'Topic').click();
    await expect(page.getByRole('combobox', { name: 'Topic' })).toBeFocused();
    expect(await top()).toBe(before);
    await page.keyboard.press('Escape');
    if (how === 'posted') {
      await button(page, 'Post to support').click();
      await button(page, 'Back to the feed').click();
    } else {
      await button(page, 'Close').click();
      await page.clock.fastForward('02:00:00');
      await button(page, 'Close').click();
      await button(page, 'Throw it away').click();
      // It is no text yet, and what she threw away could still come back.
      await text(page).press('Space');
      await expect(button(page, 'Bring it back')).toBeVisible();
      await button(page, 'Close').click();
    }
    await expect(text(page)).toHaveValue('Only for support');
    await button(page, 'Close').click();
    await expect(text(page)).toHaveValue(how === 'posted' ? '' : ' ');
  });

test('two were not taken, and the first is tried again in vain: it also comes first the next time', async ({
  page,
  swarms: { support },
}) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('begun')) return;
    localStorage.setItem('begun', 'yes');
    for (const [at, title] of ['First', 'Second'].entries()) {
      const call = { type: 'post', title, body: `${title}.`, topics: ['schools'] };
      const letter = {
        ...{ id: title, call: { ...call, new_topics: [], files: [] }, on: null, whom: null },
        ...{ about: null, from: `begun ${title}`, by: 'dana', written: at + 1, at: at + 1 },
        ...{ after: 0, refusal: { code: 'cannot_store' } },
      };
      localStorage.setItem(`of/support/dana/sent/${title}`, JSON.stringify(letter));
    }
  });
  support.takesNothing = { code: 'cannot_store' };
  await open(page);
  await expect(title(page)).toHaveValue('First');
  const tries = () => support.calls.filter(({ type }) => type === 'post').length;
  await button(page, 'Retry').click();
  await expect.poll(tries).toBe(1);
  await expect(button(page, 'Retry')).toBeEnabled();
  await expect(title(page)).toHaveValue('First');
  await page.reload();
  await expect(title(page)).toHaveValue('First');
});

test('a post that waited is not taken, and she has begun another one: that one steps back, and is said', async ({
  page,
  swarms: { support },
}) => {
  await open(page);
  support.takesNothing = { code: 'over_limit', limit: 'swarm_items', seconds: 5 };
  await write(page, 'First');
  await choose(page, 'support');
  await button(page, 'Post to support').click();
  await expect(button(page, 'Take back')).toBeVisible();
  await beginInSupport(page);
  await button(page, 'Close').click();
  await write(page, 'Second');
  await expect(page.getByText(MEANWHILE)).toHaveCount(0);

  support.takesNothing = { code: 'cannot_store' };
  await page.clock.fastForward(90_000);
  await expect(async () => {
    await page.clock.runFor(1_000);
    const state = () => window.together.boards[1]?.unsettled[0]?.state.type;
    expect(await page.evaluate(state)).toBe('refused');
  }).toPass();
  await expect(title(page)).toHaveValue('Second');
  await button(page, 'Close').click();
  await expect(title(page)).toHaveValue('First');
  await expect(page.getByText(MEANWHILE)).toBeVisible();
  await expect(said(page)).toHaveCount(0);
  // She writes on in it, and it is a draft again.
  await text(page).press('End');
  await page.keyboard.type(' At ten.');
  await expect(page.getByText(MEANWHILE)).toBeVisible();
  support.takesNothing = null;
  await button(page, 'Post to support').click();
  await button(page, 'Back to the feed').click();
  await expect(title(page)).toHaveValue('Second');
  await expect(page.getByText(MEANWHILE)).toHaveCount(0);
});
