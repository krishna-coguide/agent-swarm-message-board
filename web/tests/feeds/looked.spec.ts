// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test as base } from '@playwright/test';
import { NOTHING } from '../../src/feeds/parts';
import type { Follows } from '../../src/wire';
import { Server } from '../board/server';

const about = (...topics: string[]): Follows => ({ ...NOTHING, topics });
const KEY = 'of/atlas/dana/opened/subscription/morning';

const test = base.extend<{ server: Server }>({
  server: [
    async ({ page }, use) => {
      const server = new Server();
      server.store('heron', null, 'Old release', ['releases']);
      server.store('pip', null, 'Old price', ['pricing']);
      server.feeds.set('morning', about('releases'));
      await server.open(page);
      await page.goto('/feeds/');
      await expect.poll(() => page.evaluate(() => window.session.board?.feeds?.size)).toBe(1);
      // The side counts what is new in the swarm.
      await page.evaluate(() => void window.lookAt(null));
      await expect
        .poll(() => page.evaluate(() => window.session.board?.row(2)?.listed.item))
        .toBe(2);
      await use(server);
    },
    { auto: true },
  ],
});

const look = async (page: Page, count: number) => {
  await page.evaluate(() => void (window.listed = window.lookAt('morning')));
  await expect.poll(() => page.evaluate(() => window.listed.rows)).toHaveLength(count);
};
const opened = (page: Page) => page.evaluate(() => window.listed.opened());
const news = (page: Page) => page.evaluate(() => window.listed.news);
const waiting = (page: Page) => page.evaluate(() => window.listed.waiting);
const lookedAt = (page: Page) =>
  page.evaluate(() => window.session.board?.lastOpened('morning')?.looked ?? null);
const add = (page: Page, topic: string) =>
  page.evaluate(
    async (add) =>
      void (await window.session.board?.ask({ type: 'subscribe', name: 'morning', add })),
    about(topic),
  );

/** The mark of an earlier visit, right behind the first post. */
const keepMark = (page: Page, server: Server, more: object = {}) =>
  page.evaluate(([key, kept]) => localStorage.setItem(key, kept), [
    KEY,
    JSON.stringify({ item: 1, posted_at: server.items[0]?.posted_at, ...more }),
  ] as const);
const reopen = async (page: Page, count: number) => {
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.session.board?.feeds?.size)).toBe(1);
  await look(page, count);
};

test('a word added later brings no old post as a new one', async ({ page, server }) => {
  await keepMark(page, server);
  await look(page, 1);
  await opened(page);
  await add(page, 'pricing');
  await expect.poll(() => page.evaluate(() => window.listed.rows)).toHaveLength(2);
  expect(await news(page)).toEqual([]);
  // After she looked, and nobody has opened the list since.
  server.store('pip', null, 'New refund', ['refunds']);
  await expect.poll(() => page.evaluate(() => window.session.board?.row(3)?.listed.item)).toBe(3);
  await add(page, 'refunds');
  await expect.poll(() => page.evaluate(() => window.listed.rows)).toHaveLength(3);
  expect(await news(page)).toEqual(['New refund']);
});

test('nor when the page knows of it only by its topic', async ({ page, server }) => {
  server.store('pip', null, 'Old refund', ['refunds']);
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.session.board?.feeds?.size)).toBe(1);
  await page.evaluate(async () => void (await window.session.board?.ask({ type: 'topics' })));
  expect(await page.evaluate(() => window.session.board?.row(3))).toBeUndefined();
  await look(page, 1);
  await opened(page);
  await add(page, 'refunds');
  await expect.poll(() => page.evaluate(() => window.listed.rows)).toHaveLength(2);
  expect(await news(page)).toEqual([]);
});

const hearTopics = (page: Page) =>
  page.evaluate(async () => void (await window.session.board?.ask({ type: 'topics' })));

test('nor when she opens it directly, and what else is there is heard of only then', async ({
  page,
  server,
}) => {
  await keepMark(page, server);
  await reopen(page, 1);
  await opened(page);
  const looked = await lookedAt(page);
  await hearTopics(page);
  const mark = () => page.evaluate(() => window.session.board?.lastOpened('morning')?.item);
  await expect.poll(mark).toBe(2);
  expect(await lookedAt(page)).toBe(looked);
  await add(page, 'pricing');
  await expect.poll(() => page.evaluate(() => window.listed.rows)).toHaveLength(2);
  expect(await news(page)).toEqual([]);
});

/** Opened directly. The page learns only after `meanwhile` what else there is in the swarm. */
async function lookDirectly(
  page: Page,
  server: Server,
  meanwhile: () => Promise<void>,
): Promise<void> {
  await keepMark(page, server);
  await reopen(page, 1);
  await opened(page);
  await meanwhile();
  await hearTopics(page);
  await page.evaluate(async () => {
    for (let i = 0; i < 4; i += 1) await window.session.board?.ask({ type: 'names', start: 'x' });
  });
  await add(page, 'pricing');
}
const hears = (page: Page, item: number) =>
  expect
    .poll(() => page.evaluate((item) => window.session.board?.row(item)?.listed.item, item))
    .toBe(item);

test('opened directly, what comes before the page knows what else there is stays new, and only that', async ({
  page,
  server,
}) => {
  await lookDirectly(page, server, async () => {
    for (const title of ['New price', 'Newer price']) server.store('pip', null, title, ['pricing']);
    await hears(page, 4);
  });
  await expect.poll(() => page.evaluate(() => window.listed.rows)).toHaveLength(4);
  expect(await news(page)).toEqual(['Newer price', 'New price']);
});

test('also if the feed itself brings one after it', async ({ page, server }) => {
  await lookDirectly(page, server, async () => {
    server.store('pip', null, 'New price', ['pricing']);
    server.store('heron', null, 'New release', ['releases']);
    await expect.poll(() => waiting(page)).toBe(1);
  });
  await expect.poll(() => page.evaluate(() => window.listed.rows)).toHaveLength(4);
  expect(await news(page)).toEqual(expect.arrayContaining(['New release', 'New price']));
});

test('and what is posted while the line is down', async ({ page, server }) => {
  await lookDirectly(page, server, async () => {
    server.onHello = () => false;
    await server.cut();
    await expect
      .poll(() => page.evaluate(() => window.session.mine?.offlineSince ?? null))
      .not.toBe(null);
    server.store('pip', null, 'New price', ['pricing']);
    server.onHello = () => true;
    await expect.poll(() => page.evaluate(() => window.session.board?.feeds?.size)).toBe(1);
  });
  await expect.poll(() => page.evaluate(() => window.listed.rows)).toHaveLength(3);
  expect(await news(page)).toContain('New price');
});

test('nor when it was posted while the line was down', async ({ page, server }) => {
  await reopen(page, 1);
  await hearTopics(page);
  await opened(page);
  server.onHello = () => false;
  await server.cut();
  await expect
    .poll(() => page.evaluate(() => window.session.mine?.offlineSince ?? null))
    .not.toBe(null);
  server.store('heron', null, 'New release', ['releases']);
  server.store('pip', null, 'New price', ['pricing']);
  server.onHello = () => true;
  await expect.poll(() => waiting(page)).toBe(1);
  await page.evaluate(() => window.listed.letIn());
  await hearTopics(page);
  const mark = () => page.evaluate(() => window.session.board?.lastOpened('morning')?.item);
  await expect.poll(mark).toBe(4);
});

test('looked at without a line: what was posted since that broke is new, and so she looked no later', async ({
  page,
  server,
}) => {
  await look(page, 1);
  await opened(page);
  const before = await page.evaluate(() => Date.now());
  await opened(page);
  expect(await lookedAt(page)).toBeGreaterThanOrEqual(before);
  server.onHello = () => false;
  await server.cut();
  const offlineSince = () => page.evaluate(() => window.session.mine?.offlineSince ?? null);
  await expect.poll(offlineSince).not.toBe(null);
  const since = await offlineSince();
  server.store('heron', null, 'New release', ['releases']);
  const lookLater = async (ms: number) => {
    await page.waitForFunction((until) => Date.now() > until, (since ?? 0) + ms);
    await opened(page);
  };
  await lookLater(50);
  expect(await lookedAt(page)).toBe(since);
  // She goes away and comes back, and looks once more.
  await page.evaluate(() => window.listed.stop());
  await look(page, 1);
  await lookLater(100);
  expect(await lookedAt(page)).toBe(since);
  server.onHello = () => true;
  await expect.poll(offlineSince).toBe(null);
  await reopen(page, 2);
  expect(await news(page)).toEqual(['New release']);
});

test('opened directly, what waits stays new', async ({ page, server }) => {
  await reopen(page, 1);
  await opened(page);
  server.store('heron', null, 'New release', ['releases']);
  await expect.poll(() => waiting(page)).toBe(1);
  await hearTopics(page);
  await page.evaluate(async () => {
    await window.session.board?.ask({ type: 'names', start: 'x' });
    await window.session.board?.ask({ type: 'names', start: 'x' });
  });
  await reopen(page, 2);
  expect(await news(page)).toEqual(['New release']);
});

test('nor does one in a feed that this browser has never opened', async ({ page }) => {
  await look(page, 1);
  await add(page, 'pricing');
  await expect.poll(() => page.evaluate(() => window.listed.rows)).toHaveLength(2);
  expect(await news(page)).toEqual([]);
});

test('what waits below her own new post stays new', async ({ page, server }) => {
  await look(page, 1);
  await opened(page);
  server.store('heron', null, 'New release', ['releases']);
  await expect.poll(() => waiting(page)).toBe(1);
  await page.evaluate(() => {
    const call = { title: 'Mine', body: '', topics: ['releases'] };
    window.session.board?.send({ ...call, type: 'post', new_topics: [], files: [] }, null);
  });
  await expect.poll(() => page.evaluate(() => window.listed.rows)).toEqual(['Mine', 'Old release']);
  await opened(page);
  await reopen(page, 3);
  expect(await news(page)).toEqual(['New release']);
});

test('she opens it while half of the answer is here: what it brings stays new', async ({
  page,
  server,
}) => {
  await look(page, 1);
  await opened(page);
  await page.evaluate(() => window.listed.stop());
  server.mostRows = 2;
  for (const name of ['one', 'two', 'three']) server.store('heron', null, name, ['releases']);
  await expect.poll(() => page.evaluate(() => window.session.board?.row(5)?.listed.item)).toBe(5);
  const { promise, resolve } = Promise.withResolvers<boolean>();
  let isHalf = false;
  server.onCall = (call) => {
    if (call.type !== 'feed' || call.source.type !== 'choices' || !call.before) return true;
    isHalf = true;
    return promise;
  };
  await look(page, 1);
  await expect.poll(() => isHalf).toBe(true);
  await opened(page);
  resolve(true);
  await expect.poll(() => waiting(page)).toBe(3);
  server.mostRows = 50;
  await reopen(page, 4);
  expect(await news(page)).toEqual(['three', 'two', 'one']);
});

test('so many came that the list starts anew: she has looked all the same', async ({
  page,
  server,
}) => {
  await look(page, 1);
  await opened(page);
  await page.evaluate(() => window.listed.stop());
  server.mostRows = 2;
  for (let count = 0; count < 12; count += 1) server.store('heron', null, 'more', ['releases']);
  await look(page, 1);
  await expect.poll(() => waiting(page)).toBe('many');
  await page.evaluate(() => window.listed.letIn());
  await expect.poll(() => page.evaluate(() => window.listed.rows)).toEqual(['more', 'more']);
  expect(await lookedAt(page)).toBeGreaterThan(0);
});

test('so many came and then it ended: they can still be let in, once', async ({ page, server }) => {
  await look(page, 1);
  await page.evaluate(() => window.listed.stop());
  server.mostRows = 2;
  for (let count = 0; count < 12; count += 1) server.store('heron', null, 'more', ['releases']);
  await look(page, 1);
  await expect.poll(() => waiting(page)).toBe('many');
  server.feeds.delete('morning');
  await page.evaluate(async () => {
    await window.session.board?.ask({ type: 'subscriptions' });
    window.listed.letIn();
  });
  await expect.poll(() => page.evaluate(() => window.listed.rows)).toEqual(['more', 'more']);
  server.store('heron', null, 'after the end', ['releases']);
  await page.evaluate(async () => void (await window.session.board?.ask({ type: 'topics' })));
  expect(await waiting(page)).toBe(0);
});

test('what waits stays new, also below a later post on something else', async ({
  page,
  server,
}) => {
  await look(page, 1);
  await opened(page);
  server.store('heron', null, 'New release', ['releases']);
  await expect.poll(() => waiting(page)).toBe(1);
  server.store('pip', null, 'New price', ['pricing']);
  await expect.poll(() => page.evaluate(() => window.session.board?.row(4)?.listed.item)).toBe(4);
  await opened(page);
  await reopen(page, 2);
  expect(await news(page)).toEqual(['New release']);
});

test('what is heard of while the question is under way stays new', async ({ page, server }) => {
  let isLate = false;
  server.onAnswer = (call) => {
    if (call.type === 'feed' && call.source.type === 'choices' && !isLate) {
      isLate = true;
      // The server has looked, and tells of this one before its answer goes out.
      server.store('heron', null, 'New release', ['releases']);
    }
    return true;
  };
  await look(page, 1);
  await opened(page);
  await expect.poll(() => waiting(page)).toBe(1);
  await reopen(page, 2);
  expect(await news(page)).toEqual(['New release']);
});

test('only she who opens it has looked, and each time anew', async ({ page }) => {
  await look(page, 1);
  expect(await lookedAt(page)).toBe(null);
  await opened(page);
  const first = Number(await lookedAt(page));
  expect(first).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => Date.now())).toBeGreaterThan(first);
  // Nothing has come, and yet she has looked.
  await opened(page);
  expect(Number(await lookedAt(page))).toBeGreaterThan(first);
});

test('made here, nothing in it is new, and she has never looked', async ({ page, server }) => {
  await page.evaluate(() => window.session.board?.made('morning'));
  expect(await lookedAt(page)).toBe('made');
  await look(page, 1);
  expect(await news(page)).toEqual([]);
  expect(await lookedAt(page)).toBe('made');
  server.store('heron', null, 'New release', ['releases']);
  await expect.poll(() => waiting(page)).toBe(1);
  await opened(page);
  expect(await lookedAt(page)).toBeGreaterThan(0);
});

for (const [what, kept] of [
  ['an older page', {}],
  ['a later page', { looked: { at: 'noon' }, colour: 'moss' }],
] as const)
  test(`what ${what} has kept still says what is new`, async ({ page, server }) => {
    server.store('heron', null, 'New release', ['releases']);
    await keepMark(page, server, kept);
    await look(page, 2);
    expect(await lookedAt(page)).toBe(null);
    expect(await news(page)).toEqual(['New release']);
  });

test('ended and made anew here while the old list is still there', async ({ page, server }) => {
  await look(page, 1);
  await opened(page);
  server.store('heron', null, 'New release', ['releases']);
  await expect.poll(() => waiting(page)).toBe(1);
  await page.evaluate(() => window.session.board?.made('morning'));
  const source = { type: 'subscription', name: 'morning' } as const;
  const count = () =>
    page.evaluate((source) => window.session.board?.list(source, '').news, source);
  expect(await count()).toBe(0);
});

test('changed elsewhere while she stays at the old list: what is posted under the new word is new', async ({
  page,
  server,
}) => {
  await keepMark(page, server);
  await reopen(page, 1);
  await page.evaluate(() => window.listed.stay());
  await opened(page);
  // The feed is changed elsewhere, and somebody posts under the new word. She still stays at the old list.
  server.feeds.set('morning', about('releases', 'refunds'));
  await page.evaluate(
    async () => void (await window.session.board?.ask({ type: 'subscriptions' })),
  );
  server.store('pip', null, 'New refund', ['refunds']);
  await hearTopics(page);
  await page.evaluate(async () => {
    for (let i = 0; i < 3; i += 1) await window.session.board?.ask({ type: 'names', start: 'x' });
  });
  await page.evaluate(() => window.listed.stop());
  await page.evaluate(() => void (window.listed = window.lookAt('morning')));
  await expect.poll(() => page.evaluate(() => window.listed.rows)).toHaveLength(2);
  expect(await news(page)).toEqual(['New refund']);
});

test('opened directly, it asks once more, and not again and again', async ({ page, server }) => {
  await keepMark(page, server);
  await reopen(page, 1);
  await opened(page);
  const count = () =>
    server.calls.filter((c) => c.type === 'feed' && c.source.type === 'choices').length;
  await hearTopics(page);
  await page.evaluate(async () => {
    for (let i = 0; i < 4; i += 1) await window.session.board?.ask({ type: 'names', start: 'x' });
  });
  const before = count();
  for (let i = 0; i < 5; i += 1) {
    await hearTopics(page);
    await opened(page);
  }
  await page.evaluate(async () => {
    for (let i = 0; i < 4; i += 1) await window.session.board?.ask({ type: 'names', start: 'x' });
  });
  expect(count()).toBe(before);
});
