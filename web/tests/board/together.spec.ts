// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import type { Item } from '../../src/wire';
import { changePassword, type Server } from './server';
import {
  cutOff,
  feeds,
  letIn,
  post,
  posts,
  press,
  rows,
  silent,
  T,
  test,
  waitOnce,
} from './swarms';

test('two swarms stand in one list, and letting in opens neither', async ({ page, swarms }) => {
  const { platform, support } = swarms;
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Promises', T + 10);
  post(platform, 'heron', 'Night shift', T + 20);
  await page.goto('/together/');
  await expect(posts(page)).toHaveText([
    'Night shift in platform',
    'Promises in support',
    'Refunds fail in platform',
  ]);
  post(support, 'mail-desk', 'One more', T + 30);
  await press(page, '1 new');
  await expect(posts(page).first()).toHaveText('One more in support');
  await expect(page.getByText('support: 1')).toBeVisible();
});

test('the number at a swarm: what came since it was open, not her own, not what she read', async ({
  page,
  swarms,
}) => {
  const { support } = swarms;
  const seen = support.store('heron', null, 'Seen last time');
  support.store('heron', null, 'Night shift');
  support.store('dana', null, 'Her own');
  const read = support.store('heron', null, 'Read in a topic');
  await page.addInitScript(
    (marks) => {
      localStorage.setItem('of/support/dana/opened/swarm/', JSON.stringify(marks.seen));
      localStorage.setItem('of/support/dana/read', JSON.stringify([marks.read]));
    },
    {
      seen: { item: seen.item, posted_at: seen.posted_at },
      read: { item: read.item, posted_at: read.posted_at },
    },
  );
  await page.goto('/together/');
  await expect(page.getByText('support: 1')).toBeVisible();
  support.store('moss', 1, 'A comment is no post');
  await cutOff(page, support);
  support.store('moss', null, 'While the line was down');
  await letIn(page, support);
  await expect(page.getByText('support: 2')).toBeVisible();
});

test('on a slow line none is late before one has answered', async ({ page, swarms }) => {
  const { platform, support } = swarms;
  const held = [platform, support].map((server) => {
    const { promise, resolve } = Promise.withResolvers<boolean>();
    let isAsked = false;
    server.onCall = ({ type }) => {
      if (type !== 'feed') return true;
      isAsked = true;
      return promise;
    };
    return { isAsked: () => isAsked, letGo: () => resolve(true) };
  });
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Promises', T + 10);
  await page.addInitScript(() =>
    localStorage.setItem('of/platform/dana/opened/swarm/', '{"item":0,"posted_at":0}'),
  );
  await page.goto('/together/');
  for (const { isAsked } of held) await expect.poll(isAsked).toBe(true);
  await waitOnce(page);
  held[0]?.letGo();
  await expect(page.getByText('platform: 1')).toBeVisible();
  await expect(posts(page)).toHaveCount(0);
  held[1]?.letGo();
  await expect(posts(page)).toHaveText(['Promises in support', 'Refunds fail in platform']);
});

test('a slow swarm holds up no other, and its posts wait when they come', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  let answer = () => {};
  support.onCall = ({ type }) =>
    type !== 'feed' || new Promise((resolve) => (answer = () => resolve(true)));
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Older', T - 10);
  post(support, 'mail-desk', 'Promises', T + 10);
  await page.addInitScript(() =>
    localStorage.setItem('of/platform/dana/opened/swarm/', '{"item":0,"posted_at":0}'),
  );
  await page.goto('/together/');
  await expect(page.getByText('platform: 1')).toBeVisible();
  await expect(posts(page)).toHaveCount(0);
  await expect(async () => {
    await waitOnce(page);
    await expect(posts(page)).toHaveText(['Refunds fail in platform'], { timeout: 100 });
  }).toPass();
  support.onCall = () => true;
  answer();
  await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();
  await expect(posts(page)).toHaveCount(1);
  await press(page, 'More');
  await expect(posts(page)).toHaveText(['Refunds fail in platform', 'Older in support']);
  await press(page, '1 new');
  await expect(posts(page)).toHaveText([
    'Promises in support',
    'Refunds fail in platform',
    'Older in support',
  ]);
});

test('one swarm is out of reach: more still brings the older posts of the other', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  for (const server of [platform, support]) server.mostRows = 2;
  for (let hour = 0; hour < 4; hour += 1) {
    post(platform, 'heron', `Night ${hour}`, T + 100 * hour);
    post(support, 'mail-desk', `Letter ${hour}`, T + 100 * hour + 50);
  }
  await page.goto('/together/');
  await expect(posts(page)).toHaveText([/Letter 3/, /Night 3/, /Letter 2/]);
  await cutOff(page, support);
  await press(page, 'More');
  await expect(posts(page)).toHaveText([/Letter 3/, /Night 3/, /Letter 2/, /Night 2/]);
  await press(page, 'More');
  await expect(posts(page)).toHaveCount(6);
  await expect(page.getByRole('button', { name: 'More' })).toBeHidden();
  await expect(posts(page).last()).toHaveText('Night 0 in platform');
});

test('a swarm that lets her in no more is out of the list, and in again it is there', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Promises, @dana', T + 10);
  await page.goto('/together/');
  await expect(posts(page)).toHaveCount(2);
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  support.turnOut({ code: 'key_changed' });
  await expect(posts(page)).toHaveText(['Refunds fail in platform']);
  await expect(silent(page)).toHaveText(/^support: {"code":"key_changed"}/);
  await expect(page.getByText('Promises')).toHaveCount(0);
  support.refusal = null;
  await press(page, 'Into support');
  await expect(posts(page)).toHaveText(['Promises, @dana in support', 'Refunds fail in platform']);
});

test('refused while she looks at something else: later nothing old stands in the list', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Promises', T + 10);
  await page.goto('/together/');
  await expect(posts(page)).toHaveCount(2);
  await press(page, 'Leave');
  support.turnOut({ code: 'key_changed' });
  await expect(silent(page)).toHaveText(/^support/);
  support.refusal = null;
  await press(page, 'Into support');
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  await press(page, 'Back');
  await expect(posts(page)).toHaveText(['Promises in support', 'Refunds fail in platform']);
  await rows(page).first().getByRole('button', { name: 'Up' }).click();
  await expect(rows(page).first()).toContainText('for dana');
});

test('another swarm comes in while she reads one alone: nothing moves there', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  platform.mostRows = 2;
  post(platform, 'heron', 'Refunds fail', T);
  await page.goto('/together/');
  await expect(posts(page)).toHaveCount(1);
  await press(page, 'Leave');
  await expect(page.getByText('platform alone: 0 new')).toBeVisible();
  support.turnOut({ code: 'key_changed' });
  await expect(silent(page)).toHaveText(/^support/);
  await platform.stayCut();
  await expect(silent(page).first()).toHaveText(/^platform: unreached/);
  for (let hour = 1; hour < 12; hour += 1) post(platform, 'heron', `Night ${hour}`, T + hour);
  await letIn(page, platform);
  await expect(page.getByText('platform alone: many new')).toBeVisible();
  support.refusal = null;
  await press(page, 'Into support');
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  // One call goes after the other, so whatever was asked before it is answered.
  await press(page, 'Ask');
  await expect.poll(() => platform.calls.at(-1)?.type).toBe('topics');
  await expect(page.getByText('platform alone: many new')).toBeVisible();
  await press(page, 'Back');
  await expect(posts(page)).toHaveText(['Refunds fail in platform']);
  await press(page, 'many new');
  await expect(posts(page).first()).toHaveText('Night 11 in platform');
});

test('another name comes in without a door: nothing of the one before stands there', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Promises', T + 10);
  await page.goto('/together/');
  await rows(page).first().getByRole('button', { name: 'Up' }).click();
  await expect(rows(page).first()).toContainText('for dana');
  // Until moss has her own answer.
  let answer = () => {};
  support.onCall = ({ type }) =>
    type !== 'feed' || new Promise((resolve) => (answer = () => resolve(true)));
  support.name = 'moss';
  await page.evaluate(() => localStorage.setItem('name/support', 'moss'));
  await cutOff(page, support);
  await letIn(page, support);
  await expect(page.getByText('moss in support')).toBeVisible();
  await expect(posts(page)).toHaveText(['Refunds fail in platform']);
  support.onCall = () => true;
  answer();
  // What dana has seen of it, moss has not.
  await expect(page.getByRole('button', { name: '1 new', exact: true })).toBeVisible();
  await expect(posts(page)).toHaveCount(1);
  await press(page, '1 new');
  await expect(posts(page)).toHaveText(['Promises in support', 'Refunds fail in platform']);
});

test('the page is too old for a swarm: what stands there stays', async ({ page, swarms }) => {
  const { platform, support } = swarms;
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Promises', T + 10);
  await page.goto('/together/');
  await expect(posts(page)).toHaveCount(2);
  support.turnOut({ code: 'version', server: 4 });
  await expect.poll(() => support.visitors).toBe(0);
  // It is said once for the whole page, and not of a swarm.
  await expect(silent(page)).toHaveCount(0);
  post(platform, 'heron', 'Night shift', T + 20);
  await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();
  await expect(posts(page)).toHaveText(['Promises in support', 'Refunds fail in platform']);
});

test('signed in under another name in another tab: here too', async ({ page, swarms, context }) => {
  const { support } = swarms;
  support.store('mail-desk', null, 'Promises');
  support.refusal = { code: 'bad_credential' };
  await page.goto('/together/');
  await expect(silent(page)).toHaveText(/^support/);
  support.refusal = null;
  support.name = 'moss';
  const other = await context.newPage();
  await other.goto('/together/index.html');
  await other.evaluate(() => localStorage.setItem('name/support', 'moss'));
  await expect(page.getByText('In: dana in platform, moss in support')).toBeVisible();
  await expect(posts(page)).toHaveText(['Promises in support']);
});

test('signed in in another tab while she reads far down: nothing moves here', async ({
  page,
  swarms,
  context,
}) => {
  const { platform, support } = swarms;
  platform.mostRows = 2;
  for (let hour = 0; hour < 6; hour += 1) post(platform, 'heron', `Night ${hour}`, T + 100 * hour);
  post(support, 'mail-desk', 'Older', T - 100);
  post(support, 'mail-desk', 'Between', T + 350);
  post(support, 'mail-desk', 'Newest', T + 1_000);
  support.refusal = { code: 'bad_credential' };
  await page.goto('/together/');
  await expect(posts(page)).toHaveCount(2);
  await press(page, 'More');
  const read = [/Night 5/, /Night 4/, /Night 3/, /Night 2/];
  await expect(posts(page)).toHaveText(read);
  support.refusal = null;
  support.name = 'moss';
  const other = await context.newPage();
  await other.goto('/together/index.html');
  await other.evaluate(() => localStorage.setItem('name/support', 'moss'));
  await expect(page.getByRole('button', { name: '2 new', exact: true })).toBeVisible();
  await expect(posts(page)).toHaveText(read);
  await press(page, 'More');
  await expect(posts(page)).toHaveText([...read, /Night 1/, /Night 0/, /Older/]);
});

test('signed out in another tab: the swarm is gone here too', async ({ page, swarms, context }) => {
  const { platform, support } = swarms;
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Promises', T + 10);
  await page.goto('/together/');
  await expect(posts(page)).toHaveCount(2);
  const other = await context.newPage();
  await other.goto('/together/index.html');
  await other.evaluate(() => localStorage.removeItem('name/support'));
  await expect(posts(page)).toHaveText(['Refunds fail in platform']);
  await expect.poll(() => support.visitors).toBe(0);
});

test('signed out: what she looked for there is forgotten too', async ({
  page,
  swarms: { support },
}) => {
  post(support, 'mail-desk', 'Promises', T);
  await page.goto('/together/');
  await expect(posts(page)).toHaveCount(1);
  // As whoever remembers what was open there.
  const board = await page.evaluateHandle(() => window.together.session('support').board);
  const words = () => board.evaluate((board) => board?.stood.topics.words);
  await board.evaluate((board) => void (board && (board.stood.topics.words = 'refunds')));
  expect(await words()).toBe('refunds');
  await page.evaluate(() => window.together.forget({ swarm: 'support', name: 'dana' }));
  expect(await words()).toBe('');
});

test('signed out, and only then it refuses her: nothing is written for her again', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Promises', T + 10);
  await page.goto('/together/');
  await expect(posts(page)).toHaveCount(2);
  // As another tab does it, and this one has not heard of it yet.
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage))
      if (key === 'name/support' || key.startsWith('of/support/')) localStorage.removeItem(key);
  });
  support.turnOut({ code: 'key_changed' });
  await expect(posts(page)).toHaveText(['Refunds fail in platform']);
  expect(await page.evaluate(() => localStorage.getItem('of/support/dana/refused'))).toBeNull();
});

test('sent away and back: what she has seen is at its place, and what came meanwhile waits', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Promises', T + 10);
  post(platform, 'heron', 'Night shift', T + 20);
  await page.goto('/together/');
  await expect(posts(page)).toHaveCount(3);
  const change = await changePassword(page, 'support');
  support.turnOut({ code: 'bad_credential' });
  await expect(posts(page)).toHaveText([/Night shift/, /Refunds fail/]);
  // Only once it takes longer than a change of the password.
  await expect(silent(page)).toHaveCount(0);
  await waitOnce(page);
  await expect(silent(page)).toHaveText(/^support: elsewhere/);
  post(support, 'mail-desk', 'Meanwhile', T + 15);
  support.refusal = null;
  await change.end();
  await expect(posts(page)).toHaveText([/Night shift/, /Promises/, /Refunds fail/]);
  await expect(silent(page)).toHaveCount(0);
  await press(page, '1 new');
  await expect(posts(page)).toHaveText([/Night shift/, /Meanwhile/, /Promises/, /Refunds fail/]);
});

test("sent away, and then the cookie is somebody else's: that is a refusal, and she is away no longer", async ({
  page,
  swarms: { support },
}) => {
  await page.goto('/together/');
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  // Asked for once: after a refusal `session` would try again.
  const session = await page.evaluateHandle(() => window.together.session('support'));
  const isAway = () => session.evaluate(({ isAway }) => isAway);
  const change = await changePassword(page, 'support');
  support.turnOut({ code: 'bad_credential' });
  await expect.poll(isAway).toBe(true);
  support.refusal = null;
  support.name = 'moss';
  await change.end();
  await expect(silent(page)).toHaveText(/foreign/);
  expect(await isAway()).toBe(false);
});

test('as many are open as may be: that is the reason, and what is loaded stays', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Promises', T + 10);
  await page.goto('/together/');
  await expect(posts(page)).toHaveCount(2);
  support.refusal = { code: 'over_limit', limit: 'connections', seconds: 45 };
  await support.cut();
  await expect(silent(page)).toHaveText(/^support: (unreached|crowded)/);
  await waitOnce(page);
  await expect(silent(page)).toHaveText(/^support: crowded/);
  await expect(posts(page)).toHaveCount(2);
  support.refusal = null;
  await page.clock.runFor(5_000);
  await expect(silent(page)).toHaveCount(0);
});

test('at its door a swarm gets no line, also when another tab signs in there', async ({
  page,
  swarms: { support },
  context,
}) => {
  let knocks = 0;
  support.onHello = () => (knocks += 1);
  support.name = 'moss';
  await page.goto('/together/?door=support');
  await expect(page.getByText('In: dana in platform')).toBeVisible();
  const other = await context.newPage();
  await other.goto('/together/index.html');
  const later = page.waitForEvent('websocket');
  await other.evaluate(() => {
    localStorage.setItem('name/support', 'moss');
    localStorage.setItem('name/later', 'moss');
  });
  await later;
  expect(knocks).toBe(0);
  await page.evaluate(() => window.together.standAt(null));
  await expect(page.getByText('In: dana in platform, moss in support')).toBeVisible();
  // Only whoever opens it says so.
  expect(await page.evaluate(() => localStorage.getItem('last'))).toBe('platform');
});

test('refused, and another tab signs in while she stands at the door: she is in once she goes on', async ({
  page,
  swarms: { support },
  context,
}) => {
  support.refusal = { code: 'bad_credential' };
  await page.goto('/together/');
  await expect(silent(page)).toHaveText(/^support/);
  await page.evaluate(() => window.together.standAt('support'));
  support.refusal = null;
  support.name = 'moss';
  const other = await context.newPage();
  await other.goto('/together/index.html');
  await other.evaluate(() => localStorage.setItem('name/support', 'moss'));
  await expect.poll(() => page.evaluate(() => localStorage.getItem('name/support'))).toBe('moss');
  await expect(silent(page)).toHaveCount(1);
  await page.evaluate(() => window.together.standAt(null));
  await expect(page.getByText('In: dana in platform, moss in support')).toBeVisible();
});

test('another tab signs somebody else in: here it is his with the next page, and not before', async ({
  page,
  swarms: { support },
  context,
}) => {
  await page.goto('/together/');
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  support.name = 'moss';
  const other = await context.newPage();
  await other.goto('/together/index.html');
  const later = page.waitForEvent('websocket');
  await other.evaluate(() => {
    localStorage.setItem('name/support', 'moss');
    localStorage.setItem('name/later', 'moss');
  });
  await later;
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  await page.evaluate(() => window.together.standAt(null));
  await expect(page.getByText('In: dana in platform, moss in support')).toBeVisible();
  expect(support.visitors).toBe(1);
});

test('a swarm that has refused her is not asked again with every page', async ({
  page,
  swarms: { support },
}) => {
  let knocks = 0;
  support.onHello = () => (knocks += 1);
  support.refusal = { code: 'key_changed' };
  await page.goto('/together/');
  await expect(silent(page)).toHaveText(/^support/);
  await page.evaluate(() => {
    window.together.standAt('platform');
    window.together.standAt(null);
  });
  support.refusal = null;
  await press(page, 'Into support');
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  expect(knocks).toBe(2);
});

test('the door lets another name in while a line is open: nobody goes on as the one before', async ({
  page,
  swarms: { support },
}) => {
  await page.goto('/together/');
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  support.name = 'moss';
  await page.evaluate(() => {
    localStorage.setItem('name/support', 'moss');
    window.together.standAt('support');
    window.together.letIn('support');
  });
  await expect(page.getByText('In: dana in platform, moss in support')).toBeVisible();
  await expect.poll(() => support.visitors).toBe(1);
});

test('a line that rests at the door comes back once she goes on, whichever way', async ({
  page,
  swarms: { support },
}) => {
  let knocks = 0;
  support.onHello = () => (knocks += 1);
  await page.goto('/together/');
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  await page.evaluate(() => {
    window.together.session('support').rest();
    window.together.standAt('support');
  });
  await expect.poll(() => support.visitors).toBe(0);
  await page.evaluate(() => window.together.standAt(null));
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  await page.evaluate(() => window.together.standAt(null));
  expect(knocks).toBe(2);
});

test('only a swarm whose topics somebody looks at is asked for them by the clock', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  for (const server of [platform, support])
    for (const title of ['One', 'Two']) post(server, 'heron', title, T);
  const asked = ({ calls }: Server) => calls.filter(({ type }) => type === 'topics').length;
  /** In steps, or no word of the servers would come through and the lines would count as dead. */
  const aMinute = async () => {
    for (let second = 0; second < 65; second += 5) {
      await page.clock.runFor(5_000);
      // One call goes after the other, so whatever was asked before these is there.
      await page.evaluate(() =>
        Promise.all(window.together.boards.map((board) => board.ask({ type: 'subscriptions' }))),
      );
    }
  };
  await page.goto('/together/');
  await expect(posts(page)).toHaveCount(4);
  await press(page, 'Topics');
  await expect(page.getByText('1 topics')).toBeVisible();
  expect(asked(platform)).toBe(1);
  await aMinute();
  expect(asked(platform)).toBeGreaterThan(1);
  await press(page, 'Topics');
  await expect(page.getByText('1 topics')).toHaveCount(0);
  const before = asked(platform);
  await aMinute();
  expect([asked(platform), asked(support)]).toEqual([before, 0]);
});

test('read or opened in another tab: the number here is less', async ({
  page,
  swarms: { support },
  context,
}) => {
  const markOf = ({ item, posted_at }: Item) => ({ item, posted_at });
  const [first, second, third] = ['One', 'Two', 'Three'].map((title, at) =>
    markOf(post(support, 'heron', title, T + at)),
  );
  await page.addInitScript(() => {
    const none = JSON.stringify({ item: 0, posted_at: 0 });
    localStorage.setItem('of/support/dana/opened/swarm/', none);
  });
  await page.goto('/together/');
  await expect(page.getByText('support: 3')).toBeVisible();
  const other = await context.newPage();
  await other.goto('/together/index.html');
  const write = (what: string, value: unknown) =>
    other.evaluate(([key, text]) => localStorage.setItem(key, text), [
      `of/support/dana/${what}`,
      JSON.stringify(value),
    ] as const);
  await write('opened/swarm/', first);
  await expect(page.getByText('support: 2')).toBeVisible();
  await write('read', [second]);
  await expect(page.getByText('support: 1')).toBeVisible();
  await write('opened/swarm/', third);
  await expect(page.getByText('support: 0')).toBeVisible();
});

test('opened while the browser has no room: it does not count as new again', async ({
  page,
  swarms: { support },
}) => {
  post(support, 'heron', 'One', T);
  await page.addInitScript(() => {
    const none = JSON.stringify({ item: 0, posted_at: 0 });
    localStorage.setItem('of/support/dana/opened/swarm/', none);
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await page.goto('/together/');
  await expect(page.getByText('support: 1')).toBeVisible();
  const news = await page.evaluate(() => {
    const list = window.together.session('support').board?.list({ type: 'swarm' }, '');
    list?.opened();
    window.dispatchEvent(new Event('focus'));
    return list?.news;
  });
  expect(news).toBe(0);
});

test('something is on its way in one of them, until it is stored', async ({
  page,
  swarms: { support },
}) => {
  post(support, 'mail-desk', 'Promises', T);
  await page.goto('/together/');
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  const isUnsettled = () => page.evaluate(() => window.together.isUnsettled);
  expect(await isUnsettled()).toBe(false);
  const { promise, resolve } = Promise.withResolvers<boolean>();
  support.onCall = ({ type }) => type !== 'comment' || promise;
  await page.evaluate(() => {
    const call = { type: 'comment', to: 1, body: 'I can call them', files: [] } as const;
    window.together.session('support').board?.send(call, 1);
  });
  expect(await isUnsettled()).toBe(true);
  resolve(true);
  await expect.poll(isUnsettled).toBe(false);
});

test('a feed of hers is to end as soon as there is a line', async ({
  page,
  swarms: { support },
}) => {
  support.feeds.set('morning', { topics: ['mail'], authors: [], posts: [], everything: false });
  await page.goto('/together/');
  const isUnsettled = () => page.evaluate(() => window.together.isUnsettled);
  const isKnown = () =>
    page.evaluate(() => window.together.session('support').board?.feeds?.has('morning'));
  await expect.poll(isKnown).toBe(true);
  expect(await isUnsettled()).toBe(false);
  const { promise, resolve } = Promise.withResolvers<boolean>();
  support.onCall = ({ type }) => type !== 'unsubscribe' || promise;
  await page.evaluate(() => {
    const presses = window.together.session('support').mine?.presses;
    void presses?.of('morning')?.shaping.end('morning');
  });
  expect(await isUnsettled()).toBe(true);
  resolve(true);
  await expect.poll(isUnsettled).toBe(false);
  expect(support.feeds.size).toBe(0);
});

test('a feed that is begun or changed is named when she signs out, but not of a closed swarm', async ({
  page,
  swarms: { support },
}) => {
  const about = (topic: string) => ({ topics: [topic], authors: [], posts: [], everything: false });
  support.feeds.set('morning', about('mail'));
  await page.goto('/together/');
  const isKnown = () =>
    page.evaluate(() => window.together.session('support').board?.feeds?.has('morning') ?? false);
  await expect.poll(isKnown).toBe(true);
  const stake = () => page.evaluate(() => window.together.stake(['support']));
  const take = (name: string | null) =>
    page.evaluate(
      ([name, part]) => {
        const sentence = window.together.session('support').mine?.presses.of(name);
        window.leave = sentence?.attend(() => {});
        sentence?.shaping.take(part);
      },
      [name, about('refunds')] as const,
    );
  const nothing = { stake: 'nothing', hasFeed: false, changed: [] };
  expect(await stake()).toMatchObject(nothing);
  await take('morning');
  expect(await stake()).toMatchObject({ ...nothing, changed: ['morning'] });
  await page.evaluate(() => window.leave?.());
  expect(await stake()).toMatchObject(nothing);
  // An agent changes it while she looks at it.
  await page.evaluate(async (add) => {
    const { mine } = window.together.session('support');
    window.leave = mine?.presses.of('morning')?.attend(() => {});
    await mine?.ask({ type: 'subscribe', name: 'morning', add });
  }, about('payments'));
  expect(await stake()).toMatchObject(nothing);
  await page.evaluate(() => window.leave?.());
  await take(null);
  expect(await stake()).toMatchObject({ ...nothing, hasFeed: true });
  await take('morning');
  expect(await stake()).toMatchObject({ ...nothing, hasFeed: true, changed: ['morning'] });
  await page.reload();
  await expect.poll(isKnown).toBe(true);
  await take('morning');
  expect(await stake()).toMatchObject({ ...nothing, hasFeed: true, changed: ['morning'] });
  support.turnOut({ code: 'swarm_closed' });
  await expect(silent(page)).toHaveText(/swarm_closed/);
  expect(await stake()).toMatchObject(nothing);
});

test('two feeds are changed while the first still waits for its Keep: both are named, and one name once', async ({
  page,
  swarms: { platform, support },
}) => {
  const about = (topic: string) => ({ topics: [topic], authors: [], posts: [], everything: false });
  for (const { feeds } of [platform, support])
    for (const name of ['evening', 'morning']) feeds.set(name, about('mail'));
  await page.goto('/together/');
  const known = () =>
    page.evaluate(() => window.together.boards.filter(({ feeds }) => feeds?.size === 2).length);
  await expect.poll(known).toBe(2);
  const held = Promise.withResolvers<boolean>();
  support.onCall = () => held.promise;
  await page.evaluate((part) => {
    const change = (swarm: string, name: string) => {
      const sentence = window.together.session(swarm).mine?.presses.of(name);
      const leave = sentence?.attend(() => {});
      sentence?.shaping.take(part);
      return { sentence, leave };
    };
    const { sentence, leave } = change('support', 'morning');
    void sentence?.shaping.keep();
    leave?.();
    change('support', 'evening');
    change('platform', 'morning');
  }, about('refunds'));
  const changed = (...swarms: string[]) =>
    page.evaluate((swarms) => window.together.stake(swarms).changed, swarms);
  expect((await changed('support')).toSorted()).toEqual(['evening', 'morning']);
  expect((await changed('platform', 'support')).toSorted()).toEqual(['evening', 'morning']);
  expect(await changed('platform')).toEqual(['morning']);
  held.resolve(true);
  await expect.poll(() => changed('support')).toEqual(['evening']);
});

test('the feed is that of whoever stands here and not of who signed in elsewhere, and of both only that of the open one', async ({
  page,
  swarms: { support },
}) => {
  await page.goto('/together/');
  await expect.poll(() => page.evaluate(() => window.together.boards.length)).toBe(2);
  const begin = (key: string) =>
    page.evaluate((key) => localStorage.setItem(`of/${key}/sentence`, '{}'), key);
  const hasFeed = (...swarms: string[]) =>
    page.evaluate((swarms) => window.together.stake(swarms).hasFeed, swarms);
  await page.evaluate(() => localStorage.setItem('name/support', 'moss'));
  await begin('support/moss');
  expect(await hasFeed('support')).toBe(false);
  await begin('support/dana');
  expect(await hasFeed('support')).toBe(true);
  support.turnOut({ code: 'swarm_closed' });
  await expect(silent(page)).toHaveText(/swarm_closed/);
  expect(await hasFeed('platform', 'support')).toBe(false);
  await begin('platform/dana');
  expect(await hasFeed('platform', 'support')).toBe(true);
});

test('no room for a begun feed: closing the page would lose it, and it is no text', async ({
  page,
}) => {
  await page.goto('/together/');
  const isKnown = () =>
    page.evaluate(() => (window.together.session('support').board?.feeds ?? null) !== null);
  await expect.poll(isKnown).toBe(true);
  await page.evaluate(() => {
    const { setItem } = Storage.prototype;
    Storage.prototype.setItem = function (key, value) {
      if (key.endsWith('/sentence')) throw new Error('full');
      setItem.call(this, key, value);
    };
    const part = { topics: ['refunds'], authors: [], posts: [], everything: false };
    window.together.session('support').mine?.presses.of(null)?.shaping.take(part);
  });
  expect(await page.evaluate(() => window.together.unkept)).toBe('words');
  expect(await page.evaluate(() => window.together.stake(['support']))).toMatchObject({
    stake: 'nothing',
    hasFeed: true,
  });
});

test('the answer is slow once the other tab is done: only a try that fails is no connection', async ({
  page,
  swarms: { support },
}) => {
  await page.goto('/together/');
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  const change = await changePassword(page, 'support');
  support.turnOut({ code: 'bad_credential' });
  await expect(page.getByText('dana in support')).toHaveCount(0);
  await waitOnce(page);
  await expect(silent(page)).toHaveText(/^support: elsewhere/);
  support.refusal = null;
  const [knock, answer] = [Promise.withResolvers<null>(), Promise.withResolvers<boolean>()];
  support.onHello = () => {
    knock.resolve(null);
    return answer.promise;
  };
  await change.end();
  await knock.promise;
  await expect(silent(page)).toHaveText(/^support: elsewhere/);
  answer.resolve(false);
  await expect(silent(page)).toHaveText(/^support: unreached/);
});

test('a swarm whose line rests at its door holds up no other', async ({ page, swarms }) => {
  const { platform, support } = swarms;
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Promises', T + 10);
  await page.goto('/together/');
  await expect(posts(page)).toHaveCount(2);
  await press(page, 'Leave');
  await page.evaluate(() => {
    window.together.standAt('support');
    window.together.session('support').rest();
  });
  await press(page, 'Back');
  await expect(posts(page)).toHaveText(['Refunds fail in platform']);
});

test('there is room again, and her password is another one: too many are no longer the reason', async ({
  page,
  swarms: { support },
}) => {
  await page.goto('/together/');
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  support.refusal = { code: 'over_limit', limit: 'connections', seconds: 45 };
  await support.cut();
  await expect(silent(page)).toHaveText(/^support: (unreached|crowded)/);
  await waitOnce(page);
  await expect(silent(page)).toHaveText(/^support: crowded/);
  await changePassword(page, 'support');
  support.refusal = { code: 'bad_credential' };
  await page.clock.runFor(5_000);
  await expect(silent(page)).toHaveCount(0);
  await waitOnce(page);
  await expect(silent(page)).toHaveText(/^support: elsewhere/);
});

test('no connection from the first try on: nobody waits for it, and her words are known', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  post(platform, 'heron', 'Refunds fail', T);
  support.onHello = () => false;
  await page.addInitScript(() => {
    const text = { title: '', body: 'I can call the hotel', topics: [], new_topics: [] };
    const draft = { ...text, to: null, changedAt: 1 };
    localStorage.setItem('of/support/dana/draft/1/1797000000', JSON.stringify(draft));
  });
  await page.goto('/together/');
  await expect(silent(page)).toHaveText(/^support: unreached\s+with words of hers/);
  await expect(posts(page)).toHaveText(['Refunds fail in platform']);
});

test('her own from elsewhere are not new, by the name she has in each swarm', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  support.name = 'moss';
  await page.addInitScript(() => localStorage.setItem('name/support', 'moss'));
  post(platform, 'heron', 'Refunds fail', T);
  await page.goto('/together/');
  await expect(page.getByText('In: dana in platform, moss in support')).toBeVisible();
  await expect(posts(page)).toHaveCount(1);
  post(platform, 'dana', 'By an agent of hers', T + 10);
  post(support, 'moss', 'By another one', T + 20);
  post(support, 'dana', 'By somebody else', T + 30);
  await expect(page.getByRole('button', { name: '1 new', exact: true })).toBeVisible();
  await expect.poll(() => support.items.length).toBe(2);
  await press(page, '1 new');
  await expect(posts(page)).toHaveCount(4);
});

test.describe('a post she follows has one row in the common Inbox', () => {
  const inbox = (page: Page) => page.getByRole('list', { name: 'Inbox' }).getByRole('listitem');
  const NEWEST = ['No double refresh in platform', 'Promises, @dana in support'];

  test.beforeEach(async ({ page, swarms: { platform, support } }) => {
    platform.following = [1];
    post(platform, 'heron', 'Refunds fail', T);
    platform.store('heron', 1, 'The lock is live');
    post(support, 'mail-desk', 'Promises, @dana', T + 10);
    await page.goto('/together/');
    await expect(inbox(page)).toHaveText([
      'The lock is live in platform',
      'Promises, @dana in support',
    ]);
  });

  test('the newer comment waits, and takes its place', async ({ page, swarms }) => {
    swarms.platform.store('moss', 1, 'No double refresh');
    await expect(page.getByRole('button', { name: '1 new in the inbox' })).toBeVisible();
    await expect(inbox(page)).toHaveCount(2);
    await press(page, '1 new in the inbox');
    await expect(inbox(page)).toHaveText(NEWEST);
  });

  test('another swarm comes in while the newer comment waits: it goes on waiting', async ({
    page,
    swarms,
  }) => {
    const { platform, support } = swarms;
    support.turnOut({ code: 'key_changed' });
    await expect(inbox(page)).toHaveCount(1);
    platform.store('moss', 1, 'No double refresh');
    await expect(page.getByRole('button', { name: '1 new in the inbox' })).toBeVisible();
    support.refusal = null;
    await press(page, 'Into support');
    await expect(inbox(page)).toHaveText([
      'The lock is live in platform',
      'Promises, @dana in support',
    ]);
    await page.getByRole('button', { name: 'new in the inbox' }).click();
    await expect(inbox(page)).toHaveText(NEWEST);
  });

  test('the list is made anew while the newer comment waits', async ({ page, swarms }) => {
    const { platform, support } = swarms;
    await press(page, 'Leave');
    support.turnOut({ code: 'key_changed' });
    await expect(silent(page)).toHaveText(/^support/);
    const asked = feeds(platform);
    platform.store('moss', 1, 'No double refresh');
    await expect.poll(() => feeds(platform)).toBeGreaterThan(asked);
    // One call goes after the other, so its answer is there.
    await press(page, 'Ask');
    await expect.poll(() => platform.calls.at(-1)?.type).toBe('topics');
    support.refusal = null;
    await press(page, 'Into support');
    await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
    await press(page, 'Back');
    await expect(inbox(page)).toHaveText(NEWEST);
  });
});
