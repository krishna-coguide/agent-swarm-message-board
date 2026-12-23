// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import { press, test } from '../board/swarms';
import { later } from '../press';
import { expectCopied } from './copied';

const says = (page: Page) => page.getByRole('status').first();
const kept = (page: Page) =>
  page.evaluate(() => Object.keys(localStorage).filter((key) => /support|anywhere/.test(key)));

/** Support has closed, and it is the only one she is in. */
async function open(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.removeItem('name/platform'));
  await page.goto('/unheard/?door');
}

test.beforeEach(async ({ page, swarms: { support } }) => {
  await page.route('**/sign-out', (route) => route.fulfill({ status: 204 }));
  support.refusal = { code: 'swarm_closed' };
});

test('the last swarm is closed: all she began stands at its door, and one press copies it', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('begun')) return;
    localStorage.setItem('begun', '');
    const EMPTY = { title: '', topics: [], new_topics: [] };
    const file = { file: '', name: 'hours.txt', size: 9, kind: null, remarks: [] };
    const texts = {
      one: { ...EMPTY, title: 'Night shift', body: 'Who comes? \n', changedAt: 3 },
      two: { ...EMPTY, body: '[hours.txt](<hours.txt>)', files: [file], changedAt: 2 },
    };
    const owner = { swarm: 'support', name: 'dana' };
    for (const [id, text] of Object.entries(texts)) window.lay({ id, owner, text });
    const reply = { ...EMPTY, body: 'I can call them', changedAt: 1 };
    localStorage.setItem('of/support/dana/draft/1/5', JSON.stringify(reply));
    // A feed that she had begun could never be kept there.
    localStorage.setItem('of/support/dana/sentence', '{}');
  });
  await open(page);
  await expect(says(page)).toHaveText('This is yours.');
  await expect(page.getByText('What you had begun is still in this browser.')).toBeVisible();
  await expect(page.getByRole('article')).toHaveText([
    /Night shift.*Who comes\?/s,
    'hours.txt is no longer here.',
    'I can call them',
  ]);
  await press(page, 'Copy your words');
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  await expectCopied(page, 'Night shift\nWho comes? \n\n\nI can call them');
  await expect(page.getByText('Signing out clears what you have not posted.')).toHaveCount(1);
  await press(page, 'Sign out of support');
  await expect(page.getByText('Signing out clears what you have not posted.')).toHaveCount(1);
  await expect(page.getByText('You need your password to return as dana.')).toBeVisible();
  await later(page);
  await press(page, 'Sign out');
  await expect(page.getByRole('heading')).toHaveCount(0);
  expect(await kept(page)).toEqual([]);
});

test('one was on its way when support closed: only its sheet says so, and the copy is without that', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const call = { type: 'comment', to: 1, body: 'I can call them', files: [] };
    const letter = { id: 'one', call, by: 'dana', at: 2 };
    localStorage.setItem('of/support/dana/sent/one', JSON.stringify(letter));
    const text = { title: '', body: 'Who comes?', topics: [], new_topics: [], changedAt: 1 };
    localStorage.setItem('of/support/dana/draft/2/5', JSON.stringify(text));
  });
  await open(page);
  await expect(page.getByRole('article')).toHaveText([
    /^Not confirmed\. It may be there already\.\s*I can call them$/,
    'Who comes?',
  ]);
  await expect(page.getByText('What you wrote is still in this browser.')).toBeVisible();
  await expect(
    page.getByText(
      'Signing out clears what you have not posted, and words that may not have arrived.',
    ),
  ).toBeVisible();
  await press(page, 'Copy your words');
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  await expectCopied(page, 'I can call them\n\nWho comes?');
});

test('she begins another in a second tab while the question stands: it is said above, and one press signs out', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('begun')) return;
    localStorage.setItem('begun', '');
    const call = { type: 'comment', to: 1, body: 'I can call them', files: [] };
    const letter = { id: 'one', call, by: 'dana', at: 2 };
    localStorage.setItem('of/support/dana/sent/one', JSON.stringify(letter));
  });
  await open(page);
  await expect(page.getByText('Signing out clears words that may not have arrived.')).toBeVisible();
  await press(page, 'Sign out of support');
  await expect(page.getByRole('button', { name: 'Stay' })).toBeFocused();
  const other = await context.newPage();
  await other.route('**/other', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await other.goto('/other');
  await other.evaluate(() => {
    const text = { title: '', body: 'Who comes?', topics: [], new_topics: [], changedAt: 1 };
    localStorage.setItem('of/support/dana/draft/2/5', JSON.stringify(text));
  });
  await expect(page.getByText(/^Signing out clears/)).toHaveText([
    'Signing out clears what you have not posted, and words that may not have arrived.',
  ]);
  await later(page);
  await press(page, 'Sign out');
  await expect(page.getByRole('heading')).toHaveCount(0);
  expect(await kept(page)).toEqual([]);
});

test('nothing of whoever is remembered there is left: a goodbye, and not a word of what another one began', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('name/support', 'moss');
    const text = { title: '', body: 'Of dana', topics: [], new_topics: [], changedAt: 1 };
    localStorage.setItem('of/support/dana/draft/1/5', JSON.stringify(text));
  });
  await open(page);
  await expect(says(page)).toHaveText('Goodbye, moss.');
  await expect(page.getByText('you need your password to return as moss.')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Copy your words' })).toHaveCount(0);
  await press(page, 'Sign out of support');
  await expect(page.getByText(/Signing out clears/)).toHaveCount(0);
  await later(page);
  await press(page, 'Sign out');
  await expect(page.getByRole('heading')).toHaveCount(0);
  expect(await kept(page)).toEqual(['of/support/dana/draft/1/5']);
});

test('a feather that her words would cover is not there, and the keyboard reaches the last of them', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  const keep = (many: number) =>
    page.addInitScript((many) => {
      const text = { title: '', body: 'On it', topics: [], new_topics: [] };
      for (let item = 1; item <= many; item += 1) {
        const key = `of/support/dana/draft/${item}/${item}`;
        localStorage.setItem(key, JSON.stringify({ ...text, changedAt: item }));
      }
    }, many);
  await keep(1);
  await open(page);
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(page.locator('.feather')).toHaveCount(4);
  await keep(5);
  await page.reload();
  await expect(page.getByRole('article')).toHaveCount(5);
  await expect(page.locator('.feather')).toHaveCount(3);
  await page.getByRole('link', { name: 'Source' }).focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('End');
  await expect(page.getByRole('article').last()).toBeInViewport({ ratio: 1 });
  const other = await context.newPage();
  await other.route('**/other', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await other.goto('/other');
  await other.evaluate(() => {
    for (const key of Object.keys(localStorage))
      if (key.startsWith('of/support/dana/draft/')) localStorage.removeItem(key);
  });
  await expect(says(page)).toHaveText('Goodbye, dana.');
  await expect(page.locator('.feather')).toHaveCount(4);
});
