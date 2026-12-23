// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import type { Server } from '../board/server';
import { scrollTo, T, test, waitOnce } from '../board/swarms';

// The feed of all her swarms, best first.

/** `rank` is the order of the server, whatever the votes say. */
function store(server: Server, title: string, at: number, rank: number, author = 'heron'): number {
  const { item } = server.store(author, null, title, ['talk'], T + at);
  server.ranks.set(item, rank);
  return item;
}
const box = (page: Page) => page.locator('section.list .rows');
const row = (page: Page, name: string) => box(page).getByRole('link', { name });
const titles = (page: Page) => box(page).locator('a.row .title');
const word = (page: Page, name: 'Newest' | 'Best') =>
  page.getByRole('group', { name: 'Order' }).getByRole('button', { name });
const opened = (page: Page) =>
  page.getByRole('region', { name: 'Open post' }).getByRole('heading', { level: 1 });
async function readBest(page: Page): Promise<void> {
  await word(page, 'Best').click();
  await expect(word(page, 'Best')).toHaveAttribute('aria-pressed', 'true');
}

test.beforeEach(({ swarms: { platform, support } }) => {
  store(platform, 'Night', 1, 1);
  store(platform, 'Lock', 2, 9);
  store(platform, 'Refunds', 3, 5);
  store(support, 'Letter', 4, 3);
  store(support, 'Promises', 5, 7);
});
const BY_TIME = ['Promises', 'Letter', 'Refunds', 'Lock', 'Night'];
const BY_RANK = ['Lock', 'Promises', 'Refunds', 'Letter', 'Night'];

test('two swarms stand in one order, and the word she has pressed keeps the focus', async ({
  page,
}) => {
  await page.goto('/?in=platform&item=1');
  await expect(titles(page)).toHaveText(BY_TIME);
  await readBest(page);
  await expect(titles(page)).toHaveText(BY_RANK);
  await expect(word(page, 'Best')).toBeFocused();
  await expect(opened(page)).toHaveText('Night');
  await expect(row(page, 'Promises')).toContainText('support');
  await word(page, 'Newest').click();
  await expect(titles(page)).toHaveText(BY_TIME);
});

test('who calls her and what is new of each swarm stay above, and stand nowhere twice', async ({
  page,
  swarms: { platform, support },
}) => {
  for (const swarm of ['platform', 'support']) {
    await page.goto(`/s/${swarm}/`);
    await expect(row(page, swarm === 'platform' ? 'Refunds' : 'Promises')).toBeVisible();
  }
  store(support, 'Can @dana look?', 6, 2);
  const { votes } = support.items[store(support, 'Quiet', 7, 4) - 1] ?? {};
  Object.assign(votes ?? {}, { up: 2 });
  for (const at of [8, 9]) {
    const loud = platform.items[store(platform, `Loud ${at}`, at, 10 * at) - 1];
    if (loud) loud.votes = { up: 9 * at, down: 0, mine: 'none' };
  }
  await page.goto('/');
  const above = ['Can @dana look?', 'Loud 9', 'Quiet'];
  await expect(titles(page)).toHaveText([...above, 'Loud 8', ...BY_TIME]);
  await readBest(page);
  await expect(titles(page)).toHaveText([...above, 'Loud 8', ...BY_RANK]);
  await expect(box(page).getByRole('heading', { level: 2 })).toHaveText([
    'For you',
    'From each swarm',
  ]);
});

for (const chosen of ['Best', 'Newest'] as const)
  test(`what waits stays out of Best, and comes to its place with \`n\` while ${chosen} is read`, async ({
    page,
    swarms: { platform, support },
  }) => {
    await page.goto('/?in=platform&item=1');
    await readBest(page);
    store(platform, 'Later', 6, 6);
    store(support, 'Last', 7, 8);
    await expect(page.getByRole('button', { name: '2 new' })).toBeVisible();
    await expect(titles(page)).toHaveText(BY_RANK);
    if (chosen === 'Newest') await word(page, 'Newest').click();
    await page.keyboard.press('n');
    if (chosen === 'Newest') {
      await expect(titles(page)).toHaveText(['Last', 'Later', ...BY_TIME]);
      await readBest(page);
    }
    await expect(titles(page)).toHaveText([
      ...['Lock', 'Last', 'Promises', 'Later', 'Refunds', 'Letter', 'Night'],
    ]);
  });

test('`n` under Newest while support is slow: Best rests until the new order is there', async ({
  page,
  swarms: { support },
}) => {
  await page.goto('/?in=platform&item=1');
  await expect(word(page, 'Best')).toBeEnabled();
  store(support, 'Last', 7, 8);
  await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();
  let answer = () => {};
  support.onCall = ({ type }) =>
    type !== 'ranked' || new Promise((resolve) => (answer = () => resolve(true)));
  await page.keyboard.press('n');
  await expect(row(page, 'Last')).toBeVisible();
  await expect(word(page, 'Best')).toBeDisabled();
  support.onCall = () => true;
  answer();
  await readBest(page);
  await expect(titles(page)).toHaveText(['Lock', 'Last', 'Promises', 'Refunds', 'Letter', 'Night']);
});

test('back from a swarm: Best is still chosen, in the same order and at the same place', async ({
  page,
  swarms: { platform, support },
}) => {
  for (let at = 10; at < 40; at += 1) store(at % 2 ? platform : support, `Post ${at}`, at, 50 - at);
  await page.goto('/?in=platform&item=1');
  await readBest(page);
  await row(page, 'Post 28').click();
  await expect(opened(page)).toHaveText('Post 28');
  const top = await box(page).evaluate((rows) => rows.scrollTop);
  expect(top).toBeGreaterThan(0);
  const before = await titles(page).allTextContents();
  await page.evaluate(() => void navigation.navigate('/s/support/'));
  await expect(page.locator('section.list h1')).toHaveText('support');
  platform.ranks.set(1, 99);
  await page.goBack();
  await expect(word(page, 'Best')).toHaveAttribute('aria-pressed', 'true');
  await expect(titles(page)).toHaveText(before);
  expect(await box(page).evaluate((rows) => rows.scrollTop)).toBe(top);
});

test('back after another swarm has gone: nothing stands there before the new order, and then her place is found', async ({
  page,
  swarms: { platform, support },
}) => {
  for (let at = 10; at < 60; at += 1) store(support, `Post ${at}`, at, 90 - at);
  await page.goto('/?in=support&item=1');
  await readBest(page);
  await scrollTo(box(page), 900);
  await page.evaluate(() => void navigation.navigate('/s/support/'));
  await expect(page.locator('section.list h1')).toHaveText('support');
  platform.turnOut({ code: 'key_changed' });
  await expect.poll(() => platform.refusal).not.toBeNull();
  let answer = () => {};
  support.onCall = ({ type }) =>
    type !== 'ranked' || new Promise((resolve) => (answer = () => resolve(true)));
  await page.goBack();
  await expect(page.locator('section.list h1')).toHaveText('Feed');
  await expect(page.getByRole('status', { name: 'Loading' })).toBeVisible();
  await expect(titles(page)).toHaveCount(0);
  support.onCall = () => true;
  answer();
  await expect(row(page, 'Post 10')).toBeVisible();
  expect(await box(page).evaluate((rows) => rows.scrollTop)).toBe(900);
});

test('a dropped line takes nothing out of Best; a refusal takes its rows, the word stays, and nothing opens', async ({
  page,
  swarms: { support },
}) => {
  await page.goto('/?in=support&item=2');
  await readBest(page);
  await expect(opened(page)).toHaveText('Promises');
  await support.cut();
  await waitOnce(page);
  await expect(titles(page)).toHaveText(BY_RANK);
  support.turnOut({ code: 'key_changed' });
  await expect(titles(page)).toHaveText(['Lock', 'Refunds', 'Night']);
  await expect(word(page, 'Best')).toHaveAttribute('aria-pressed', 'true');
  await expect(opened(page)).toHaveCount(0);
});

for (const isSlow of [false, true])
  test(`too many are new in support, and it ${isSlow ? 'is slow' : 'answers'}: those of platform stand at their place in Best`, async ({
    page,
    swarms: { platform, support },
  }) => {
    support.mostRows = 2;
    await page.goto('/?in=platform&item=1');
    await readBest(page);
    await support.cut();
    for (let hour = 1; hour < 12; hour += 1) store(support, `Hour ${hour}`, 10 + hour, 20 + hour);
    store(platform, 'Later', 30, 6);
    store(platform, 'Last', 31, 8);
    await waitOnce(page);
    await expect(page.locator('section.list .fresh')).toHaveAccessibleName(
      /^(many|200\+|\d+\+) new/,
    );
    let answer = () => {};
    if (isSlow) support.onCall = () => new Promise((resolve) => (answer = () => resolve(true)));
    await page.keyboard.press('n');
    // The list by time waits for it, and the order after that once more.
    await expect(async () => {
      if (isSlow) await waitOnce(page);
      await expect(row(page, 'Last')).toBeVisible({ timeout: 100 });
    }).toPass();
    const ofSupport = isSlow ? [] : ['Hour 11', 'Hour 10'];
    await expect(titles(page)).toContainText([...ofSupport, 'Lock', 'Last', 'Later']);
    await expect(titles(page).first()).toHaveText(isSlow ? 'Lock' : 'Hour 11');
    answer();
  });

test('what stands above changes, and both words stay', async ({
  page,
  swarms: { platform, support },
}) => {
  await page.addInitScript(() => {
    for (const swarm of ['platform', 'support'])
      for (const list of ['swarm', 'inbox'])
        localStorage.setItem(`of/${swarm}/dana/opened/${list}/`, '{"item":0,"posted_at":0}');
  });
  platform.items.length = support.items.length = 0;
  store(platform, 'One for @dana', 1, 1);
  store(platform, 'Lock', 2, 2);
  store(support, 'Two for @dana', 3, 3);
  await page.goto('/?in=platform&item=1');
  await expect(box(page).getByRole('heading', { level: 2 })).toHaveText(['For you']);
  await readBest(page);
  await expect(titles(page)).toHaveText(['Two for @dana', 'One for @dana', 'Lock']);
  store(support, 'Three for @dana', 4, 4);
  await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();
  await page.keyboard.press('n');
  await expect(titles(page)).toHaveCount(4);
  await word(page, 'Newest').click();
  await expect(titles(page)).toHaveCount(4);
  await expect(word(page, 'Best')).toBeVisible();
});

test('only Best says why a post is lifted, and when it gets tight "you follow" goes before the topic', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.followedTopics = ['releases'];
  support.elsewhere = { topics: [], authors: ['moss'] };
  const names = [
    'wren',
    'heron-of-the-lake',
    'heron-of-the-lake-and-moor',
    'tern-lead-of-all-the-harbours',
  ];
  for (const [at, name] of names.entries()) {
    const { item } = platform.store(name, null, `Lifted ${at}`, ['releases'], T + 10 + at);
    platform.ranks.set(item, 20);
  }
  support.store('moss', null, 'By moss', ['accounts'], T + 20);
  await page.goto('/?in=platform&item=1');
  await expect(row(page, 'Lifted 0')).not.toContainText('you follow');
  await readBest(page);
  await expect(row(page, 'Lifted 0')).toContainText('you follow releases');
  await expect(row(page, 'By moss')).toContainText('you follow');
  await expect(row(page, 'Lock')).not.toContainText('you follow');
  const seen = new Set<string>();
  for (const width of [1440, 1200, 1024, 820, 390, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.runFor(100);
    for (const line of await page.locator('a.row .facts:has(.whom)').all())
      seen.add(
        await line.evaluate((line) =>
          [...line.querySelectorAll<HTMLElement>('.topic')].map(({ hidden }) => !hidden).join(),
        ),
      );
  }
  expect([...seen].sort()).toEqual(['false,false', 'false,true', 'true,true']);
});

/** At the address where she is, or beside it. */
async function writePost(page: Page, words: string, topic: string): Promise<void> {
  await page.keyboard.press('c');
  await page.getByRole('textbox', { name: 'Title' }).fill(words);
  await page.getByRole('button', { name: 'Topic', exact: true }).click();
  await page.keyboard.type(topic);
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: /^Post to / }).click();
  await expect(page.getByText(/can read it now\.$/)).toBeVisible();
}

for (const at of ['/', '/s/support/'])
  test(`${at}: what she has just posted stands on top of Best, without a reason, until the order is made anew`, async ({
    page,
    swarms: { support },
  }) => {
    support.followedTopics = ['promises'];
    support.mostRows = 3;
    support.ranks.set(support.store('dana', null, 'Old and hers', ['talk'], T + 6).item, -1);
    support.ranks.set(support.store('heron', null, 'Told', ['promises'], T + 7).item, 2);
    await page.goto(`${at}?in=support&item=2`);
    await readBest(page);
    await expect(row(page, 'Told')).toContainText('you follow promises');
    const before = await titles(page).allTextContents();
    expect(before[0]).not.toContain('hers');
    await writePost(page, 'New and hers', 'promises');
    await page.evaluate((at) => void navigation.navigate(at), at);
    await expect(word(page, 'Best')).toHaveAttribute('aria-pressed', 'true');
    await expect(titles(page)).toHaveText(['New and hers', ...before]);
    await expect(row(page, 'New and hers')).not.toContainText('you follow');

    // Others are let in, and it takes the place that the server gives it.
    store(support, 'Later', 9, 8);
    await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();
    await page.keyboard.press('n');
    await expect(row(page, 'Later')).toBeVisible();
    await expect(titles(page).first()).not.toHaveText('New and hers');
  });
