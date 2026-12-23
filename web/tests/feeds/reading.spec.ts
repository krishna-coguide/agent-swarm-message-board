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
  expect(await now(page)).toMatchObject({ isEnded: true, hasEarlier: true, waiting: 1 });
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

for (const { posts, rows, waiting } of [
  { posts: 4, rows: 2, waiting: 5 },
  { posts: 210, rows: 50, waiting: 'many' },
])
  test(`${posts + 1} new ones of somebody she follows now, ${rows} on a page: ${waiting}`, async ({
    page,
    server,
  }) => {
    await readIn(page, 'releases: New release');
    for (let at = 0; at < posts; at += 1) server.store('kestrel', null, `${at}`, ['other']);
    server.mostRows = rows;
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

/** She has come by the address of the feed, and only now the page hears what is newest in the swarm. */
async function hearNewest(page: Page, server: Server): Promise<void> {
  const asked = () => server.calls.filter(({ type }) => type === 'feed').length;
  const before = asked();
  await page.evaluate(async () => {
    await window.session.board?.ask({ type: 'topics' });
  });
  await expect.poll(asked).toBeGreaterThan(before);
  await page.evaluate(async () => {
    await window.session.board?.ask({ type: 'subscriptions' });
  });
}

/** Opened directly, in a browser that has never been there. */
async function readAtNight(page: Page, server: Server): Promise<void> {
  server.feeds.set('night', about(['releases']));
  await page.addInitScript(
    (mark) => localStorage.setItem('of/atlas/dana/opened/subscription/night', JSON.stringify(mark)),
    { item: 1, posted_at: server.items[0]?.posted_at },
  );
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.session.board?.feeds?.size)).toBe(2);
  await page.evaluate(() => void (window.atFeed = window.readIn('night')));
  await expect.poll(() => now(page)).toMatchObject({ seen: 'releases: New release, Old release' });
}

test('the side has counted it, but she has never been here: new is what comes from now on', async ({
  page,
  server,
}) => {
  await readAtNight(page, server);
  await hearNewest(page, server);
  server.feeds.set('night', about(['releases'], ['kestrel']));
  await change(page, server, about(['releases']));
  await expect.poll(() => page.evaluate(() => !!window.session.board?.row(4))).toBe(true);
  expect(await now(page)).toMatchObject({ waiting: 0 });
  server.store('kestrel', null, 'Newest one of hers', ['other']);
  await expect.poll(() => now(page)).toMatchObject({ waiting: 1 });
});

test('what comes in while she is there does not hide what came before it', async ({
  page,
  server,
}) => {
  await readAtNight(page, server);
  server.store('kestrel', null, 'Newest one of hers', ['other']);
  server.store('heron', null, 'Newest release', ['releases']);
  await expect.poll(() => now(page)).toMatchObject({ waiting: 1 });
  await renew(page);
  await hearNewest(page, server);
  server.feeds.set('night', about(['releases'], ['kestrel']));
  await change(page, server, about(['releases']));
  await expect.poll(() => page.evaluate(() => !!window.session.board?.row(4))).toBe(true);
  await expect.poll(() => now(page)).toMatchObject({ waiting: 1 });
});

test('what she had written before she came is not new, by whatever word it comes', async ({
  page,
  server,
}) => {
  server.store('dana', null, 'Her own from before', ['other']);
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.session.board?.feeds?.size)).toBe(1);
  await readIn(page, 'releases: New release');
  await hearNewest(page, server);
  server.store('dana', null, 'Her own from now', ['other']);
  await change(page, server, about(['releases', 'other']));
  await renew(page);
  await expect
    .poll(() => now(page))
    .toMatchObject({
      seen: 'releases other: Her own from now, New one of hers, New release',
    });
});

test('what she has written between two visits is not new, though the first was short', async ({
  page,
  server,
}) => {
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.session.board?.feeds?.size)).toBe(1);
  await page.evaluate(() => window.countLikeSide('morning'));
  await readIn(page, 'releases: New release');
  await page.evaluate(() => window.atFeed.leave());
  server.store('dana', null, 'Her own from elsewhere', ['other']);
  await expect.poll(() => page.evaluate(() => !!window.session.board?.row(5))).toBe(true);
  await page.evaluate(() => void (window.atFeed = window.readIn('morning')));
  await expect.poll(() => now(page)).toMatchObject({ seen: 'releases: ' });
  await hearNewest(page, server);
  await change(page, server, about(['releases', 'other']));
  await renew(page);
  await expect.poll(() => now(page)).toMatchObject({ seen: 'releases other: New one of hers' });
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

const best = (page: Page) => page.evaluate(() => window.atFeed.best);
const choose = (page: Page, isBest: boolean) =>
  page.evaluate((isBest) => window.atFeed.reading.choose(isBest), isBest);

test('best first keeps to the words that stand there, also for its next page', async ({
  page,
  server,
}) => {
  server.ranks.set(1, 9).set(3, 5).set(4, 7);
  server.mostRows = 1;
  await readIn(page, 'releases: New release');
  await choose(page, true);
  await expect.poll(() => best(page)).toEqual(['Old release']);
  await change(page, server, about(['releases'], ['kestrel']));
  await page.evaluate(() => window.atFeed.reading.best.more());
  expect(await best(page)).toEqual(['Old release', 'New release']);
});

test('best first is made anew with its list, and never stands empty meanwhile', async ({
  page,
  server,
}) => {
  server.ranks.set(1, 9).set(3, 5).set(4, 7);
  await readIn(page, 'releases: New release');
  await choose(page, true);
  await expect.poll(() => best(page)).toEqual(['Old release', 'New release']);
  const asked = Promise.withResolvers<boolean>();
  const { promise, resolve } = Promise.withResolvers<boolean>();
  await change(page, server, about(['releases'], ['kestrel']));
  await expect.poll(() => now(page)).toMatchObject({ waiting: 1 });
  server.onCall = ({ type }) => {
    if (type !== 'ranked') return true;
    asked.resolve(true);
    return promise;
  };
  await renew(page);
  await asked.promise;
  expect(await now(page)).toMatchObject({ seen: 'releases: New release', waiting: 1 });
  expect(await best(page)).toEqual(['Old release', 'New release']);
  resolve(true);
  await expect
    .poll(() => best(page))
    .toEqual(['Old release', 'New one of hers', 'New release', 'Old one of hers']);
  expect(await page.evaluate(() => window.atFeed.reading.best.isChosen)).toBe(true);
  expect(await now(page)).toMatchObject({ waiting: 0 });
});

test('the other order makes a changed feed anew, and lets nothing in where it is the same', async ({
  page,
  server,
}) => {
  await readIn(page, 'releases: New release');
  server.store('heron', null, 'Newest release', ['releases']);
  await expect.poll(() => now(page)).toMatchObject({ waiting: 1 });
  await choose(page, true);
  await choose(page, false);
  expect(await now(page)).toMatchObject({ seen: 'releases: New release', waiting: 1 });
  await change(page, server, about(['releases'], ['kestrel']));
  await choose(page, true);
  const seen = 'releases kestrel: Newest release, New one of hers, New release';
  await expect.poll(() => now(page)).toMatchObject({ seen, waiting: 0 });
});

test('the lower end goes on by itself only until every new one is there, or she wants the older ones', async ({
  page,
  server,
}) => {
  server.mostRows = 1;
  await change(page, server, about(['releases', 'other']));
  await readIn(page, 'releases other: New one of hers');
  expect(await now(page)).toMatchObject({ isWhole: false, goesOn: true });
  await page.evaluate(() => window.atFeed.reading.more());
  await expect
    .poll(() => now(page))
    .toMatchObject({
      seen: 'releases other: New one of hers, New release',
      goesOn: true,
    });
  await page.evaluate(() => window.atFeed.reading.more());
  // One more is there below, and she has not asked for it.
  await expect
    .poll(() => now(page))
    .toMatchObject({ isWhole: true, goesOn: false, hasEarlier: true });
  await showEarlier(page);
  expect(await now(page)).toMatchObject({ earlier: ['Old one of hers'], goesOn: true });
});

test('refused, she can ask for the older ones again', async ({ page, server }) => {
  server.mostRows = 1;
  await readIn(page, 'releases: New release');
  server.givesNoRows = { code: 'cannot_store' };
  const refused = { isEarlierRefused: true, hasEarlier: true, goesOn: false, earlier: [] };
  await page.evaluate(() => window.atFeed.reading.more());
  await expect.poll(() => now(page)).toMatchObject({ isEarlierRefused: false, isWhole: false });
  await showEarlier(page);
  await expect.poll(() => now(page)).toMatchObject(refused);
  server.givesNoRows = null;
  const release = hold(server);
  await showEarlier(page);
  expect(await now(page)).toMatchObject({ isEarlierRefused: false, earlier: [] });
  release();
  await expect
    .poll(() => now(page))
    .toMatchObject({ isEarlierRefused: false, hasEarlier: false, earlier: ['Old release'] });
});

test('made anew behind a post it has not been looked at, until she is back', async ({
  page,
  server,
}) => {
  await readIn(page, 'releases: New release');
  // Now it is known how far the swarm went when she looked.
  await page.evaluate(async () => void (await window.session.board?.ask({ type: 'topics' })));
  await expect
    .poll(() => page.evaluate(() => window.session.board?.lastOpened('morning')?.item))
    .toBe(4);
  await page.evaluate(() => void (window.atFeed.isInSight = false));
  await change(page, server, about(['releases'], ['kestrel']));
  server.store('kestrel', null, 'Newest one of hers', ['other']);
  await expect.poll(() => now(page)).toMatchObject({ waiting: 2 });
  await page.evaluate(() => window.atFeed.reading.catchUp());
  const seen = 'releases kestrel: Newest one of hers, New one of hers, New release';
  await expect.poll(() => now(page)).toMatchObject({ seen, waiting: 0 });
  const comeAgain = async (seen: string) => {
    await page.evaluate(() => window.atFeed.leave());
    await readIn(page, seen);
  };
  await comeAgain('releases kestrel: Newest one of hers');
  await comeAgain('releases kestrel: ');
});
