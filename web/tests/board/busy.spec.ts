// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test as base } from '@playwright/test';
import { Server } from './server';

const MINUTE = 60_000;
/** The hour is over at 14:15. */
const BUSY = { code: 'over_limit', limit: 'swarm_items', seconds: 24 * 60 } as const;

const test = base.extend<{ server: Server }>({
  server: async ({ page, context }, use) => {
    const problems: string[] = [];
    context.on('weberror', (error) => problems.push(error.error().message));
    const server = new Server();
    server.store('heron', null, 'Refunds fail');
    await page.clock.install({ time: '2026-12-22T13:50:30Z' });
    await open(page, server);
    server.takesNothing = BUSY;
    await use(server);
    expect(problems).toEqual([]);
  },
});

async function open(page: Page, server: Server): Promise<void> {
  await server.open(page);
  await page.goto('/whole/');
  await expect(page.getByLabel('Reply')).toBeVisible();
}

const onTheirWay = (page: Page) =>
  page.getByRole('list', { name: 'On their way' }).getByRole('listitem');
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
/** What the server has heard, stored or not. */
const heard = ({ calls }: Server) =>
  calls.flatMap((call) => (call.type === 'comment' ? [call.body] : []));

async function write(page: Page, text: string): Promise<void> {
  await page.getByLabel('Reply').fill(text);
  await press(page, 'Send');
}

/** The computer slept meanwhile, so the line is gone, and the page needs a moment for the next. */
async function pass(page: Page, minutes: number, then: () => Promise<void>): Promise<void> {
  await page.clock.fastForward(minutes * MINUTE);
  await expect(async () => {
    await page.clock.runFor(1_000);
    await then();
  }).toPass();
}

test('two texts wait, refused once more, and go out in their order', async ({ page, server }) => {
  await write(page, 'one');
  await expect(onTheirWay(page)).toHaveText([/one: queued/]);
  await write(page, 'two');
  await expect(onTheirWay(page)).toHaveText([/one: queued/, /two: queued/]);
  // The second one goes behind the first without a question.
  expect(heard(server)).toEqual(['one']);
  await pass(page, 25, async () => expect(heard(server)).toEqual(['one', 'one']));
  await expect(onTheirWay(page)).toHaveText([/one: queued/, /two: queued/]);
  server.takesNothing = null;
  await pass(page, 25, () => expect(onTheirWay(page)).toHaveCount(0));
  expect(heard(server)).toEqual(['one', 'one', 'one', 'two']);
  expect(server.items.map(({ body }) => body)).toEqual(['Refunds fail', 'one', 'two']);
});

test('a page loaded anew sends nothing by itself and keeps the order', async ({ page, server }) => {
  await write(page, 'one');
  await expect(onTheirWay(page)).toHaveText([/one: queued/]);
  await write(page, 'two');
  await pass(page, 25, async () => expect(heard(server)).toEqual(['one', 'one']));
  server.takesNothing = null;
  await page.reload();
  await expect(onTheirWay(page)).toHaveText([/one: refused/, /two: refused/]);
  await pass(page, 26, () => expect(page.getByRole('status')).toHaveText('dana online'));
  expect(heard(server)).toHaveLength(2);
  await page.getByRole('button', { name: 'Retry' }).first().click();
  await expect(onTheirWay(page)).toHaveText([/two: refused/]);
  expect(server.items.map(({ body }) => body)).toEqual(['Refunds fail', 'one']);
});

for (const isFull of [false, true]) {
  const how = isFull ? ', and the browser kept nothing' : '';
  test(`another name signs in${how}: nothing goes out, also when she is back`, async ({
    page,
    server,
  }) => {
    await page.evaluate((isFull) => {
      const { setItem } = Storage.prototype;
      Storage.prototype.setItem = function (key, value) {
        if (isFull && key.startsWith('of/')) throw new Error('full');
        setItem.call(this, key, value);
      };
    }, isFull);
    const signIn = async (name: string) => {
      server.name = name;
      // As another tab does that has signed in.
      await page.evaluate((name) => localStorage.setItem('name/atlas', name), name);
      await server.cut();
      await pass(page, 0, () => expect(page.getByRole('status')).toHaveText(`${name} online`));
    };
    await write(page, 'one');
    await expect(onTheirWay(page)).toHaveText([/one: queued/]);
    await signIn('moss');
    await expect(onTheirWay(page)).toHaveCount(0);
    await signIn('dana');
    await expect(onTheirWay(page)).toHaveText([/one: refused as dana/]);
    server.takesNothing = null;
    await pass(page, 25, () => expect(page.getByRole('status')).toHaveText('dana online'));
    expect(heard(server)).toEqual(['one']);
  });
}

test('shut out for a while she finds it waiting', async ({ page, server }) => {
  await write(page, 'one');
  await expect(onTheirWay(page)).toHaveText([/one: queued/]);
  server.turnOut({ code: 'bad_credential' });
  await expect(page.getByRole('status')).toContainText('bad_credential');
  server.refusal = server.takesNothing = null;
  await press(page, 'Come in');
  await expect(onTheirWay(page)).toHaveText([/one: queued/]);
  await pass(page, 25, () => expect(onTheirWay(page)).toHaveCount(0));
  expect(server.items).toHaveLength(2);
});

test('an older page than the server says at once that nothing goes out', async ({
  page,
  server,
}) => {
  await write(page, 'one');
  await expect(onTheirWay(page)).toHaveText([/one: queued/]);
  server.turnOut({ code: 'version', server: 99 });
  await expect(onTheirWay(page)).toHaveText([/one: refused/]);
});

test('what a second tab takes back or sends leaves the first one and is not sent again', async ({
  page,
  server,
  context,
}) => {
  await write(page, 'one');
  await expect(onTheirWay(page)).toHaveText([/one: queued/]);
  await write(page, 'two');
  const other = await context.newPage();
  await other.clock.install({ time: '2026-12-22T13:51:00Z' });
  await open(other, server);
  await expect(onTheirWay(other)).toHaveText([/one: refused/, /two: refused/]);
  await other.getByRole('button', { name: 'Take it back' }).first().click();
  await expect(other.getByLabel('Reply')).toHaveValue('one');
  await expect(onTheirWay(page)).toHaveText([/two: queued/]);
  server.takesNothing = null;
  await pass(page, 25, () => expect(onTheirWay(page)).toHaveCount(0));
  expect(heard(server)).toEqual(['one', 'two']);
  // Pressed there, it would be sent a second time.
  await expect(onTheirWay(other)).toHaveCount(0);
});

test('a second tab that has heard of nothing looks before it sends or takes back', async ({
  page,
  server,
  context,
}) => {
  await write(page, 'one');
  await expect(onTheirWay(page)).toHaveText([/one: queued/]);
  await write(page, 'two');
  const other = await context.newPage();
  await other.addInitScript(() =>
    window.addEventListener('storage', (event) => event.stopImmediatePropagation()),
  );
  await other.clock.install({ time: '2026-12-22T13:51:00Z' });
  await open(other, server);
  await expect(onTheirWay(other)).toHaveText([/one: refused/, /two: refused/]);
  server.takesNothing = null;
  await pass(page, 25, () => expect(onTheirWay(page)).toHaveCount(0));
  expect(heard(server)).toEqual(['one', 'one', 'two']);
  await other.getByRole('button', { name: 'Retry' }).first().click();
  await expect(onTheirWay(other)).toHaveText([/two: refused/]);
  await other.getByRole('button', { name: 'Take it back' }).click();
  await expect(onTheirWay(other)).toHaveCount(0);
  await expect(other.getByLabel('Reply')).toHaveValue('');
  expect(heard(server)).toHaveLength(3);
});

test('after a crash on the way nothing says that it was not posted', async ({ page, server }) => {
  await write(page, 'one');
  await expect(onTheirWay(page)).toHaveText([/one: queued/]);
  server.takesNothing = null;
  server.onAnswer = (call) => call.type !== 'comment';
  // Neither does the line come back before the page is gone.
  server.onHello = () => (server.items.length > 1 ? new Promise(() => undefined) : undefined);
  await pass(page, 25, async () => expect(server.items).toHaveLength(2));
  const kept = await page.evaluate(() =>
    Object.entries(localStorage).filter(([key]) => key.includes('/sent/')),
  );
  expect(kept).toHaveLength(1);
  expect(JSON.parse(String(kept[0]?.[1]))).toMatchObject({ refusal: null });
  server.onAnswer = () => true;
  server.onHello = () => {};
  await page.reload();
  await expect(page.getByTestId('text')).toHaveText(['one']);
  await expect(onTheirWay(page)).toHaveCount(0);
  expect(server.items).toHaveLength(2);
});

test('without an answer to the first one the second goes all the same', async ({
  page,
  server,
}) => {
  await write(page, 'one');
  await expect(onTheirWay(page)).toHaveText([/one: queued/]);
  await write(page, 'two');
  server.takesNothing = null;
  server.onCall = (call) => call.type !== 'comment' || call.body !== 'one';
  await pass(page, 25, () => expect(onTheirWay(page)).toHaveText([/one: unconfirmed/]));
  expect(server.items.map(({ body }) => body)).toEqual(['Refunds fail', 'two']);
});
