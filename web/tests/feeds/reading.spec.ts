// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test as base } from '@playwright/test';
import { NOTHING } from '../../src/feeds/parts';
import type { Follows } from '../../src/wire';
import { Server } from '../board/server';

const about = (topics: string[], authors: string[] = []): Follows => ({
  ...NOTHING,
  topics,
  authors,
});

/** Yesterday she had read as far as the second one. */
const test = base.extend<{ server: Server }>({
  server: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      const server = new Server();
      server.store('heron', null, 'Old release', ['releases']);
      server.store('kestrel', null, 'Old one of hers', ['other']);
      server.feeds.set('morning', about(['releases']));
      await page.addInitScript(
        (mark) => {
          const key = 'of/atlas/dana/opened/subscription/morning';
          if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(mark));
        },
        { item: 2, posted_at: server.items[1]?.posted_at, looked: 1_797_800_000_000 },
      );
      server.store('heron', null, 'New release', ['releases']);
      server.store('kestrel', null, 'New one of hers', ['other']);
      await server.open(page);
      await page.goto('/feeds/');
      await expect.poll(() => page.evaluate(() => window.session.board?.feeds?.size)).toBe(1);
      await use(server);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

const readIn = async (page: Page, seen: string) => {
  await page.evaluate(() => void (window.atFeed = window.readIn('morning')));
  await expect.poll(() => now(page)).toMatchObject({ seen });
};
const now = (page: Page) => page.evaluate(() => window.atFeed.now);
const stood = (page: Page) => page.evaluate(() => window.atFeed.stood);
const renew = (page: Page) => page.evaluate(() => void window.atFeed.reading.renew());
const showEarlier = (page: Page) => page.evaluate(() => window.atFeed.reading.showEarlier());
/** A terminal has changed it, and the page hears of it. */
async function change(page: Page, server: Server, follows: Follows | null): Promise<void> {
  if (follows) server.feeds.set('morning', follows);
  else server.feeds.delete('morning');
  await page.evaluate(async () => {
    await window.session.board?.ask({ type: 'subscriptions' });
  });
}
/** The answers about what a feed brings wait until this is called. */
function hold(server: Server): () => void {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  server.onCall = ({ type }) => (type === 'feed' ? promise : true);
  return () => {
    server.onCall = () => true;
    resolve(true);
  };
}

test('above the line stands what is new since she last looked, and stays when she has read it', async ({
  page,
}) => {
  await readIn(page, 'releases: New release');
  expect(await now(page)).toMatchObject({
    earlier: [],
    hasEarlier: true,
    isWhole: true,
    waiting: 0,
  });
  await page.evaluate(() => {
    const row = window.session.board?.row(3);
    if (row) window.session.board?.markRead(row.listed);
  });
  expect(await now(page)).toMatchObject({ seen: 'releases: New release' });
  await showEarlier(page);
  await expect.poll(() => now(page)).toMatchObject({ earlier: ['Old release'], hasEarlier: false });
  expect(await stood(page)).toEqual(['releases: New release']);
});

test('she follows somebody while it stands there: a number, and only her press brings rows and words', async ({
  page,
  server,
}) => {
  await readIn(page, 'releases: New release');
  const release = hold(server);
  await change(page, server, about(['releases'], ['kestrel']));
  expect(await now(page)).toMatchObject({ seen: 'releases: New release', waiting: 0 });
  release();
  await expect.poll(() => now(page)).toMatchObject({ waiting: 1 });
  // From now on it counts what is posted too, once.
  server.store('kestrel', null, 'Newest one of hers', ['other']);
  await expect.poll(() => now(page)).toMatchObject({ waiting: 2 });
  server.store('heron', null, 'Newest release', ['releases']);
  await expect.poll(() => now(page)).toMatchObject({ waiting: 3 });
  expect(await stood(page)).toEqual(['releases: New release']);
  await renew(page);
  const all = 'Newest release, Newest one of hers, New one of hers, New release';
  await expect
    .poll(() => now(page))
    .toMatchObject({ seen: `releases kestrel: ${all}`, waiting: 0 });
  expect(await stood(page)).toEqual(['releases: New release', `releases kestrel: ${all}`]);
  await showEarlier(page);
  await expect.poll(() => now(page)).toMatchObject({ earlier: ['Old one of hers', 'Old release'] });
});

test('pressed before the new rows are there: the old ones stand until then', async ({
  page,
  server,
}) => {
  await readIn(page, 'releases: New release');
  const release = hold(server);
  await change(page, server, about(['releases'], ['kestrel']));
  await renew(page);
  expect(await now(page)).toMatchObject({ seen: 'releases: New release' });
  release();
  const both = 'releases kestrel: New one of hers, New release';
  await expect.poll(() => now(page)).toMatchObject({ seen: both });
  expect(await stood(page)).toEqual(['releases: New release', both]);
});

test('unfollowed: no number, and the older ones are still those of the words that stand there', async ({
  page,
  server,
}) => {
  server.feeds.set('morning', about(['releases'], ['kestrel']));
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.session.board?.feeds?.size)).toBe(1);
  const both = 'releases kestrel: New one of hers, New release';
  await readIn(page, both);
  await change(page, server, about(['releases']));
  await page.evaluate(async () => {
    await window.session.board?.ask({ type: 'names', start: 'x' });
  });
  expect(await now(page)).toMatchObject({ seen: both, waiting: 0 });
  await showEarlier(page);
  await expect.poll(() => now(page)).toMatchObject({ earlier: ['Old one of hers', 'Old release'] });
  await renew(page);
  await expect.poll(() => now(page)).toMatchObject({ seen: 'releases: New release' });
});

test('ended while one waits: it can still come in, and no other one', async ({ page, server }) => {
  await readIn(page, 'releases: New release');
  server.store('heron', null, 'Newest release', ['releases']);
  await expect.poll(() => now(page)).toMatchObject({ waiting: 1 });
  await change(page, server, null);
  server.store('heron', null, 'Too late', ['releases']);
  await page.evaluate(async () => {
    await window.session.board?.ask({ type: 'names', start: 'x' });
  });
  expect(await now(page)).toMatchObject({ isEnded: true, hasEarlier: false, waiting: 1 });
  await renew(page);
  const seen = 'releases: Newest release, New release';
  await expect.poll(() => now(page)).toMatchObject({ seen, waiting: 0 });
  await change(page, server, about(['releases']));
  await expect
    .poll(() => now(page))
    .toMatchObject({ isEnded: false, hasEarlier: true, seen, waiting: 1 });
});

test('her own post stands above once she has written it here, an older one of hers does not', async ({
  page,
  server,
}) => {
  server.store('dana', null, 'Hers, from the terminal', ['releases']);
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.session.board?.feeds?.size)).toBe(1);
  await readIn(page, 'releases: New release');
  await page.evaluate(() => {
    const call = { title: 'Hers, now', body: '', topics: ['releases'] };
    window.session.board?.send({ ...call, type: 'post', new_topics: [], files: [] }, null);
  });
  await expect.poll(() => now(page)).toMatchObject({ seen: 'releases: Hers, now, New release' });
});

test('never looked at in this browser: everything stands there, and no line', async ({
  page,
  server,
}) => {
  server.feeds.set('night', about(['releases']));
  await page.evaluate(async () => {
    await window.session.board?.ask({ type: 'subscriptions' });
    window.atFeed = window.readIn('night');
  });
  await expect
    .poll(() => now(page))
    .toMatchObject({ seen: 'releases: New release, Old release', hasEarlier: false });
  expect(await page.evaluate(() => window.atFeed.reading.hasLine)).toBe(false);
});

test('more new ones than one page has: the line waits until all of them stand there', async ({
  page,
  server,
}) => {
  server.mostRows = 2;
  for (const name of ['a', 'b', 'c']) server.store('heron', null, name, ['releases']);
  await readIn(page, 'releases: c, b');
  expect(await now(page)).toMatchObject({ isWhole: false });
  await page.evaluate(() => window.atFeed.reading.more());
  await expect.poll(() => now(page)).toMatchObject({ seen: 'releases: c, b, a, New release' });
  await page.evaluate(() => window.atFeed.reading.more());
  await expect.poll(() => now(page)).toMatchObject({ isWhole: true, hasEarlier: true });
});

test('one just made in the terminal, opened before the page has heard of it, has not ended', async ({
  page,
  server,
}) => {
  server.feeds.set('night', about(['releases']));
  await page.evaluate(() => void (window.atFeed = window.readIn('night')));
  const isEnded = () => page.evaluate(() => window.atFeed.reading.isEnded);
  await expect.poll(() => page.evaluate(() => window.atFeed.reading.fresh?.length)).toBe(2);
  expect(await isEnded()).toBe(false);
  await change(page, server, about(['releases']));
  await expect.poll(() => now(page)).toMatchObject({ seen: 'releases: New release, Old release' });
  server.feeds.delete('night');
  await change(page, server, about(['releases']));
  await expect.poll(isEnded).toBe(true);
});

for (const { posts, waiting } of [
  { posts: 4, waiting: 5 },
  { posts: 12, waiting: 'many' },
])
  test(`${posts + 1} new ones of somebody she follows now, two on a page: ${waiting}`, async ({
    page,
    server,
  }) => {
    for (let at = 0; at < posts; at += 1) server.store('kestrel', null, `${at}`, ['other']);
    await readIn(page, 'releases: New release');
    server.mostRows = 2;
    await change(page, server, about(['releases'], ['kestrel']));
    await expect.poll(() => now(page)).toMatchObject({ waiting });
    expect(await stood(page)).toEqual(['releases: New release']);
  });

test('what she has read elsewhere meanwhile is not counted', async ({ page, server }) => {
  await readIn(page, 'releases: New release');
  await change(page, server, about(['releases'], ['kestrel']));
  await expect.poll(() => now(page)).toMatchObject({ waiting: 1 });
  await page.evaluate(() => {
    const row = window.session.board?.row(4);
    if (row) window.session.board?.markRead(row.listed);
  });
  await expect.poll(() => now(page)).toMatchObject({ waiting: 0 });
});

test('the side has counted it, but she has never been here: new is what comes from now on', async ({
  page,
  server,
}) => {
  server.feeds.set('night', about(['releases']));
  await page.addInitScript(
    (mark) => localStorage.setItem('of/atlas/dana/opened/subscription/night', JSON.stringify(mark)),
    { item: 1, posted_at: server.items[0]?.posted_at },
  );
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.session.board?.feeds?.size)).toBe(2);
  await page.evaluate(() => void (window.atFeed = window.readIn('night')));
  await expect.poll(() => now(page)).toMatchObject({ seen: 'releases: New release, Old release' });
  server.feeds.set('night', about(['releases'], ['kestrel']));
  await change(page, server, about(['releases']));
  server.store('kestrel', null, 'Newest one of hers', ['other']);
  await expect.poll(() => now(page)).toMatchObject({ waiting: 1 });
});

test('ended while there is more below: that still comes, and nothing newer', async ({
  page,
  server,
}) => {
  server.mostRows = 1;
  server.store('heron', null, 'Newest release', ['releases']);
  await readIn(page, 'releases: Newest release');
  await change(page, server, null);
  server.store('heron', null, 'Too late', ['releases']);
  await page.evaluate(() => window.atFeed.reading.more());
  const seen = 'releases: Newest release, New release';
  await expect.poll(() => now(page)).toMatchObject({ seen, waiting: 0 });
  await page.evaluate(() => window.atFeed.reading.more());
  await expect.poll(() => now(page)).toMatchObject({ isWhole: true });
});
