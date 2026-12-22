// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test as base } from '@playwright/test';
import type { Item } from '../../src/wire';
import { changePassword, Server } from './server';

const test = base.extend<{ server: Server }>({
  server: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    const server = new Server();
    server.store('heron', null, 'Refunds fail');
    server.store('heron', 1, 'Since noon');
    await server.open(page);
    await page.goto('/whole/');
    await expect(comments(page)).toHaveText(['Since noon']);
    await expect(page.getByText('In the topic: 1')).toBeVisible();
    await use(server);
    expect(problems).toEqual([]);
  },
});

const posts = (page: Page) => page.getByRole('list', { name: 'Posts' }).getByRole('listitem');
const comments = (page: Page) => page.getByRole('list', { name: 'Comments' }).getByTestId('text');
const onTheirWay = (page: Page) =>
  page.getByRole('list', { name: 'On their way' }).getByRole('listitem');
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

async function write(page: Page, text: string): Promise<void> {
  await page.getByLabel('Reply').fill(text);
  await press(page, 'Send');
}

test('what others write waits, what is written here does not', async ({ page, server }) => {
  await expect(page.getByText('Of heron: 2')).toBeVisible();
  server.store('heron', null, 'Night shift');
  server.store('heron', 1, 'Fixed');
  await expect(page.getByRole('button', { name: '1 new comments' })).toBeVisible();
  await expect(page.getByRole('button', { name: '1 new', exact: true })).toBeVisible();
  await write(page, 'Thank you');
  // What was there before hers comes in with it.
  await expect(comments(page)).toHaveText(['Since noon', 'Fixed', 'Thank you']);
  await expect(onTheirWay(page)).toHaveCount(0);
  await expect(posts(page)).toHaveCount(1);
  await press(page, '1 new');
  await expect(posts(page)).toHaveText([/Night shift/, /Refunds fail/]);
});

test('whom an author talks with changes only when she lets in what is new', async ({
  page,
  server,
}) => {
  server.talksWith = { names: ['moss'], total: 1 };
  await page.reload();
  await expect(page.getByText('Heron talks with moss of 1')).toBeVisible();
  server.talksWith = { names: ['finch', 'moss'], total: 9 };
  server.store('heron', null, 'Night shift');
  await expect(page.getByRole('button', { name: '1 new of heron' })).toBeVisible();
  await expect(page.getByText('Heron talks with moss of 1')).toBeVisible();
  await press(page, '1 new of heron');
  await expect(page.getByText('Heron talks with finch,moss of 9')).toBeVisible();
});

test('up and taken back at once over a slow line: no vote is left', async ({ page, server }) => {
  const held: (() => void)[] = [];
  server.onCall = (call) =>
    call.type !== 'vote' || new Promise((resolve) => held.push(() => resolve(true)));
  await press(page, 'Up');
  await expect(posts(page)).toHaveText([/1 up/]);
  await press(page, 'Take back');
  await expect(posts(page)).toHaveText([/0 up/]);
  await expect.poll(() => held.length).toBe(1);
  held[0]?.();
  await expect.poll(() => held.length).toBe(2);
  await expect(posts(page)).toHaveText([/0 up/]);
  held[1]?.();
  await expect
    .poll(() => server.calls.filter(({ type }) => type === 'vote'))
    .toMatchObject([{ vote: 'up' }, { vote: 'none' }]);
  expect(server.items[0]?.votes).toEqual({ up: 0, down: 0, mine: 'none' });
  await expect(posts(page)).toHaveText([/0 up/]);
});

for (const lost of ['onCall', 'onAnswer'] as const) {
  const what = lost === 'onCall' ? 'call' : 'answer';
  test(`the line breaks and the ${what} with it: one comment`, async ({ page, server }) => {
    let isWhole = false;
    server[lost] = (call) => {
      if (call.type !== 'comment' || isWhole) return true;
      isWhole = true;
      return false;
    };
    await write(page, 'Same here');
    await expect(comments(page)).toHaveText(['Since noon', 'Same here']);
    await expect(onTheirWay(page)).toHaveCount(0);
    expect(server.items).toHaveLength(3);
    // The way back did not bring it a second time.
    await expect(page.getByRole('button', { name: '0 new comments' })).toBeVisible();
  });
}

test('another name signs in: nothing of dana is to be seen, and her words wait for her', async ({
  page,
  server,
}) => {
  server.onCall = (call) => call.type !== 'comment' && call.type !== 'vote';
  await page.getByLabel('Reply').fill('Half a line');
  await press(page, 'Up');
  server.name = 'moss';
  server.onCall = () => true;
  // As another tab does that has signed in.
  await page.evaluate(() => localStorage.setItem('name/atlas', 'moss'));
  await server.cut();
  await expect(page.getByRole('status')).toHaveText('moss online');
  await expect(comments(page)).toHaveText(['Since noon']);
  await expect(page.getByLabel('Reply')).toHaveValue('');
  await page.evaluate(() => localStorage.setItem('name/atlas', 'dana'));
  server.name = 'dana';
  await server.cut();
  await expect(page.getByRole('status')).toHaveText('dana online');
  await expect(page.getByLabel('Reply')).toHaveValue('Half a line');
});

test('a cookie that nobody here has asked for lets no word out under its name', async ({
  page,
  server,
}) => {
  server.onCall = (call) => call.type !== 'comment';
  server.name = 'moss';
  await write(page, 'Same here');
  await expect(page.getByRole('status')).toHaveText('"foreign" offline');
  expect(server.items).toHaveLength(2);
  expect(await page.evaluate(() => localStorage.getItem('name/atlas'))).toBe('dana');

  // dana signs in again, and her comment goes on its way.
  server.name = 'dana';
  server.onCall = () => true;
  await press(page, 'Come in');
  await expect(comments(page)).toHaveText(['Since noon', 'Same here']);
  expect(server.items.at(-1)?.author).toBe('dana');
});

test('no longer let in: nothing the server sent is left, and her words come back with her', async ({
  page,
  server,
}) => {
  server.onCall = (call) => call.type !== 'comment';
  await page.getByLabel('Reply').fill('Half a line');
  server.turnOut({ code: 'bad_credential' });
  await expect(page.getByRole('status')).toContainText('bad_credential');
  await expect(page.getByText(/Refunds fail|Since noon/)).toHaveCount(0);
  await expect(page.getByLabel('Reply')).toHaveCount(0);
  await expect(page.getByText('Something of hers: kept')).toBeVisible();
  server.refusal = null;
  server.store('heron', 1, 'Fixed');
  await press(page, 'Come in');
  await expect(page.getByRole('status')).toHaveText('dana online');
  await expect(comments(page)).toHaveText(['Since noon', 'Fixed']);
  await expect(page.getByLabel('Reply')).toHaveValue('Half a line');
});

test('another page of hers changes the password: here nothing is left meanwhile, and all comes back by itself', async ({
  page,
  server,
}) => {
  const change = await changePassword(page, 'atlas');
  server.onCall = (call) => {
    if (call.type !== 'comment') return true;
    server.turnOut({ code: 'bad_credential' });
    return false;
  };
  await write(page, 'Same here');
  await expect(page.getByRole('status')).toHaveText('nobody offline');
  await expect(page.getByText(/Refunds fail|Since noon/)).toHaveCount(0);
  server.onCall = () => true;
  server.refusal = null;
  await change.end();
  await expect(comments(page)).toHaveText(['Since noon', 'Same here']);
  await expect(onTheirWay(page)).toHaveCount(0);
  expect(server.items).toHaveLength(3);
});

test('words that no browser kept wait for their author while another name is signed in', async ({
  page,
  server,
}) => {
  await page.evaluate(() => {
    const { setItem } = Storage.prototype;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('of/')) throw new Error('full');
      setItem.call(this, key, value);
    };
  });
  await page.getByLabel('Reply').fill('Half a line');
  server.turnOut({ code: 'bad_credential' });
  await expect(page.getByLabel('Reply')).toHaveCount(0);
  await expect(page.getByText('Something of hers: not kept')).toBeVisible();
  server.refusal = null;
  server.name = 'moss';
  // As the door does.
  await page.evaluate(() => localStorage.setItem('name/atlas', 'moss'));
  await press(page, 'Come in');
  await expect(page.getByRole('status')).toHaveText('moss online');
  await expect(page.getByLabel('Reply')).toHaveValue('');
  server.turnOut({ code: 'bad_credential' });
  await expect(page.getByLabel('Reply')).toHaveCount(0);
  server.refusal = null;
  server.name = 'dana';
  await page.evaluate(() => localStorage.setItem('name/atlas', 'dana'));
  await press(page, 'Come in');
  await expect(page.getByRole('status')).toHaveText('dana online');
  await expect(page.getByLabel('Reply')).toHaveValue('Half a line');
});

for (const code of ['key_changed', 'bad_credential'] as const) {
  test(`a text on its way at ${code} goes out once she is back, once`, async ({ page, server }) => {
    server.onCall = (call) => {
      if (call.type !== 'comment' || server.refusal) return true;
      if (code === 'key_changed') server.turnOut({ code });
      // Said in answer to the call itself, and still no word about an earlier try.
      else server.refusal = server.takesNothing = { code };
      return code === 'bad_credential';
    };
    await write(page, 'Same here');
    await expect(page.getByRole('status')).toContainText(code);
    await expect(comments(page)).toHaveCount(0);
    server.onCall = () => true;
    server.refusal = server.takesNothing = null;
    await press(page, 'Come in');
    await expect(comments(page)).toHaveText(['Since noon', 'Same here']);
    await expect(onTheirWay(page)).toHaveCount(0);
    expect(server.items).toHaveLength(3);
  });
}

for (const what of ['call', 'answer'] as const) {
  test(`the tab closes before the ${what} arrives: one comment`, async ({ page, server }) => {
    let isUnderWay = false;
    server.onCall = (call) => {
      if (call.type !== 'comment') return true;
      isUnderWay = true;
      return what === 'answer' || new Promise(() => undefined);
    };
    server.onAnswer = (call) => call.type !== 'comment';
    await write(page, 'Same here');
    await expect.poll(() => isUnderWay).toBe(true);
    server.onCall = server.onAnswer = () => true;
    await page.reload();
    await expect(comments(page)).toHaveText(['Since noon', 'Same here']);
    await expect(onTheirWay(page)).toHaveCount(0);
    expect(server.items).toHaveLength(3);
  });
}

test('an own comment before a gap stays where it was written', async ({ page, server }) => {
  server.most = 5;
  for (let count = 1; count <= 30; count += 1) server.store('heron', 1, `${count}`);
  await page.reload();
  await expect(page.getByRole('button', { name: '26 more' })).toBeVisible();
  await write(page, 'Same here');
  await expect(comments(page)).toHaveText(['Since noon', '1', '2', '3', '4', 'Same here']);
  await expect(onTheirWay(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: '26 more' })).toBeVisible();
});

test('the inbox counts what is not read, and less when it is', async ({ page, server }) => {
  const kept = () => page.evaluate(() => Object.keys(localStorage).join());
  await expect.poll(kept).toContain('opened/inbox');
  await expect(page.getByText('Inbox: 0')).toBeVisible();
  server.store('heron', 1, '@dana look');
  await expect(page.getByText('Inbox: 1')).toBeVisible();
  await press(page, '1 new comments');
  await page.getByRole('button', { name: 'Read', exact: true }).last().click();
  await expect(page.getByText('Inbox: 0')).toBeVisible();

  server.store('heron', 1, '@dana and this');
  await expect(page.getByText('Inbox: 1')).toBeVisible();
  await press(page, '1 new comments');
  const show = (state: string) =>
    page.evaluate((state) => {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);
  await show('hidden');
  await page.getByRole('button', { name: 'Read', exact: true }).last().click();
  await expect(page.getByText('Inbox: 1')).toBeVisible();
  await show('visible');
  await expect(page.getByText('Inbox: 0')).toBeVisible();
});

test('found again after eleven minutes: it is not called new', async ({ page, server }) => {
  await page.clock.install();
  server.onAnswer = (call) => {
    if (call.type !== 'comment') return true;
    server.refusal = { code: 'key_changed' };
    return false;
  };
  await write(page, 'Same here');
  await expect(page.getByRole('status')).toContainText('key_changed');
  await page.clock.runFor(11 * 60_000);
  server.refusal = null;
  await press(page, 'Come in');
  await expect(onTheirWay(page)).toHaveText([/unconfirmed/]);
  await press(page, 'Retry');
  await expect(onTheirWay(page)).toHaveCount(0);
  await expect(comments(page)).toHaveText(['Since noon', 'Same here']);
  await expect(page.getByRole('button', { name: '0 new comments' })).toBeVisible();
  expect(server.items).toHaveLength(3);
});

test('after signing out nothing of a text on its way comes back', async ({ page, server }) => {
  await page.clock.install();
  server.onCall = (call) => call.type !== 'comment';
  server.refusal = null;
  await write(page, 'Same here');
  await expect(onTheirWay(page)).toHaveCount(1);
  await press(page, 'Sign out');
  await page.clock.runFor(6 * 60_000);
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
});

test('a browser without any room lets her in all the same, and signs no other tab out', async ({
  page,
  server,
}) => {
  const nameIn = () => page.evaluate(() => localStorage.getItem('name/atlas'));
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new Error('full');
    };
  });
  await page.reload();
  await expect(page.getByRole('status')).toHaveText('dana online');
  await expect(comments(page)).toHaveText(['Since noon']);
  expect(await nameIn()).toBe('dana');

  // As the door does for another name.
  await page.evaluate(() => localStorage.removeItem('name/atlas'));
  server.name = 'moss';
  await page.reload();
  await expect(page.getByRole('status')).toHaveText('moss online');
  expect(await nameIn()).toBe(null);
});

test('a file the server could not delete is asked for again with each connection, never in another post', async ({
  page,
  server,
}) => {
  const [post, comment] = server.items as [Item, Item];
  const mark = (on: Item, at = on.posted_at) => `of/atlas/dana/taking/${on.item}/${at}/abc`;
  const marks = () =>
    page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes('/taking/')));
  const asked = () =>
    server.calls.flatMap((call) => (call.type === 'take_back' ? [call.item] : []));
  // After a power cut another comment has the number.
  const old = mark(comment, comment.posted_at - 9);
  await page.evaluate(
    (keys) => keys.forEach((key) => localStorage.setItem(key, '"refused"')),
    [mark(post), old],
  );
  server.deletesNothing = true;
  await page.reload();
  await expect.poll(marks).toEqual([mark(post)]);
  await expect.poll(asked).toEqual([post.item]);

  server.deletesNothing = false;
  await server.cut();
  await expect.poll(marks).toEqual([]);
  expect(asked()).toEqual([post.item, post.item]);
});

for (const isSame of [true, false])
  test(`the line breaks while she reads that a file could not be deleted, and then ${isSame ? 'it is asked for again' : 'another post has the number: nothing is asked for'}`, async ({
    page,
    server,
  }) => {
    const [post] = server.items as [Item];
    const asked = () => server.calls.filter(({ type }) => type === 'take_back').length;
    const marks = () =>
      page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes('/taking/')));
    server.files.add('abc');
    server.deletesNothing = true;
    let isReading = false;
    server.onCall = ({ type }) => {
      isReading = type === 'read' && asked() === 1;
      return isReading ? new Promise(() => {}) : true;
    };
    await page.evaluate((on) => void window.session.board?.takings.take(on, 'abc'), post);
    await expect.poll(() => isReading).toBe(true);

    server.onCall = () => true;
    server.deletesNothing = false;
    if (!isSame) server.items[0] = { ...post, posted_at: post.posted_at + 9 };
    await server.cut();
    await expect.poll(marks).toEqual([]);
    expect(asked()).toBe(isSame ? 2 : 1);
  });

test('of a file she takes back and then sends once more nothing says that it is gone', async ({
  page,
  server,
}) => {
  const [post] = server.items as [Item];
  server.files.add('abc');
  const taking = () => page.evaluate((on) => window.session.board?.takings.of(on, 'abc'), post);
  await page.evaluate((on) => window.session.board?.takings.take(on, 'abc'), post);
  expect(await taking()).toBe('gone');
  await page.evaluate(() => {
    const files = [{ name: 'a.csv', file: 'abc', size: 9, kind: null, remarks: [] }];
    window.session.board?.send({ type: 'comment', to: 1, body: 'Once more', files }, 1);
  });
  await expect(comments(page)).toHaveText(['Since noon', 'Once more']);
  expect(await taking()).toBe('twice');
});

test('marks that would swap the numbers of a title do not reach its row', async ({
  page,
  server,
}) => {
  server.store('heron', null, 'Pay \u2067100 - 1\u2069 euros');
  await press(page, '1 new');
  await expect(posts(page).first()).toContainText('Pay 100 - 1 euros');
});
