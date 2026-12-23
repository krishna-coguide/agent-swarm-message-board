// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { type BrowserContext, expect, type Page, test as base } from '@playwright/test';
import { Server } from '../board/server';

// One draft, open in two tabs of the same browser.

type Tabs = { server: Server; one: Page; other: Page };

const test = base.extend<{ tabs: Tabs }>({
  tabs: async ({ context }, use) => {
    const problems: string[] = [];
    context.on('weberror', (error) => problems.push(error.error().message));
    const server = new Server();
    server.store('heron', null, 'Refunds fail');
    await use({ server, one: await open(context, server), other: await open(context, server) });
    expect(problems).toEqual([]);
  },
});

async function open(context: BrowserContext, server: Server): Promise<Page> {
  const page = await context.newPage();
  await server.open(page);
  await page.goto('/s/atlas/?item=1');
  await expect(reply(page)).toBeVisible();
  return page;
}

const reply = (page: Page) => page.getByRole('textbox', { name: /^Reply/ });
const send = (page: Page) => page.getByRole('button', { name: 'Reply', exact: true });

test('what she wrote last stands in both tabs, and outlives closing one', async ({ tabs }) => {
  const { one, other } = tabs;
  await reply(one).fill('Since noon');
  await expect(reply(other)).toHaveValue('Since noon');
  await reply(other).fill('Since noon, and again at two');
  await expect(reply(one)).toHaveValue('Since noon, and again at two');
  await reply(one).press('End');
  await reply(one).press('.');
  await expect(reply(other)).toHaveValue('Since noon, and again at two.');
  await other.close();
  await one.reload();
  await expect(reply(one)).toHaveValue('Since noon, and again at two.');
});

test('sent in one tab it is gone in the other, and refused it stands there too', async ({
  tabs,
}) => {
  const { server, one, other } = tabs;
  await reply(one).fill('Same here');
  await expect(reply(other)).toHaveValue('Same here');
  await send(other).click();
  await expect(reply(one)).toHaveValue('');
  await expect(send(one)).toBeDisabled();
  await expect.poll(() => server.items.length).toBe(2);

  server.takesNothing = { code: 'cannot_store' };
  await reply(other).fill('And at night');
  await send(other).press('Enter');
  await expect(other.getByText('Not posted.')).toBeVisible();
  await other.close();
  await expect(reply(one)).toHaveValue('');
  await expect(one.getByText('And at night')).toBeVisible();
  await one.getByRole('button', { name: 'Change it' }).click();
  await expect(reply(one)).toHaveValue('And at night');
  expect(server.items).toHaveLength(2);
});

for (const [what, becomes] of [
  ['Change it', []],
  ['Throw it away', []],
  ['stored', ['Same here']],
] as const)
  test(`${what} in one tab: the other, which was away meanwhile, asks no more`, async ({
    tabs,
  }) => {
    const { server, one, other } = tabs;
    await reply(one).fill('Same here');
    server.onCall = ({ type }) => {
      if (type !== 'comment') return true;
      server.away = one;
      return false;
    };
    await send(one).click();
    await expect.poll(() => server.away).toBe(one);
    server.onCall = () => true;
    if (what !== 'stored') server.takesNothing = { code: 'cannot_store' };
    // Opened while it is on its way, a tab brings it too.
    await other.reload();
    if (what === 'stored') {
      await expect.poll(() => server.items.length).toBe(2);
      // Until that tab has its answer, this one may ask too, and the server makes one of both.
      await expect
        .poll(() => one.evaluate(() => Object.keys(localStorage).join()))
        .not.toContain('/sent/');
    } else await other.getByRole('button', { name: what }).click();
    server.takesNothing = null;

    const before = server.calls.length;
    server.away = null;
    // It would try by itself, only later.
    await one.evaluate(() => window.dispatchEvent(new Event('online')));
    // What was on its way would go before this.
    const since = () => server.calls.slice(before).map(({ type }) => type);
    await expect.poll(since).toContain('swarm');
    expect(since()).not.toContain('comment');
    expect(server.items.slice(1).map(({ body }) => body)).toEqual(becomes);
    await expect(one.getByText(/^Not (posted|confirmed)/)).toHaveCount(0);
    await expect(reply(one)).toHaveValue(what === 'Change it' ? 'Same here' : '');
    await one.reload();
    await expect(one.getByRole('article').filter({ hasText: 'Same here' })).toHaveCount(
      becomes.length,
    );
  });

test('words that the browser has no room for stay in their tab', async ({ tabs }) => {
  const { one, other } = tabs;
  await one.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new Error('full');
    };
  });
  await reply(one).fill('Only here');
  await reply(other).fill('Elsewhere');
  const kept = () => one.evaluate(() => Object.values({ ...localStorage }).join());
  await expect.poll(kept).toContain('Elsewhere');
  // The page has heard of it by the next frame.
  await one.evaluate(() => new Promise(requestAnimationFrame));
  await expect(reply(one)).toHaveValue('Only here');
});

test('a file goes up in one tab while she writes in the other: both stay', async ({ tabs }) => {
  const { server, one, other } = tabs;
  const gone = Promise.withResolvers<boolean>();
  server.onCall = ({ type }) => type !== 'send_part' || gone.promise;
  const log = { name: 'night.log', mimeType: 'text/plain', buffer: Buffer.from('Two tests fail') };
  await one.locator('input[type=file]').setInputFiles(log);
  await expect(other.getByText('night.log is on its way.')).toBeVisible();
  await reply(other).last().fill('Read the end');
  gone.resolve(true);
  await expect(send(one)).toBeEnabled();
  await expect(send(other)).toBeEnabled();
  await expect(reply(one).last()).toHaveValue('Read the end');
  await one.close();
  await send(other).click();
  await expect.poll(() => server.items.at(-1)?.body).toContain('Read the end');
  expect(server.items.at(-1)?.body).toContain('night.log');
  expect(server.calls.findLast(({ type }) => type === 'comment')).toMatchObject({
    files: [{ name: 'night.log', file: expect.stringMatching(/^[0-9a-f]{64}$/) }],
  });
});

/** The page looks at the draft, and before it writes it once, the other tab does `act`. */
async function meanwhile(page: Page, act: () => Promise<void>): Promise<void> {
  await page.route('**/meanwhile', async (route) => {
    await act();
    await route.fulfill();
  });
  await page.evaluate(() => {
    const { setItem } = Storage.prototype;
    Storage.prototype.setItem = function (key, value) {
      if (key.includes('/draft/')) {
        Storage.prototype.setItem = setItem;
        const request = new XMLHttpRequest();
        // Nothing else happens on the page until the answer is there.
        request.open('GET', '/meanwhile', false);
        request.send();
      }
      setItem.call(this, key, value);
    };
  });
}

for (const last of ['the hash of a file', 'her words'] as const) {
  test(`what two tabs write at the same moment is all kept, ${last} last`, async ({ tabs }) => {
    const { server, one, other } = tabs;
    const gone = Promise.withResolvers<boolean>();
    server.onCall = ({ type }) => type !== 'send_part' || gone.promise;
    const files = ['night.log', 'noon.log'].map((name) => ({
      name,
      mimeType: 'text/plain',
      buffer: Buffer.from(`${name}: two tests fail`),
    }));
    await one.locator('input[type=file]').setInputFiles(files);
    await expect(other.getByText('2 files are on their way.')).toBeVisible();
    await reply(other).last().fill('Read the end');
    await expect(reply(one).last()).toHaveValue('Read the end');

    // The second file is read only once the first has gone up.
    const words = 'Read the end, and call Ada';
    if (last === 'her words') {
      await meanwhile(other, async () => {
        gone.resolve(true);
        await expect(send(one)).toBeEnabled();
      });
      await reply(other).last().fill(words);
    } else {
      await meanwhile(one, () => reply(other).last().fill(words));
      gone.resolve(true);
    }

    await expect(send(other)).toBeEnabled();
    await expect(reply(one).last()).toHaveValue(words);
    await other.close();
    await one.reload();
    await expect(reply(one).last()).toHaveValue(words);
    await expect(send(one)).toBeEnabled();
  });
}

// One pixel.
const PHOTO = {
  name: 'photo.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  ),
};

/** She chooses a photo in her reply, and the page is not done with it before `read`. */
async function choosePhoto(page: Page) {
  const gate = await page.evaluateHandle(() => {
    const look = window.createImageBitmap;
    const [asked, done] = [Promise.withResolvers<null>(), Promise.withResolvers<null>()];
    window.createImageBitmap = async (file: ImageBitmapSource) => {
      await asked.promise;
      return look(file).finally(() => setTimeout(() => done.resolve(null)));
    };
    const read = () => {
      asked.resolve(null);
      return done.promise;
    };
    return { read };
  });
  await page.locator('input[type=file]').setInputFiles(PHOTO);
  await expect(page.getByText('photo.png is on its way.')).toBeVisible();
  return { read: () => gate.evaluate(({ read }) => read()) };
}

const photo = (page: Page) => page.getByRole('figure', { name: 'photo.png' });

test('a photo that is still being read when she goes on stands below her words of now', async ({
  tabs,
}) => {
  const { server, one, other } = tabs;
  await reply(one).fill('Since noon');
  const { read } = await choosePhoto(one);
  await one.getByRole('link', { name: 'New post' }).first().click();
  await expect(reply(one)).toHaveCount(0);
  await reply(other).fill('Since noon, and again at two');
  await read();
  await one.goBack();
  await expect(photo(one)).toBeVisible();
  await expect(reply(one).first()).toHaveValue('Since noon, and again at two');
  await expect(photo(other)).toBeVisible();
  await reply(one).first().press('End');
  await one.keyboard.type('.');
  await send(one).click();
  await expect
    .poll(() => server.items.at(-1)?.body)
    .toBe('Since noon, and again at two.\n\n![](<photo.png>)');
});

for (const end of ['sent in the other tab', 'thrown away'] as const)
  test(`a photo that is still being read does not come into the next reply: ${end}`, async ({
    tabs,
  }) => {
    const { server, one, other } = tabs;
    await reply(one).fill('Since noon');
    const { read } = await choosePhoto(one);
    await one.getByRole('link', { name: 'New post' }).first().click();
    if (end === 'thrown away') {
      await one.goBack();
      await one.getByRole('button', { name: 'Throw it away' }).click();
      await read();
      await expect(one.getByText('Thrown away.')).toBeVisible();
    } else {
      await send(other).click();
      await expect.poll(() => server.items.at(-1)?.body).toBe('Since noon');
      await read();
      await one.goBack();
    }
    await expect(reply(one)).toHaveValue('');
    await expect(photo(one)).toHaveCount(0);
    expect(await one.evaluate(() => Object.keys(localStorage).join())).not.toContain('/draft/');
  });
