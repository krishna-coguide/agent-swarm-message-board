// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import type { Server } from '../board/server';
import { T, test } from '../board/swarms';
import { later } from '../press';

// New post while no swarm is open, at its own address.

const title = (page: Page) => page.getByRole('textbox', { name: 'Title' });
const text = (page: Page) => page.getByRole('textbox', { name: 'Text' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const opened = (page: Page) =>
  page.getByRole('region', { name: 'Open post' }).getByRole('heading', { level: 1 });
const posts = ({ calls }: Server) => calls.filter(({ type }) => type === 'post');
const go = (page: Page, address: string) =>
  page.evaluate((address) => void navigation.navigate(address), address);
const letIn = (page: Page) => expect(button(page, 'Topic')).toBeVisible();

async function write(page: Page, words: string): Promise<void> {
  await title(page).fill(words);
  await text(page).fill(`${words}.`);
}
async function choose(page: Page, topic: string, swarm: string): Promise<void> {
  await button(page, 'Topic').click();
  await page.keyboard.type(topic);
  await button(page, `${topic} in ${swarm}`).click();
}

test.beforeEach(async ({ page, swarms: { platform, support } }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  platform.store('heron', null, 'Refunds fail', ['refunds'], T + 1);
  support.store('moss', null, 'Promises', ['promises'], T + 2);
});

test('from the post of one swarm into the topic of the other: it is stored once, and shown there', async ({
  page,
  swarms: { platform, support },
}) => {
  await page.goto('/?in=platform&item=1');
  await expect(opened(page)).toHaveText('Refunds fail');
  await page.getByRole('link', { name: 'New post' }).click();
  await expect(page).toHaveURL('/new?in=platform&item=1');
  await write(page, 'I call them');
  await expect(button(page, 'Post')).toBeDisabled();
  // It asks where, and sends nothing.
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(page.getByRole('combobox', { name: 'Topic' })).toBeFocused();
  await page.keyboard.type('promises');
  await button(page, 'promises in support').click();
  await button(page, 'Post to support').click();
  await expect(page.getByText('Everyone in support can read it now.')).toBeVisible();
  expect(posts(support)).toMatchObject([{ title: 'I call them', topics: ['promises'] }]);
  expect(posts(platform)).toEqual([]);
  // The next one, at the same address.
  await page.keyboard.press('c');
  await expect(title(page)).toHaveValue('');
  await button(page, 'Close').click();
  await expect(page).toHaveURL('/?in=platform&item=1');
});

for (const [where, address, came] of [
  ['the feed of all', '/', ['Feed']],
  ['a topic of support', '/s/support/topic/promises', ['promises', 'support']],
] as const)
  test(`New post from ${where}: no row in the side is lit, and back there it is again`, async ({
    page,
    swarms: { support },
  }) => {
    support.speaking = ['heron'];
    await page.goto(address);
    const lit = page.getByRole('navigation', { name: 'Lists' }).locator('[aria-current]');
    await expect(lit).toContainText([...came]);
    await page.getByRole('link', { name: 'New post' }).first().click();
    await write(page, 'I call them');
    for (const width of [1440, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(lit).toHaveCount(0);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await button(page, 'Close').click();
    await expect(lit).toContainText([...came]);
  });

test('loaded anew she goes on where she was, and Close is the way she came, however often she began', async ({
  page,
}) => {
  await page.goto('/?in=platform&item=1');
  await expect(opened(page)).toHaveText('Refunds fail');
  await go(page, '/new');
  await write(page, 'I call them');
  await page.reload();
  await letIn(page);
  await expect(title(page)).toHaveValue('I call them');
  await button(page, 'Close').focus();
  await page.keyboard.press('c');
  await expect(title(page)).toHaveValue('I call them');
  await button(page, 'Close').click();
  await expect(page).toHaveURL('/?in=platform&item=1');
  await expect(opened(page)).toHaveText('Refunds fail');
  // The keyboard's place went with the button.
  await expect(page.getByRole('heading', { level: 1, name: 'Feed' })).toBeFocused();
});

test('the other draft comes at its own address, and from there she comes back to all swarms', async ({
  page,
}) => {
  await page.goto('/s/support/new');
  await write(page, 'Hers');
  await go(page, '/');
  await expect(opened(page)).toBeVisible();
  await go(page, '/new');
  await write(page, 'I call them');
  await choose(page, 'promises', 'support');
  await expect(page.getByText('You have another draft in support.')).toBeVisible();
  await button(page, 'Post to support').click();
  await button(page, 'Back to the feed').click();
  await expect(page).toHaveURL('/');
  await go(page, '/new');
  await expect(page).toHaveURL('/s/support/new');
  await expect(title(page)).toHaveValue('Hers');
  await button(page, 'Close').click();
  await expect(page).toHaveURL('/');
  await go(page, '/new');
  await expect(page).toHaveURL('/new');
  await expect(title(page)).toHaveValue('');
});

test('support has no room yet: its list leads back to her post, and so does the address', async ({
  page,
  swarms: { support },
}) => {
  await page.goto('/new');
  await write(page, 'I call them');
  await choose(page, 'promises', 'support');
  support.takesNothing = { code: 'over_limit', limit: 'swarm_items', seconds: 500 };
  await button(page, 'Post to support').click();
  await expect(button(page, 'Take back')).toBeVisible();
  await go(page, '/s/support/');
  await page.locator('section.list').getByRole('link', { name: 'I call them' }).click();
  await expect(page).toHaveURL(/^http:\/\/[^/]+\/new\?sent=/);
  await expect(button(page, 'Take back')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Not posted yet. support was very busy.')).toBeVisible();
  await expect(title(page)).toHaveValue('I call them');
  await button(page, 'Close').click();
  await expect(page).toHaveURL('/s/support/');
});

test('another tab has signed moss in to support: New post goes out there as moss', async ({
  page,
  swarms: { support },
  context,
}) => {
  await page.goto('/');
  await expect(opened(page)).toHaveText('Promises');
  support.name = 'moss';
  const other = await context.newPage();
  await other.goto('/index.html');
  await other.evaluate(() => localStorage.setItem('name/support', 'moss'));
  await expect.poll(() => page.evaluate(() => localStorage.getItem('name/support'))).toBe('moss');
  await page.getByRole('link', { name: 'New post' }).click();
  await write(page, 'I call them');
  await choose(page, 'promises', 'support');
  await button(page, 'Post to support').click();
  await expect.poll(() => support.items.at(-1)?.author).toBe('moss');
  expect(posts(support)).toMatchObject([{ title: 'I call them' }]);
});

for (const [where, address] of [
  ['a new post', '/new'],
  ['a reply', '/?in=platform&item=1'],
] as const)
  test(`she writes ${where}, and a swarm comes in where she may have lost her password: nobody asks now`, async ({
    page,
    swarms: { support },
  }) => {
    await page.addInitScript(() => localStorage.setItem('of/support/dana/unsaved', ''));
    const { promise, resolve } = Promise.withResolvers<boolean>();
    support.onHello = () => promise;
    await page.goto(address);
    const field = where === 'a reply' ? page.getByRole('textbox', { name: /^Reply/ }) : text(page);
    await field.fill('I call');
    resolve(true);
    await expect.poll(() => support.visitors).toBe(1);
    await expect.poll(() => support.calls.length).toBeGreaterThan(0);
    await page.keyboard.type(' them');
    await expect(field).toHaveValue('I call them');
    await go(page, '/inbox');
    await go(page, '/');
    await expect(page.getByText('Did you save your password?')).toBeVisible();
  });

test.describe('by finger', () => {
  test.use({ viewport: { width: 390, height: 792 }, hasTouch: true });
  test('a double tap on Retry posts it once, and leaves her with what she has posted', async ({
    page,
    swarms: { support },
  }) => {
    await page.goto('/new');
    await write(page, 'I call them');
    await choose(page, 'promises', 'support');
    support.takesNothing = { code: 'cannot_store' };
    await later(page);
    await button(page, 'Post to support').tap();
    await expect(page.getByText('Not posted.')).toBeVisible();
    support.takesNothing = null;
    const box = await button(page, 'Retry').boundingBox();
    if (!box) throw new Error('Nothing to retry.');
    const at = [box.x + box.width / 2, box.y + box.height / 2] as const;
    await later(page);
    await page.touchscreen.tap(...at);
    await expect(page.getByText('Everyone in support can read it now.')).toBeVisible();
    // "Back to the feed" lies there now.
    await page.touchscreen.tap(...at);
    await later(page);
    await expect(page.getByText('Everyone in support can read it now.')).toBeVisible();
    await expect(page).toHaveURL('/new');
    expect(support.items.filter(({ author }) => author === 'dana')).toHaveLength(1);
  });
});
