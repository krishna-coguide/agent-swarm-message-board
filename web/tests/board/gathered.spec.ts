// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import { Server } from './server';
import { press, T, test, waitOnce } from './swarms';

const group = async (page: Page, name: string) => {
  const rows = page.getByRole('list', { name, exact: true }).getByRole('listitem');
  const texts = await rows.allTextContents();
  return texts.map((text) => text.replace(/\s*Read\s*$/, '').trim());
};
const each = (page: Page) => group(page, 'From each swarm');
const read = (page: Page, title: string) =>
  page.getByRole('listitem').filter({ hasText: title }).getByRole('button').click();

/** `rank` is its place in the server's own order, the highest first. */
function store(
  server: Server,
  title: string,
  at: number,
  more: { topic?: string; up?: number; down?: number; rank?: number; isBad?: boolean } = {},
): void {
  const { topic = 'talk', up = 0, down = 0, rank = 0, isBad = false } = more;
  const item = server.store('heron', null, title, [topic], T + at);
  item.votes = { up, down, mine: 'none' };
  if (isBad) item.rating = { good: 1, bad: 9, badly: true };
  server.ranks.set(item.item, rank);
}

/** She was in each of them before anything was posted, or everything would be old. */
async function open(page: Page): Promise<void> {
  await page.addInitScript(() => {
    for (const { key } of Object.keys(localStorage).map((key) => ({ key }))) {
      const swarm = /^name\/(.+)$/.exec(key)?.[1];
      const opened = `of/${swarm}/dana/opened/swarm/`;
      if (swarm && !localStorage.getItem(opened))
        localStorage.setItem(opened, JSON.stringify({ item: 0, posted_at: 0 }));
    }
  });
  await page.goto('/together/?gathered');
  await expect(page.getByRole('list', { name: 'Newest' })).toBeAttached();
}

test('from each swarm one: the newest of her topics, or else the best, and nothing stands twice', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.followedTopics = ['release'];
  store(platform, 'Hers, older', 1, { topic: 'release' });
  store(platform, 'Hers', 2, { topic: 'release' });
  store(platform, 'Hers, and most turn it down', 3, { topic: 'release', up: 1, down: 2 });
  store(platform, 'The best there', 4, { up: 9, rank: 9 });
  store(support, 'Good', 5, { up: 2, rank: 2 });
  store(support, 'Better, by somebody badly rated', 6, { up: 9, rank: 9, isBad: true });
  store(support, 'Ranked high, and nobody is for it', 7, { rank: 8 });
  store(support, 'Newest', 8);
  await open(page);
  expect(await each(page)).toEqual(['Hers in platform', 'Good in support']);
  expect(await group(page, 'Newest')).toEqual([
    'Newest in support',
    'Ranked high, and nobody is for it in support',
    'Better, by somebody badly rated in support',
    'The best there in platform',
    'Hers, and most turn it down in platform',
    'Hers, older in platform',
  ]);
});

test('what was there before she last opened a swarm stands in no row of it', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Old, and the best', 1, { up: 9, rank: 9 });
  store(support, 'New', 2, { up: 1 });
  await page.addInitScript((at) => {
    const mark = JSON.stringify({ item: 1, posted_at: at });
    localStorage.setItem('of/platform/dana/opened/swarm/', mark);
  }, T + 1);
  await open(page);
  expect(await each(page)).toEqual(['New in support']);
});

test('what calls her stands first, and its swarm shows its next one', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.followedTopics = ['release'];
  store(platform, 'The best there', 1, { up: 3 });
  store(platform, '@dana look', 2, { topic: 'release' });
  store(support, 'Good', 3, { up: 1 });
  await open(page);
  expect(await group(page, 'For you')).toEqual(['@dana look in platform']);
  expect(await each(page)).toEqual(['The best there in platform', 'Good in support']);
});

test('nothing changes when it is read or something comes, only when that is let in', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.followedTopics = ['release'];
  store(platform, 'First', 1, { topic: 'release' });
  store(support, '@dana look', 2);
  store(support, 'Good', 3, { up: 1 });
  await open(page);
  const before = ['First in platform', 'Good in support'];
  expect(await each(page)).toEqual(before);
  await read(page, 'First');
  await read(page, '@dana look');
  store(platform, 'Second', 4, { topic: 'release' });
  await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();
  expect(await each(page)).toEqual(before);
  expect(await group(page, 'For you')).toEqual(['@dana look in support']);
  await press(page, '1 new');
  await expect.poll(() => each(page)).toEqual(['Second in platform', 'Good in support']);
  // The one that lies open.
  expect(await group(page, 'For you')).toEqual(['@dana look in support']);
});

test('what called her stays after she has read it, whatever others do meanwhile', async ({
  page,
  swarms: { support },
}) => {
  store(support, '@dana first', 1);
  store(support, '@dana second', 2);
  await open(page);
  const calls = ['@dana second in support', '@dana first in support'];
  await read(page, '@dana second');
  await read(page, '@dana first');
  await page.evaluate(async () => {
    const { board } = window.together.session('support');
    await board?.ask({ type: 'vote', item: 1, vote: 'up' });
  });
  expect(support.items[0]?.votes.up).toBe(1);
  expect(await group(page, 'For you')).toEqual(calls);
});

test('a swarm that does not answer holds nobody up, and what waits there does not come in', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Here', 1, { up: 1 });
  store(support, 'Late', 2, { up: 1 });
  const { promise, resolve } = Promise.withResolvers<boolean>();
  support.onCall = ({ type }) => type !== 'feed' || promise;
  const opened = open(page);
  await expect.poll(() => platform.calls.some(({ type }) => type === 'ranked')).toBe(true);
  await waitOnce(page);
  await opened;
  expect(await each(page)).toEqual(['Here in platform']);
  resolve(true);
  await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();
  expect(await each(page)).toEqual(['Here in platform']);
  await press(page, '1 new');
  await expect.poll(() => each(page)).toEqual(['Here in platform', 'Late in support']);
});

test('what waits does not come in here either, also where nothing stands yet', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Nobody is for it', 1);
  store(support, 'Late', 2, { up: 1 });
  const { promise, resolve } = Promise.withResolvers<boolean>();
  support.onCall = ({ type }) => type !== 'feed' || promise;
  const opened = open(page);
  await expect.poll(() => platform.calls.some(({ type }) => type === 'ranked')).toBe(true);
  await waitOnce(page);
  await opened;
  resolve(true);
  await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();
  await expect.poll(() => support.calls.some(({ type }) => type === 'ranked')).toBe(true);
  await page.evaluate(() => window.together.session('support').board?.ask({ type: 'topics' }));
  expect(await each(page)).toEqual([]);
  await press(page, '1 new');
  await expect.poll(() => each(page)).toEqual(['Late in support']);
});

test('what came too late for the list does not come in here either while another is waited for', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Here', 1, { up: 1 });
  store(support, 'Late', 2, { up: 1 });
  const best = Promise.withResolvers<boolean>();
  const late = Promise.withResolvers<boolean>();
  // Its own feed is there by then, and nobody is late before that.
  let isHere = false;
  platform.onCall = ({ type }) => {
    if (type !== 'ranked') return true;
    isHere = true;
    return best.promise;
  };
  let isAsked = false;
  support.onCall = ({ type }) => {
    if (type !== 'feed') return true;
    isAsked = true;
    return late.promise;
  };
  const opened = open(page);
  await expect.poll(() => isAsked && isHere).toBe(true);
  await waitOnce(page);
  late.resolve(true);
  await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();
  await expect.poll(() => support.calls.some(({ type }) => type === 'ranked')).toBe(true);
  await page.evaluate(() => window.together.session('support').board?.ask({ type: 'topics' }));
  best.resolve(true);
  await opened;
  expect(await each(page)).toEqual(['Here in platform']);
});

test('nothing is seen before each row has its place', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.followedTopics = ['release'];
  store(platform, 'Hers', 1, { topic: 'release' });
  store(support, 'Good', 2, { up: 1 });
  const { promise, resolve } = Promise.withResolvers<boolean>();
  let isAsked = false;
  support.onCall = ({ type }) => {
    if (type !== 'ranked') return true;
    isAsked = true;
    return promise;
  };
  const opened = open(page);
  await expect.poll(() => isAsked).toBe(true);
  // Both feeds are there by now.
  await page.evaluate(() => window.together.session('platform').board?.ask({ type: 'topics' }));
  await expect(page.getByRole('list', { name: 'Newest' })).toHaveCount(0);
  resolve(true);
  await opened;
  expect(await each(page)).toEqual(['Hers in platform', 'Good in support']);
});

test('on a slow line nothing is seen before one swarm has its place, and then the others have a second', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, '@dana look', 1);
  store(platform, 'Here', 2, { up: 1 });
  store(support, 'There', 3, { up: 1 });
  const held = [platform, support].map((server) => {
    const { promise, resolve } = Promise.withResolvers<boolean>();
    let isAsked = false;
    server.onCall = ({ type }) => {
      if (type !== 'ranked') return true;
      isAsked = true;
      return promise;
    };
    return { isAsked: () => isAsked, letGo: () => resolve(true) };
  });
  const opened = open(page);
  for (const { isAsked } of held) await expect.poll(isAsked).toBe(true);
  await waitOnce(page);
  await expect(page.getByRole('list', { name: 'Newest' })).toHaveCount(0);
  held[0]?.letGo();
  await page.evaluate(() => window.together.session('platform').board?.ask({ type: 'topics' }));
  await expect(page.getByRole('list', { name: 'Newest' })).toHaveCount(0);
  await waitOnce(page);
  await opened;
  expect(await group(page, 'For you')).toEqual(['@dana look in platform']);
  expect(await each(page)).toEqual(['Here in platform']);
});

/** Writes down whatever stands there, also for a moment. */
const watch = (page: Page) =>
  page.addInitScript(() => {
    const seen: string[] = [];
    const namesIn = (group: string) =>
      [...document.querySelectorAll(`ul[aria-label="${group}"] li`)]
        .map((row) => row.firstChild?.textContent?.trim())
        .join(', ');
    new MutationObserver(() => {
      const isThere = document.querySelector('ul[aria-label="Newest"]') !== null;
      const now = isThere ? `${namesIn('From each swarm')} | ${namesIn('Newest')}` : 'nothing';
      if (seen.at(-1) !== now) seen.push(now);
    }).observe(document, { childList: true, subtree: true, characterData: true });
    Object.assign(window, { seen });
  });
const seen = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { seen: string[] }).seen.filter((one, at) => at || one !== 'nothing'),
  );

test('a swarm that is let in only at the second try takes nothing away and brings nothing in', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Here', 1, { up: 1 });
  store(support, 'There', 2, { up: 1 });
  let tries = 0;
  support.onHello = () => (tries += 1) > 1;
  await watch(page);
  await open(page);
  await expect(async () => {
    await page.clock.runFor(200);
    await expect(page.getByRole('button', { name: '1 new' })).toBeVisible({ timeout: 50 });
  }).toPass({ intervals: [20] });
  await page.evaluate(() => window.together.session('support').board?.ask({ type: 'topics' }));
  expect(await seen(page)).toEqual(['Here in platform | ']);
  await press(page, '1 new');
  await expect.poll(() => each(page)).toEqual(['Here in platform', 'There in support']);
});

test('the best comes too late: it pushes nothing down, and stands there the next time', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Nobody is for it', 1);
  store(support, 'Good', 2, { up: 1 });
  const { promise, resolve } = Promise.withResolvers<boolean>();
  let isAsked = false;
  support.onCall = ({ type }) => {
    if (type !== 'ranked') return true;
    isAsked = true;
    return promise;
  };
  await watch(page);
  const opened = open(page);
  await expect.poll(() => isAsked).toBe(true);
  await expect(async () => {
    await waitOnce(page);
    await expect(page.getByRole('list', { name: 'Newest' })).toBeAttached({ timeout: 100 });
  }).toPass();
  await opened;
  resolve(true);
  await page.evaluate(() => window.together.session('support').board?.ask({ type: 'topics' }));
  expect(await seen(page)).toEqual([' | Good in support, Nobody is for it in platform']);
  await press(page, '0 new');
  await expect.poll(() => each(page)).toEqual(['Good in support']);
});

test('after more than can be counted it chooses from what has come, not from before', async ({
  page,
  swarms: { support },
}) => {
  support.followedTopics = ['release'];
  support.mostRows = 1;
  store(support, 'Before', 1, { topic: 'release' });
  await open(page);
  expect(await each(page)).toEqual(['Before in support']);
  for (let at = 2; at < 30; at += 1) store(support, `Hers ${at}`, at, { topic: 'release' });
  await press(page, 'many new');
  await expect.poll(() => each(page)).toEqual(['Hers 29 in support']);
});

test('of more than five the quiet ones stand there, and the others behind a press', async ({
  page,
  swarms: { platform, support },
}) => {
  const others = ['a', 'b', 'c', 'd'].map((name) => new Server(name));
  for (const server of others) await server.open(page);
  await page.addInitScript(() => {
    for (const name of ['a', 'b', 'c', 'd']) localStorage.setItem(`name/${name}`, 'dana');
  });
  for (const [at, server] of [...others, support].entries()) store(server, 'Good', at, { up: 1 });
  // The loudest of them, and the only one with something in her topics.
  store(others[0] as Server, 'Loud', 10, { up: 5, rank: 5 });
  store(others[0] as Server, 'Louder', 11);
  platform.followedTopics = ['release'];
  for (const at of [12, 13, 14, 15]) store(platform, `Hers ${at}`, at, { topic: 'release' });
  await open(page);
  const five = ['Hers 15 in platform', 'Good in b', 'Good in c', 'Good in d', 'Good in support'];
  expect(await each(page)).toEqual(five);
  await press(page, '1 more');
  expect(await each(page)).toEqual([...five, 'Loud in a']);
});
