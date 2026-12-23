// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test as base } from '@playwright/test';
import { NOTHING } from '../../src/feeds/parts';
import type { Follows } from '../../src/wire';
import { Server } from '../board/server';

const about = (...topics: string[]): Follows => ({ ...NOTHING, topics });

const test = base.extend<{ server: Server }>({
  server: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    const server = new Server();
    server.feeds.set('morning', about('releases'));
    await server.open(page);
    await page.goto('/feeds/');
    await isOnline(page);
    await use(server);
    expect(problems).toEqual([]);
  },
});

const isOnline = (page: Page) =>
  expect.poll(() => page.evaluate(() => window.session.board?.feeds?.size ?? 0)).not.toBe(0);
const isOffline = (page: Page) =>
  expect.poll(() => page.evaluate(() => window.session.mine?.offlineSince ?? null)).not.toBe(null);
const visit = (page: Page, name: string | null) =>
  page.evaluate((name) => {
    const { presses } = window.session.mine ?? {};
    if (!presses) throw new Error('no board');
    window.visit = new window.Visit(presses, name);
  }, name);
const leave = (page: Page) => page.evaluate(() => window.visit.leave());
const take = (page: Page, topic: string) =>
  page.evaluate((part) => window.visit.sentence.shaping.take(part), about(topic));
const press = (page: Page, what: 'keep' | 'end' | 'bringBack', name = 'morning') =>
  page.evaluate(
    ([what, name]) => {
      const { shaping } = window.visit.sentence;
      void (what === 'keep' ? shaping.keep() : shaping[what](name));
    },
    [what, name] as const,
  );
const line = (page: Page) => page.evaluate(() => window.visit.line);
const wants = (page: Page) =>
  page.evaluate(() => window.visit.sentence.shaping.wants.topics.join(' '));
const kept = (page: Page) => page.evaluate(() => window.visit.kept);
const isOnItsWay = (page: Page) => page.evaluate(() => window.session.mine?.presses.isOnItsWay);
const topicsOf = ({ feeds }: Server, name: string) => feeds.get(name)?.topics;
const sent = ({ calls }: Server) =>
  calls.map(({ type }) => type).filter((type) => type.endsWith('subscribe'));

/** The line breaks, and there is none until the test says so. */
async function cut(page: Page, server: Server): Promise<() => void> {
  server.onHello = () => false;
  await server.cut();
  await isOffline(page);
  return () => (server.onHello = () => true);
}

/** The line breaks under her press, before the server has heard anything of it. */
async function pressAndCut(
  page: Page,
  server: Server,
  what: 'keep' | 'end' | 'bringBack',
): Promise<() => void> {
  // Only then: a call of the page's own could break it before.
  const held = Promise.withResolvers<boolean>();
  server.onCall = () => held.promise;
  await press(page, what);
  server.onHello = () => false;
  held.resolve(false);
  await isOffline(page);
  server.onCall = () => true;
  return () => (server.onHello = () => true);
}

test('without a line every press rests, and wakes with it', async ({ page, server }) => {
  const isResting = () => page.evaluate(() => window.visit.sentence.shaping.isResting);
  await visit(page, 'morning');
  await take(page, 'pricing');
  let connect = await cut(page, server);
  expect(await isResting()).toBe(true);
  for (const what of ['keep', 'end'] as const) await press(page, what);
  expect(await isOnItsWay(page)).toBe(false);
  connect();
  await expect.poll(isResting).toBe(false);
  await page.evaluate(() => window.session.mine?.ask({ type: 'names', start: 'x' }).then(() => {}));
  expect(sent(server)).toEqual([]);
  await press(page, 'end');
  await expect.poll(() => line(page)).toBe('morning has ended. The posts stay.');
  connect = await cut(page, server);
  await press(page, 'bringBack');
  expect(await isOnItsWay(page)).toBe(false);
  connect();
  await expect.poll(isResting).toBe(false);
  await page.evaluate(() => window.session.mine?.ask({ type: 'names', start: 'y' }).then(() => {}));
  expect(sent(server)).toEqual(['unsubscribe']);
  await press(page, 'bringBack');
  await expect.poll(() => line(page)).toBe('morning is back, from now on.');
  expect(sent(server)).toEqual(['unsubscribe', 'subscribe']);
});

test('Enter in the name without a line leaves nothing behind that goes out later', async ({
  page,
  server,
}) => {
  await visit(page, null);
  await take(page, 'refunds');
  await page.evaluate(() => window.visit.sentence.shaping.type('evening', false));
  const connect = await cut(page, server);
  // What Enter does there.
  await press(page, 'keep');
  connect();
  await expect.poll(() => page.evaluate(() => window.visit.sentence.shaping.isResting)).toBe(false);
  await page.evaluate(() => window.session.mine?.ask({ type: 'names', start: 'x' }).then(() => {}));
  expect(sent(server)).toEqual([]);
  await press(page, 'keep');
  await expect.poll(() => kept(page)).toEqual(['evening']);
});

test('she leaves while Keep waits for the line, and comes back to the same sentence', async ({
  page,
  server,
}) => {
  await visit(page, 'morning');
  await take(page, 'pricing');
  const connect = await pressAndCut(page, server, 'keep');
  expect(await isOnItsWay(page)).toBe(true);
  await leave(page);
  await visit(page, 'morning');
  expect(await wants(page)).toBe('releases pricing');
  expect(await line(page)).toBe('morning is kept as soon as the connection is back.');
  // A second press is none.
  await press(page, 'keep');
  connect();
  await expect.poll(() => kept(page)).toEqual(['morning']);
  expect(topicsOf(server, 'morning')).toEqual(['releases', 'pricing']);
  expect(sent(server)).toEqual(['subscribe']);
  expect(await isOnItsWay(page)).toBe(false);
});

test('it goes on without her, and what has not gone well waits for her', async ({
  page,
  server,
}) => {
  await visit(page, 'morning');
  await take(page, 'pricing');
  const connect = await pressAndCut(page, server, 'keep');
  await leave(page);
  server.feeds.answer = () => ({ code: 'cannot_store' });
  connect();
  await expect.poll(() => isOnItsWay(page)).toBe(false);
  await visit(page, 'morning');
  expect(await line(page)).toBe('morning could not be changed.');
  expect(await wants(page)).toBe('releases pricing');
});

test('ended in a terminal while Keep waits: none is made, and it can be brought back', async ({
  page,
  server,
}) => {
  await visit(page, 'morning');
  await take(page, 'pricing');
  const connect = await pressAndCut(page, server, 'keep');
  server.feeds.delete('morning');
  connect();
  await expect.poll(() => line(page)).toBe('morning has ended. The posts stay.');
  expect(sent(server)).toEqual([]);
  await press(page, 'bringBack');
  await expect.poll(() => line(page)).toBe('morning is back, from now on.');
  expect(topicsOf(server, 'morning')).toEqual(['releases', 'pricing']);
  expect(await kept(page)).toEqual([]);
});

test('a new one: once it is kept the next begins empty', async ({ page, server }) => {
  await visit(page, null);
  await take(page, 'refunds');
  await page.evaluate(() => window.visit.sentence.shaping.type('evening', false));
  await press(page, 'keep');
  await expect.poll(() => kept(page)).toEqual(['evening']);
  expect(topicsOf(server, 'evening')).toEqual(['refunds']);
  // The next page opens before this one has gone.
  const isKeptOpen = await page.evaluate(() => {
    const { visit } = window;
    const next = window.session.mine?.presses.of(null);
    visit.leave();
    return next !== visit.sentence && window.session.mine?.presses.of(null) === next;
  });
  expect(isKeptOpen).toBe(true);
  await visit(page, null);
  expect(await wants(page)).toBe('');
  expect(await page.evaluate(() => window.visit.sentence.called)).toBe('');
});

test('what she has made of a new one since Keep stays, and she with it', async ({
  page,
  server,
}) => {
  await visit(page, null);
  await take(page, 'refunds');
  await page.evaluate(() => window.visit.sentence.shaping.type('evening', false));
  const connect = await pressAndCut(page, server, 'keep');
  // It is kept in the browser, so nothing would be lost with the page.
  expect(await isOnItsWay(page)).toBe(false);
  await take(page, 'pricing');
  connect();
  await expect.poll(() => topicsOf(server, 'evening')).toEqual(['refunds']);
  await expect.poll(() => page.evaluate(() => window.visit.sentence.running)).toBe(null);
  expect(await kept(page)).toEqual([]);
  expect(await wants(page)).toBe('refunds pricing');
});

test('what she changes at a feed with a name goes when she leaves', async ({ page, server }) => {
  await visit(page, 'morning');
  await take(page, 'pricing');
  await leave(page);
  await visit(page, 'morning');
  expect(await wants(page)).toBe('releases');
  expect(sent(server)).toEqual([]);
});

test('the server lets her in no more: what came goes, her words and her press stay', async ({
  page,
  server,
}) => {
  await visit(page, 'morning');
  await take(page, 'pricing');
  await expect.poll(() => page.evaluate(() => window.visit.rows)).toBe(0);
  const connect = await pressAndCut(page, server, 'keep');
  await page.evaluate(() => window.session.mine?.empty());
  expect(await page.evaluate(() => window.visit.rows)).toBe(null);
  expect(await wants(page)).toBe('releases pricing');
  connect();
  await expect.poll(() => topicsOf(server, 'morning')).toEqual(['releases', 'pricing']);
});

test('let in again, she hears anew who is there', async ({ page, server }) => {
  const asks = () => server.calls.filter(({ type }) => type === 'names').length;
  const choose = (letters: string) =>
    page.evaluate((letters) => window.visit.sentence.shaping.choose(letters), letters);
  await visit(page, 'morning');
  await choose('zo');
  await expect.poll(asks).toBe(1);
  await choose('');
  await choose('zo');
  await expect.poll(() => page.evaluate(() => window.visit.sentence.fitsNothing)).toBe(true);
  expect(asks()).toBe(1);
  const connect = await cut(page, server);
  await page.evaluate(() => window.session.mine?.empty());
  connect();
  await expect.poll(asks).toBe(2);
});

test('of what she follows, that with the newest post stands first', async ({ page, server }) => {
  server.followedTopics = ['customers', 'payments'];
  server.store('heron', null, 'The bakery', ['customers']);
  server.store('heron', null, 'The lock', ['payments']);
  // A comment is none, though something was said there last.
  server.store('moss', 1, 'Nine days', ['customers']);
  await page.reload();
  await isOnline(page);
  await visit(page, null);
  await page.evaluate(() => window.visit.sentence.shaping.choose());
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.visit.sentence.offered.groups[0]?.parts.map(({ topics }) => topics[0]),
      ),
    )
    .toEqual(['payments', 'customers']);
});

test('at nineteen: one ends, and the new one gets its name', async ({ page, server }) => {
  for (let at = 1; at < 19; at += 1) server.feeds.set(`feed-${at}`, about('x'));
  await page.reload();
  await isOnline(page);
  await visit(page, null);
  await take(page, 'refunds');
  await press(page, 'end', 'morning');
  await expect.poll(() => line(page)).toBe('morning has ended. The posts stay.');
  await page.evaluate(() => window.visit.sentence.shaping.type('morning', false));
  await press(page, 'keep');
  await expect.poll(() => kept(page)).toEqual(['morning']);
  expect(topicsOf(server, 'morning')).toEqual(['refunds']);
});

test('ended in a terminal while Keep waits and she is elsewhere: her words are still there', async ({
  page,
  server,
}) => {
  await visit(page, 'morning');
  await take(page, 'pricing');
  const connect = await pressAndCut(page, server, 'keep');
  await leave(page);
  server.feeds.delete('morning');
  connect();
  await expect.poll(() => isOnItsWay(page)).toBe(false);
  await visit(page, 'morning');
  expect(await line(page)).toBe('morning has ended. The posts stay.');
  expect(await wants(page)).toBe('releases pricing');
});

test('shut out and let in again a moment later: what she has changed is still there', async ({
  page,
  server,
}) => {
  await visit(page, 'morning');
  await take(page, 'pricing');
  const connect = await cut(page, server);
  // As the session does it, and then the page goes.
  await page.evaluate(() => window.session.mine?.empty());
  await leave(page);
  connect();
  await isOnline(page);
  await visit(page, 'morning');
  expect(await wants(page)).toBe('releases pricing');
});

test('ended under Keep and made whole again: she stays and reads it', async ({ page, server }) => {
  server.feeds.set('morning', about('releases', 'refunds'));
  await page.reload();
  await isOnline(page);
  await visit(page, 'morning');
  await take(page, 'pricing');
  let isFirst = true;
  server.onCall = ({ type }) => {
    if (type === 'subscribe' && isFirst) {
      isFirst = false;
      server.feeds.delete('morning');
    }
    return true;
  };
  await press(page, 'keep');
  await expect.poll(() => line(page)).toBe('morning is back, from now on.');
  expect(await kept(page)).toEqual([]);
  expect(topicsOf(server, 'morning')?.toSorted()).toEqual(['pricing', 'refunds', 'releases']);
});

test('without a line she can still choose, though Following was never open', async ({
  page,
  server,
}) => {
  server.followedTopics = ['customers', 'payments'];
  // What Following brings is long in coming.
  server.onCall = (call) =>
    call.type === 'feed' && call.source.type === 'subscription' ? new Promise(() => {}) : true;
  await page.reload();
  await isOnline(page);
  await visit(page, null);
  await page.evaluate(() => window.session.mine?.ask({ type: 'topics' }).then(() => {}));
  const connect = await cut(page, server);
  await page.evaluate(() => window.visit.sentence.shaping.choose());
  const offered = () => page.evaluate(() => window.visit.sentence.offered.groups[0]?.parts.length);
  expect(await offered()).toBe(2);
  connect();
  await expect.poll(() => page.evaluate(() => window.session.mine?.offlineSince)).toBe(null);
  expect(await offered()).toBe(2);
});

test('somebody else is let in: nothing of hers goes out any more', async ({ page, server }) => {
  await visit(page, 'morning');
  const connect = await pressAndCut(page, server, 'end');
  await page.evaluate(() => window.session.mine?.giveWay());
  connect();
  await expect.poll(() => page.evaluate(() => window.session.mine?.offlineSince)).toBe(null);
  // Whatever was to go out stood before this.
  await page.evaluate(() => window.session.mine?.ask({ type: 'names', start: 'x' }).then(() => {}));
  expect(server.feeds.has('morning')).toBe(true);
  expect(await isOnItsWay(page)).toBe(false);
});

test('kept, and she is still at it: her next press counts, and goes with her', async ({
  page,
  server,
}) => {
  await visit(page, 'morning');
  await take(page, 'pricing');
  await press(page, 'keep');
  await expect.poll(() => kept(page)).toEqual(['morning']);
  const connect = await pressAndCut(page, server, 'end');
  expect(await isOnItsWay(page)).toBe(true);
  await page.evaluate(() => window.session.mine?.giveWay());
  connect();
  await expect.poll(() => page.evaluate(() => window.session.mine?.offlineSince)).toBe(null);
  await page.evaluate(() => window.session.mine?.ask({ type: 'names', start: 'x' }).then(() => {}));
  expect(server.feeds.has('morning')).toBe(true);
});

test('whatever is still to be asked steps back for a press, and is asked after it', async ({
  page,
  server,
}) => {
  await visit(page, 'morning');
  await expect.poll(() => page.evaluate(() => window.visit.rows)).toBe(0);
  const first = Promise.withResolvers<boolean>();
  const arrived: string[] = [];
  server.onCall = ({ type }) => {
    arrived.push(type);
    return type === 'feed' ? first.promise : true;
  };
  await page.evaluate(
    (names) => {
      const { signal } = new AbortController();
      for (const part of names) void window.visit.sentence.ask(part, signal);
    },
    ['a', 'b', 'c', 'd'].map((name) => about(name)),
  );
  await expect.poll(() => arrived).toEqual(['feed']);
  await press(page, 'end');
  first.resolve(true);
  await expect
    .poll(() => arrived)
    .toEqual(['feed', 'subscriptions', 'unsubscribe', 'feed', 'feed', 'feed']);
});

test('a question gives way to a press, and then the line breaks: it is asked all the same', async ({
  page,
  server,
}) => {
  server.store('heron', null, 'New price', ['pricing']);
  await visit(page, 'morning');
  await expect.poll(() => page.evaluate(() => window.visit.rows)).toBe(0);
  const held = Promise.withResolvers<boolean>();
  const arrived: string[] = [];
  server.onCall = ({ type }) => {
    arrived.push(type);
    return held.promise;
  };
  await take(page, 'pricing');
  await expect.poll(() => arrived).toEqual(['feed']);
  await press(page, 'keep');
  held.resolve(false);
  await isOffline(page);
  server.onCall = () => true;
  await expect.poll(() => page.evaluate(() => window.visit.rows)).toBe(1);
  expect(topicsOf(server, 'morning')).toEqual(['releases', 'pricing']);
});

test('handed back after a press has waited, it asks anew', async ({ page, server }) => {
  await visit(page, 'morning');
  await expect.poll(() => page.evaluate(() => window.visit.rows)).toBe(0);
  const connect = await pressAndCut(page, server, 'end');
  await leave(page);
  server.feeds.answer = () => ({ code: 'cannot_store' });
  server.store('heron', null, 'Checksums', ['releases']);
  await visit(page, 'morning');
  const before = server.calls.length;
  connect();
  const asked = () => server.calls.slice(before).some(({ type }) => type === 'feed');
  await expect.poll(asked).toBe(true);
});

test('made here, not only brought back: from then on there is something new in it', async ({
  page,
  server,
}) => {
  const lookedAt = (name: string) =>
    page.evaluate((name) => window.session.board?.lastOpened(name)?.looked, name);
  await visit(page, null);
  await take(page, 'refunds');
  await page.evaluate(() => window.visit.sentence.shaping.type('evening', false));
  await press(page, 'keep');
  await expect.poll(() => kept(page)).toEqual(['evening']);
  expect(topicsOf(server, 'evening')).toEqual(['refunds']);
  expect(await lookedAt('evening')).toBe('made');
  await leave(page);
  await visit(page, 'morning');
  await press(page, 'end');
  await expect.poll(() => line(page)).toBe('morning has ended. The posts stay.');
  await press(page, 'bringBack');
  await expect.poll(() => line(page)).toBe('morning is back, from now on.');
  expect(await lookedAt('morning')).toBeUndefined();
});

test('no room in the browser for the new sentence: closing the page would lose it', async ({
  page,
  server,
}) => {
  const unkept = () => page.evaluate(() => window.session.mine?.unkept);
  await page.evaluate(() => {
    const { setItem } = Storage.prototype;
    Storage.prototype.setItem = function (key, value) {
      if (key.endsWith('/sentence')) throw new Error('full');
      setItem.call(this, key, value);
    };
  });
  await visit(page, null);
  expect(await unkept()).toBe(null);
  await take(page, 'refunds');
  expect(await unkept()).toBe('new feed');
  await page.evaluate((part) => window.visit.sentence.shaping.takeOut(part), about('refunds'));
  expect(await unkept()).toBe(null);
  expect(sent(server)).toEqual([]);
});

const hearFeeds = (page: Page) =>
  page.evaluate(async () => void (await window.session.board?.ask({ type: 'subscriptions' })));

test('ended elsewhere before she opened its sentence: it comes back with what it held last', async ({
  page,
  server,
}) => {
  server.feeds.set('morning', about('releases', 'pricing'));
  await hearFeeds(page);
  server.feeds.delete('morning');
  server.feeds.set('evening', about('refunds'));
  await hearFeeds(page);
  await visit(page, 'morning');
  expect(await line(page)).toBe('morning has ended. The posts stay.');
  await press(page, 'bringBack');
  await expect.poll(() => line(page)).toBe('morning is back, from now on.');
  expect(topicsOf(server, 'morning')).toEqual(['releases', 'pricing']);
  expect(sent(server)).toEqual(['subscribe']);
});

test('somebody has made another one of that name meanwhile: hers does not go over it', async ({
  page,
  server,
}) => {
  server.feeds.delete('morning');
  server.feeds.set('evening', about('refunds'));
  await hearFeeds(page);
  await visit(page, 'morning');
  server.feeds.set('morning', about('customers'));
  await press(page, 'bringBack');
  await expect.poll(() => isOnItsWay(page)).toBe(false);
  expect(topicsOf(server, 'morning')).toEqual(['customers']);
  expect(sent(server)).toEqual([]);
});

test('one that this page has never heard of has no sentence', async ({ page, server }) => {
  server.feeds.set('evening', about('refunds'));
  const isThere = () =>
    page.evaluate(() => (window.session.mine?.presses.of('evening') ?? null) !== null);
  expect(await isThere()).toBe(false);
  await hearFeeds(page);
  expect(await isThere()).toBe(true);
});

test('without a line before any topic was heard of: what she follows stands there, the rest comes by itself', async ({
  page,
  server,
}) => {
  server.followedTopics = ['customers', 'payments'];
  server.store('heron', null, 'About prices', ['pricing']);
  server.onCall = ({ type }) => (type === 'topics' ? new Promise(() => {}) : true);
  await page.reload();
  await isOnline(page);
  await visit(page, null);
  const connect = await cut(page, server);
  server.onCall = () => true;
  const choose = (typed: string) =>
    page.evaluate((typed) => window.visit.sentence.shaping.choose(typed), typed);
  const offered = () =>
    page.evaluate(() =>
      window.visit.sentence.offered.groups.flatMap(({ parts }) => parts.flatMap((p) => p.topics)),
    );
  await choose('');
  expect(await offered()).toEqual(['customers', 'payments']);
  expect(await line(page)).toBe('The names come as soon as the connection is back.');
  for (const typed of ['pri', 'what matters']) {
    await choose(typed);
    expect(await line(page)).toBe('The names come as soon as the connection is back.');
    expect(await page.evaluate(() => window.visit.sentence.fitsNothing)).toBe(false);
  }
  await choose('pri');
  connect();
  await expect.poll(offered).toEqual(['pricing']);
  expect(await page.evaluate(() => window.visit.sentence.shaping.choosing?.typed)).toBe('pri');
});

test('the words she follows under a name of their own: she is led to it, and nothing is begun any more', async ({
  page,
  server,
}) => {
  await page.evaluate(
    (wants) => window.session.mine?.presses.startFrom(() => wants),
    about('refunds'),
  );
  await visit(page, null);
  await page.evaluate(() => window.visit.sentence.shaping.type('evening', false));
  await press(page, 'keep');
  await expect.poll(() => kept(page)).toEqual(['evening']);
  expect(topicsOf(server, 'evening')).toEqual(['refunds']);
  expect(await page.evaluate(() => localStorage.getItem('of/atlas/dana/sentence'))).toBe(null);
});
