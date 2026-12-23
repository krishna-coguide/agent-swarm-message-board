// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test as base } from '@playwright/test';
import { Server } from '../board/server';
import { loadAnew } from '../press';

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
      await page.getByRole('button', { name: 'Bring it back' }).press('Enter');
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

test('of all her swarms one is left, and it did not take a title from before: New post shows it, and she writes on', async ({
  page,
  platform,
}) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('name/platform')) return;
    localStorage.setItem('name/platform', 'dana');
    const call = { type: 'post', title: 'Two schools', body: '', topics: ['schools'] };
    const near = { name: 'school', posts: 3, last: 1 };
    const letter = {
      ...{ id: 'one', call: { ...call, new_topics: [], files: [] }, on: null, whom: null },
      ...{ about: null, from: 'begun', by: 'dana', written: 1, at: 1, after: 0 },
      refusal: { code: 'near_topic', topic: 'schools', near },
    };
    localStorage.setItem('of/platform/dana/sent/one', JSON.stringify(letter));
  });
  await page.goto('/s/platform/');
  await page.getByRole('link', { name: 'New post' }).click();
  await expect(page.getByText('Did you mean #school?')).toBeVisible();
  const title = page.getByRole('textbox', { name: 'Title' });
  await title.press('End');
  await page.keyboard.type(' on Thursday');
  await expect(title).toHaveValue('Two schools on Thursday');
  await page.reload();
  await expect(title).toHaveValue('Two schools on Thursday');
  expect(isPosted(platform)).toBe(false);
});

test('one swarm is left and both are begun: the one without a place waits, and it is said', async ({
  page,
  platform,
}) => {
  platform.store('heron', null, 'One', ['schools']);
  platform.store('heron', null, 'Two', ['schools']);
  await page.addInitScript(() => {
    if (localStorage.getItem('name/platform')) return;
    localStorage.setItem('name/platform', 'dana');
    const own = { title: 'Hers', body: 'Here.', topics: ['schools'], changedAt: 1 };
    localStorage.setItem('of/platform/dana/draft/new', JSON.stringify(own));
    const text = { title: 'Two schools', body: 'I call them.', changedAt: 2 };
    localStorage.setItem('of/platform/dana/anywhere/one', '{}');
    localStorage.setItem('anywhere/one', JSON.stringify({ text }));
  });
  await page.goto('/s/platform/new');
  const title = page.getByRole('textbox', { name: 'Title' });
  const said = page.getByText('You have another draft in platform.');
  await expect(title).toHaveValue('Hers');
  await expect(said).toBeVisible();
  await page.getByRole('textbox', { name: 'Text' }).click();
  await page.getByRole('button', { name: 'Post to platform' }).click();
  await expect(page.getByText('Posted.')).toBeVisible();
  await page.keyboard.press('c');
  await expect(title).toHaveValue('Two schools');
  await expect(said).toHaveCount(0);
});

test('one swarm is left, and a text without a place waits: a photo for the first line does not go into that', async ({
  page,
  platform,
}) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('name/platform')) return;
    localStorage.setItem('name/platform', 'dana');
    const text = { title: 'Two schools', body: 'I call them.', changedAt: 2 };
    localStorage.setItem('of/platform/dana/anywhere/one', '{}');
    localStorage.setItem('anywhere/one', JSON.stringify({ text }));
  });
  await page.goto('/s/platform/');
  const room = page.getByRole('region', { name: 'First morning' });
  await room.getByRole('textbox').first().click();
  const read = await page.evaluateHandle(() => {
    const { promise, resolve } = Promise.withResolvers<null>();
    const look = window.createImageBitmap;
    window.createImageBitmap = async (file: ImageBitmapSource) => promise.then(() => look(file));
    return resolve;
  });
  await page.evaluate(async () => {
    const photo = new OffscreenCanvas(1, 1);
    photo.getContext('2d');
    const files = new DataTransfer();
    files.items.add(new File([await photo.convertToBlob()], 'photo.png', { type: 'image/png' }));
    const how = { bubbles: true, cancelable: true, clipboardData: files };
    document.activeElement?.dispatchEvent(new ClipboardEvent('paste', how));
  });
  const title = page.getByRole('textbox', { name: 'Title' });
  const said = page.getByText('You have another draft in platform.');
  await expect(title).toHaveValue('');
  // She leaves while it is still being read, and comes back.
  await page.goBack();
  await expect(title).toHaveCount(0);
  await page.goForward();
  await expect(title).toHaveValue('');
  await read.evaluate((read) => read(null));
  await expect(page.getByRole('figure', { name: 'photo.png' })).toBeVisible();
  await expect(said).toBeVisible();
  await expect(title).toHaveValue('');
  expect(isPosted(platform)).toBe(false);
});

test('one swarm is left, a post of its own was refused, and one without a place waits: they stay two', async ({
  page,
  platform,
}) => {
  platform.store('heron', null, 'One', ['schools']);
  platform.store('heron', null, 'Two', ['schools']);
  await page.addInitScript(() => {
    if (localStorage.getItem('name/platform')) return;
    localStorage.setItem('name/platform', 'dana');
    const call = { type: 'post', title: 'Hers', body: 'Here.', topics: ['schools'] };
    const letter = {
      ...{ id: 'one', call: { ...call, new_topics: [], files: [] }, on: null, whom: null },
      ...{ about: null, from: null, by: 'dana', written: 1, at: 1, after: 0 },
      refusal: { code: 'cannot_store' },
    };
    localStorage.setItem('of/platform/dana/sent/one', JSON.stringify(letter));
    const text = { title: 'Two schools', body: 'I call them.', changedAt: 2 };
    localStorage.setItem('of/platform/dana/anywhere/one', '{}');
    localStorage.setItem('anywhere/one', JSON.stringify({ text }));
  });
  await page.goto('/s/platform/new');
  const title = page.getByRole('textbox', { name: 'Title' });
  const text = page.getByRole('textbox', { name: 'Text' });
  const said = page.getByText('You have another draft in platform.');
  await expect(page.getByText('Not posted.')).toBeVisible();
  await expect(said).toBeVisible();
  await text.press('End');
  await page.keyboard.type(' At ten.');
  await expect(text).toHaveValue('Here. At ten.');
  await loadAnew(page);
  await expect(title).toHaveValue('Hers');
  await expect(text).toHaveValue('Here. At ten.');
  await expect(said).toBeVisible();

  await text.click();
  await page.getByRole('button', { name: 'Post to platform' }).click();
  await expect(page.getByText('Posted.')).toBeVisible();
  await page.keyboard.press('c');
  await expect(title).toHaveValue('Two schools');
  await expect(text).toHaveValue('I call them.');
  // It has lain there for long, so she goes on in it first.
  await text.click();
  await expect(page.getByRole('button', { name: /^Take #/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Post to platform' })).toBeDisabled();
});
