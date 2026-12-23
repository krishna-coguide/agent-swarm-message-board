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

// One pixel.
const PHOTO = {
  name: 'photo.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  ),
};
const photo = (page: Page) => page.getByRole('figure', { name: 'photo.png' });
const newPost = (page: Page) => page.getByRole('link', { name: 'New post' }).first();
const kept = (page: Page) => page.evaluate(() => JSON.stringify({ ...localStorage }));

/** She chooses a photo, and the page is not done with it before `read`. As in drafts.spec, but here the
 * page's clock stands still. */
async function choosePhoto(page: Page) {
  const gate = await page.evaluateHandle(() => {
    const look = window.createImageBitmap;
    const [begun, asked, done] = [1, 2, 3].map(() => Promise.withResolvers<null>()) as [
      PromiseWithResolvers<null>,
      PromiseWithResolvers<null>,
      PromiseWithResolvers<null>,
    ];
    window.createImageBitmap = async (file: ImageBitmapSource) => {
      begun.resolve(null);
      await asked.promise;
      return look(file).finally(() => done.resolve(null));
    };
    const read = () => {
      asked.resolve(null);
      return done.promise;
    };
    return { begun: begun.promise, read };
  });
  await page.locator('input[type=file]').setInputFiles(PHOTO);
  // Without a swarm no word on the page says it.
  await gate.evaluate(({ begun }) => begun);
  const read = async () => {
    await gate.evaluate(({ read }) => read());
    // Whatever comes of it is written by then.
    await page.clock.runFor(1_000);
  };
  return { read };
}

test('a photo alone in New post, left while it is still being read: it stands there, and goes where she says', async ({
  page,
  swarms: { platform, support },
}) => {
  await page.goto('/?in=platform&item=1');
  await newPost(page).click();
  await expect(title(page)).toBeVisible();
  const { read } = await choosePhoto(page);
  await button(page, 'Close').click();
  await expect(title(page)).toHaveCount(0);
  await read();
  await newPost(page).click();
  await expect(photo(page)).toBeVisible();
  await title(page).fill('The wall');
  await button(page, 'Topic').click();
  await page.keyboard.type('promises');
  await button(page, 'promises in support').click();
  await later(page);
  await button(page, 'Post to support').click();
  await expect.poll(() => support.items.at(-1)?.body).toBe('![](<photo.png>)');
  expect(support.calls.filter(({ type }) => type === 'post')).toMatchObject([
    { title: 'The wall', files: [{ name: 'photo.png' }] },
  ]);
  expect(platform.files.size).toBe(0);
});

test('signed out everywhere while a photo is still being read, and moss is in: nothing of it is his', async ({
  page,
  swarms: { platform, support },
  context,
}) => {
  await page.goto('/?in=platform&item=1');
  await newPost(page).click();
  await expect(title(page)).toBeVisible();
  const { read } = await choosePhoto(page);
  const other = await context.newPage();
  await other.route('**/other', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await other.goto('/other');
  platform.name = support.name = 'moss';
  await other.evaluate(() => {
    for (const key of Object.keys(localStorage))
      if (key.startsWith('of/')) localStorage.removeItem(key);
    for (const swarm of ['platform', 'support']) localStorage.removeItem(`name/${swarm}`);
  });
  await expect(title(page)).toHaveCount(0);
  await other.evaluate(() => {
    for (const swarm of ['platform', 'support']) {
      localStorage.setItem(`of/${swarm}/moss/in`, '');
      localStorage.setItem(`name/${swarm}`, 'moss');
    }
  });
  await read();
  expect(await kept(page)).not.toContain('photo.png');
  await page.goto('/new');
  await expect(title(page)).toHaveValue('');
  await expect(photo(page)).toHaveCount(0);
  expect(await kept(page)).not.toContain('photo.png');
  expect([platform.files.size, support.files.size]).toEqual([0, 0]);
});

test('a photo is still being read for a new post, and she begins another one in another tab: they stay two', async ({
  page,
  context,
}) => {
  await page.goto('/?in=platform&item=1');
  await newPost(page).click();
  await expect(title(page)).toBeVisible();
  const { read } = await choosePhoto(page);
  await button(page, 'Close').click();
  const other = await context.newPage();
  await other.route('**/other', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await other.goto('/other');
  await other.evaluate(() => {
    const text = { title: 'Two schools', body: 'I call them.', changedAt: 2 };
    localStorage.setItem('of/platform/dana/anywhere/one', '{}');
    localStorage.setItem('anywhere/one', JSON.stringify({ text }));
  });
  await newPost(page).click();
  await expect(title(page)).toHaveValue('');
  await read();
  await expect(photo(page)).toBeVisible();
  await expect(title(page)).toHaveValue('');
  expect(await page.evaluate(() => localStorage.getItem('anywhere/one'))).not.toContain(
    'photo.png',
  );
});

test('signing out of all says that a photo goes which is still being read', async ({ page }) => {
  await page.route('**/sign-out', (route) => route.fulfill({ status: 204 }));
  await page.goto('/?in=platform&item=1');
  await newPost(page).click();
  await expect(title(page)).toBeVisible();
  const { read } = await choosePhoto(page);
  await button(page, 'Settings').click();
  await button(page, 'Sign out of both').click();
  await expect(page.getByText('Signing out clears what you have not posted.')).toBeVisible();
  await later(page);
  await button(page, 'Sign out').click();
  await expect(page).toHaveURL(/enter/);
  await read();
  expect(await kept(page)).not.toContain('photo.png');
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
