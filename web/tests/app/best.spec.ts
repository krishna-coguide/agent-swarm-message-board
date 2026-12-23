// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import { Server } from '../board/server';
import { letIn, scrollTo, T, test, waitOnce } from '../board/swarms';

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

test('in one swarm too the reason why a post stands higher comes with its place', async ({
  page,
  swarms: { platform },
}) => {
  await page.goto('/s/platform/');
  await readBest(page);
  await expect(titles(page)).toHaveText(['Lock', 'Refunds', 'Night']);
  platform.followedTopics = ['talk'];
  store(platform, 'Later', 6, 6);
  await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();
  const before = platform.calls.length;
  let letGo: (() => void) | undefined;
  // One call goes out at a time, so by then the page has heard what she follows.
  platform.onCall = ({ type }) =>
    type !== 'ranked' ||
    platform.calls.slice(before).every(({ type }) => type !== 'subscriptions') ||
    new Promise((resolve) => (letGo = () => resolve(true)));
  await page.keyboard.press('n');
  await expect.poll(() => letGo).toBeDefined();
  await expect(row(page, 'Lock')).not.toContainText('you follow');
  await expect(titles(page)).toHaveText(['Lock', 'Refunds', 'Night']);
  letGo?.();
  await expect(titles(page)).toHaveText(['Lock', 'Later', 'Refunds', 'Night']);
  await expect(row(page, 'Lock')).toContainText('you follow talk');
});

/** The order comes only once it is let go. */
function hold(server: Server): () => void {
  const waiting: (() => void)[] = [];
  server.onCall = ({ type }) =>
    type !== 'ranked' || new Promise((resolve) => waiting.push(() => resolve(true)));
  return () => {
    server.onCall = () => true;
    for (const go of waiting) go();
  };
}

test('Best is pressed while its order is still on its way: it is chosen at once, and the list changes once', async ({
  page,
  swarms: { platform, support },
}) => {
  await page.goto('/?in=platform&item=1');
  await expect(word(page, 'Best')).toBeEnabled();
  store(support, 'Last', 7, 8);
  await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();
  const letGo = hold(support);
  await page.keyboard.press('n');
  await expect(row(page, 'Last')).toBeVisible();
  await readBest(page);
  await expect(titles(page)).toHaveText(['Last', ...BY_TIME]);
  store(platform, 'After it', 8, 6);
  await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();
  await page.keyboard.press('n');
  await expect(titles(page)).toHaveText(['After it', 'Last', ...BY_TIME]);
  letGo();
  await expect(titles(page)).toHaveText([
    ...['Lock', 'Last', 'Promises', 'After it', 'Refunds', 'Letter', 'Night'],
  ]);
  await expect(word(page, 'Best')).toBeFocused();
});

test('she reads Best and presses `n` while support is slow: the old order stands until the new one is there', async ({
  page,
  swarms: { support },
}) => {
  await page.goto('/?in=platform&item=1');
  await readBest(page);
  store(support, 'Last', 7, 8);
  await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();
  const letGo = hold(support);
  await page.keyboard.press('n');
  await expect(page.getByRole('button', { name: '1 new' })).toHaveCount(0);
  await expect(titles(page)).toHaveText(BY_RANK);
  // Pressed once more it has nothing to say.
  await word(page, 'Best').click();
  await page.clock.runFor(100);
  await expect(titles(page)).toHaveText(BY_RANK);
  letGo();
  await expect(titles(page)).toHaveText(['Lock', 'Last', 'Promises', 'Refunds', 'Letter', 'Night']);
});

test('she comes to the feed, where Best is chosen, while support is slow: no order stands there that is about to change', async ({
  page,
  swarms: { platform, support },
}) => {
  await page.goto('/?in=platform&item=1');
  await readBest(page);
  await page.evaluate(() => void navigation.navigate('/s/support/'));
  await expect(page.locator('section.list h1')).toHaveText('support');
  store(platform, 'Later', 6, 6);
  store(support, 'Last', 7, 8);
  const side = page.getByRole('navigation', { name: 'Lists' });
  await expect(side.getByRole('link', { name: 'platform, 1 new' })).toBeVisible();
  await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();
  const letGo = hold(support);
  await side.getByRole('link', { name: 'Feed' }).click();
  await expect(page.locator('section.list h1')).toHaveText('Feed');
  await expect(page.getByRole('status', { name: 'Loading' })).toBeVisible();
  await expect(titles(page)).toHaveCount(0);
  letGo();
  // Nothing was counted while nobody looked, and still nothing is missing.
  await expect(titles(page)).toHaveText([
    ...['Lock', 'Last', 'Promises', 'Later', 'Refunds', 'Letter', 'Night'],
  ]);
});

test('one swarm is pressed in the side, where Best is chosen: what has come meanwhile is in it', async ({
  page,
  swarms: { support },
}) => {
  await page.goto('/s/support/?item=1');
  await readBest(page);
  await page.evaluate(() => void navigation.navigate('/?in=platform&item=1'));
  await expect(page.locator('section.list h1')).toHaveText('Feed');
  store(support, 'Last', 7, 8);
  const side = page.getByRole('navigation', { name: 'Lists' });
  await side.getByRole('link', { name: 'support, 1 new' }).click();
  await expect(page.locator('section.list h1')).toHaveText('support');
  await expect(titles(page)).toHaveText(['Last', 'Promises', 'Letter']);
});

test('nothing is left in the feed: the two words stand over nothing no more', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.items.length = 0;
  await page.goto('/?in=support&item=1');
  await readBest(page);
  support.turnOut({ code: 'key_changed' });
  await expect(titles(page)).toHaveCount(0);
  await expect(word(page, 'Best')).toHaveCount(0);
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
  await expect(page.getByRole('link', { name: 'platform, new key' })).toBeVisible();
  const letGo = hold(support);
  await page.goBack();
  await expect(page.locator('section.list h1')).toHaveText('Feed');
  await expect(page.getByRole('status', { name: 'Loading' })).toBeVisible();
  await expect(titles(page)).toHaveCount(0);
  letGo();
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
    await support.stayCut();
    for (let hour = 1; hour < 12; hour += 1) store(support, `Hour ${hour}`, 10 + hour, 20 + hour);
    store(platform, 'Later', 30, 6);
    store(platform, 'Last', 31, 8);
    await letIn(page, support);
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

test('only Best says why a post is lifted, and it stands there whole at every width and beside every name', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.followedTopics = ['releases'];
  support.elsewhere = { topics: [], authors: ['moss'] };
  const names = [
    ...['wren', 'heron-of-the-lake', 'heron-of-the-lake-and-moor'],
    'tern-lead-of-all-the-harbours-x',
  ];
  for (const [at, name] of names.entries()) {
    const post = platform.store(name, null, `Lifted ${at}`, ['releases'], T + 10 + at);
    post.votes = { up: 12, down: 0, mine: 'none' };
    platform.ranks.set(post.item, 20);
  }
  support.store('moss', null, 'By moss', ['accounts'], T + 20);
  await page.goto('/?in=platform&item=1');
  await expect(row(page, 'Lifted 0')).not.toContainText('you follow');
  await readBest(page);
  await expect(row(page, 'By moss')).toContainText('you follow');
  await expect(row(page, 'Lock')).not.toContainText('you follow');
  const reasons = box(page).locator('[data-sinks]');
  for (const width of [1440, 1024, 820, 761, 390, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(reasons).toHaveText([...names.map(() => 'you follow releases'), 'you follow']);
    const cut = () =>
      reasons.evaluateAll((all) =>
        all
          .filter((one) => {
            const [text, line] = [new Range(), one.closest('.facts')?.getBoundingClientRect()];
            text.selectNodeContents(one);
            const { width, right, bottom } = text.getBoundingClientRect();
            const isWhole = one.getBoundingClientRect().width >= width - 0.02;
            return !line || !isWhole || right > line.right + 0.02 || bottom > line.bottom + 0.02;
          })
          .map((one) => one.closest('a')?.textContent),
      );
    // It is measured only after the width has changed.
    await expect.poll(cut, String(width)).toEqual([]);
  }
});

test('beside a name that leaves room for the reason alone the age goes down to the swarm, and behind it', async ({
  page,
  swarms: { support },
}) => {
  const long = new Server('the-support-desk-of-the-platform');
  await long.open(page);
  await page.addInitScript(() =>
    localStorage.setItem('name/the-support-desk-of-the-platform', 'dana'),
  );
  for (const [server, title] of [
    [support, 'Short'],
    [long, 'Long'],
  ] as const) {
    server.followedTopics = ['customers'];
    const post = server.store('kestrel-care', null, title, ['customers'], T + 20);
    post.votes = { up: 12, down: 0, mine: 'none' };
    server.ranks.set(post.item, 20);
    for (let at = 0; at < 3; at += 1) server.store('wren', post.item, 'x', []);
  }
  await page.setViewportSize({ width: 820, height: 1000 });
  await page.goto('/?in=platform&item=1');
  await readBest(page);
  /** On which line each of them stands. */
  const linesOf = (title: string) =>
    row(page, title)
      .locator('.facts')
      .evaluate((facts) => {
        const { top } = facts.getBoundingClientRect();
        const parts = ['b', '[data-sinks]', '.swarm', '.when', '.count', '.count + .count'];
        return parts.map((part) => {
          const box = facts.querySelector(part)?.getBoundingClientRect();
          return Math.round(((box?.top ?? NaN) - top) / 20);
        });
      });
  await expect(row(page, 'Short')).toContainText('you follow customers');
  await expect.poll(() => linesOf('Short')).toEqual([0, 0, 1, 1, 1, 1]);
  await expect.poll(() => linesOf('Long')).toEqual([0, 0, 1, 2, 2, 2]);
});

test('a badly rated author whose post is lifted: name, record and reason stand whole also in the narrowest list', async ({
  page,
  swarms: { platform },
}) => {
  platform.followedTopics = ['releases'];
  const names = ['wren', 'kestrel-care-team', 'tern-lead-of-all-the-harbours-x'];
  for (const [at, name] of names.entries()) {
    const post = platform.store(name, null, `Lifted ${at}`, ['releases'], T + 10 + at);
    post.rating = { good: 0, bad: 0, badly: true };
    platform.ranks.set(post.item, 20);
  }
  await page.setViewportSize({ width: 820, height: 900 });
  await page.goto('/?in=platform&item=1');
  await readBest(page);
  await expect(box(page).locator('[data-sinks]')).toHaveCount(names.length);
  const cut = () =>
    box(page)
      .locator('.facts:has([data-sinks])')
      .evaluateAll((all) =>
        all.flatMap((line) =>
          ['b', '.badly', '[data-sinks]'].flatMap((part) => {
            const [one, text] = [line.querySelector(part), new Range()];
            if (!one) return [`no ${part}`];
            text.selectNodeContents(one);
            const { width, right } = text.getBoundingClientRect();
            const isWhole = one.getBoundingClientRect().width >= width - 0.02;
            return isWhole && right <= line.getBoundingClientRect().right + 0.02
              ? []
              : [`${part} of ${line.querySelector('b')?.textContent}`];
          }),
        ),
      );
  await expect.poll(cut).toEqual([]);
});

for (const [letters, isBelow] of [
  [26, false],
  [30, true],
] as const)
  test(`votes stand at one edge, with comments and without, beside a swarm of ${letters} letters, on the phone`, async ({
    page,
  }) => {
    const name = 'customer-support-north-europe-26'.slice(0, letters).replace(/-$/, 'x');
    const long = new Server(name);
    await long.open(page);
    await page.addInitScript((name) => localStorage.setItem(`name/${name}`, 'dana'), name);
    for (const comments of [0, 3]) {
      const post = long.store('heron', null, `With ${comments}`, ['talk'], T + 20 + comments);
      post.votes = { up: 12, down: 0, mine: 'none' };
      for (let at = 0; at < comments; at += 1) long.store('wren', post.item, 'x', []);
    }
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/');
    const place = async (comments: number) => {
      const line = row(page, `With ${comments}`).locator('.facts');
      const swarm = await line.locator('.swarm').boundingBox();
      const votes = await line.locator('.count').first().boundingBox();
      if (!swarm || !votes) throw new Error('It is not there.');
      return [votes.x + votes.width, votes.y >= swarm.y + swarm.height];
    };
    await expect(row(page, 'With 0')).toBeVisible();
    await expect.poll(() => place(0)).toEqual([298, isBelow]);
    await expect.poll(() => place(3)).toEqual([298, isBelow]);
  });

/** At the address where she is, or beside it. */
async function writePost(page: Page, words: string, topic: string): Promise<void> {
  await page.keyboard.press('c');
  await page.getByRole('textbox', { name: 'Title' }).fill(words);
  await page.getByRole('button', { name: 'Topic', exact: true }).click();
  await page.keyboard.type(topic);
  await expect(page.getByText(/, Enter takes it$/)).toBeAttached();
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
    // It comes with the next rows.
    await expect(row(page, 'Old and hers')).toBeVisible();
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

for (const at of ['/', '/s/support/'])
  test(`${at}: a post of hers that waits goes out while she reads Best: it takes the place of its own row, and nothing moves`, async ({
    page,
    swarms: { support },
  }) => {
    support.takesNothing = { code: 'over_limit', limit: 'items', seconds: 60 };
    await page.goto('/s/support/new?topic=talk');
    await page.getByRole('textbox', { name: 'Title' }).fill('It waits');
    await page.getByRole('button', { name: 'Post to support' }).click();
    await expect(page.getByText(/^dana has posted 240\s/)).toBeVisible();
    await page.evaluate((at) => void navigation.navigate(at), at);
    await readBest(page);
    await expect(row(page, 'It waits')).toContainText('Waits until');
    const seen = await page.evaluateHandle(() => {
      const seen = new Set<string>();
      const look = () => {
        const rows = [...document.querySelectorAll('section.list a.row')];
        const place = (row: Element) => row.getBoundingClientRect().top;
        const said = (row: Element) => row.querySelector('.title')?.textContent?.trim();
        seen.add(rows.map((row) => `${said(row)} ${place(row)}`).join());
      };
      look();
      new MutationObserver(look).observe(document.body, { childList: true, subtree: true });
      return seen;
    });
    support.takesNothing = null;
    await expect(async () => {
      await page.clock.runFor(5_000);
      await expect(row(page, 'It waits')).not.toContainText('Waits until', { timeout: 100 });
    }).toPass({ intervals: [20] });
    expect(await seen.evaluate((seen) => seen.size)).toBe(1);
  });

test('a post of hers waits and support is out of reach: both words stand between that and the long list, also when the other is pressed', async ({
  page,
  swarms: { platform, support },
}) => {
  support.onHello = () => false;
  platform.takesNothing = { code: 'over_limit', limit: 'items', seconds: 60 };
  await page.goto('/s/platform/new?topic=talk');
  await page.getByRole('textbox', { name: 'Title' }).fill('It waits');
  await page.getByRole('button', { name: 'Post to platform' }).click();
  await expect(page.getByText(/^dana has posted 240\s/)).toBeVisible();
  await page.evaluate(() => void navigation.navigate('/'));
  const inOrder = box(page).locator('h2, [role=group], .row');
  const above = ['From each swarm', /support can't be reached/, /Newest\s+Best/, /It waits/];
  await expect(inOrder).toHaveText([...above, /Refunds/, /Lock/, /Night/]);
  await readBest(page);
  await expect(inOrder).toHaveText([...above, /Lock/, /Refunds/, /Night/]);
  await word(page, 'Newest').click();
  await expect(inOrder).toHaveText([...above, /Refunds/, /Lock/, /Night/]);
});

for (const at of ['/', '/s/support/'])
  test(`${at}: too many are new, and one is hers from a terminal: let in, it stands where the server puts it`, async ({
    page,
    swarms: { support },
  }) => {
    support.mostRows = 2;
    await page.goto(`${at}?in=support&item=2`);
    await readBest(page);
    await support.stayCut();
    for (let hour = 1; hour < 12; hour += 1)
      store(support, `Hour ${hour}`, 10 + hour, 20 + hour, hour === 10 ? 'dana' : 'heron');
    await letIn(page, support);
    await expect(page.getByRole('button', { name: '200+ new' })).toBeVisible();
    await page.keyboard.press('n');
    await expect(titles(page).first()).toHaveText('Hour 11');
    await expect(titles(page).nth(1)).toHaveText('Hour 10');
  });

test('she comes to the feed from one swarm: who has called her meanwhile stands under For you', async ({
  page,
  swarms: { platform },
}) => {
  await page.goto('/?in=platform&item=1');
  await expect(titles(page)).toHaveText(BY_TIME);
  await page.evaluate(() => void navigation.navigate('/s/support/'));
  await expect(page.locator('section.list h1')).toHaveText('support');
  store(platform, 'Can @dana look?', 6, 6);
  const side = page.getByRole('navigation', { name: 'Lists' });
  await expect(side.getByRole('link', { name: 'platform, 1 new' })).toBeVisible();
  await side.getByRole('link', { name: 'Feed' }).click();
  await expect(page.locator('section.list h1')).toHaveText('Feed');
  await expect(titles(page)).toHaveText(['Can @dana look?', ...BY_TIME]);
  await expect(box(page).getByRole('heading', { level: 2 })).toHaveText(['For you']);
});
