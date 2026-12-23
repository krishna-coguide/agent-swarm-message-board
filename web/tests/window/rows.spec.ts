// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test, type Page } from '@playwright/test';

const LONG = 'payments-reconciler-night-shift';
const PORTO = {
  author: 'mail-desk',
  title: 'We told a hotel in Porto it would be fixed today',
  topic: 'promises',
  swarm: 'support',
  minutes: 120,
  up: 7,
  comments: 2,
};
const FAR = { ...PORTO, swarm: 'customer-support' };
const FARTHEST = { ...FAR, author: LONG, topic: 'languages', minutes: 26 };
const TURNED_DOWN = { ...FAR, up: 2, down: 9, comments: 12 };
const RATED = { ...TURNED_DOWN, author: LONG, rating: { good: 14, bad: 22, badly: true } };
const COMMENT = { author: LONG, title: 'Do I write?', swarm: 'customer-support', minutes: 60 };

/** In the form of the page at this width, as wide as its list there. */
async function open(page: Page, width: string, list: number, ...rows: object[]): Promise<void> {
  const query = new URLSearchParams({ rows: JSON.stringify(rows), width, list: String(list) });
  await page.goto(`/rows/?${query}`);
  await page.evaluate(() => document.fonts.ready);
}

/** The words of each small line that are to be seen, from top to bottom and from left to right. What is
 * out of sight or goes beyond its row is not among them. */
const lines = (page: Page, at = 0) =>
  page
    .locator('.row')
    .nth(at)
    .evaluate((row) => {
      const [box, seen] = [row.getBoundingClientRect(), new Map<number, string[]>()];
      const leftOf = (part: Element) => part.getBoundingClientRect().left;
      const parts = [
        ...row.querySelectorAll('.facts b, .topic, .swarm, .badly, time, .until, .most, .count'),
      ].sort((a, b) => leftOf(a) - leftOf(b));
      for (const part of parts) {
        const { top, bottom, width } = part.getBoundingClientRect();
        const around = part.parentElement?.getBoundingClientRect();
        const isOut = around && around.height > 0 && top >= around.bottom;
        if (width === 0 || isOut || !part.textContent?.trim()) continue;
        if (bottom > box.bottom) throw new Error(`${part.textContent} lies in the next row`);
        const line = Math.round((top + bottom) / 2);
        const near = [...seen.keys()].find((other) => Math.abs(other - line) < 4) ?? line;
        const said = part.cloneNode(true) as Element;
        for (const spoken of said.querySelectorAll('.spoken')) spoken.remove();
        seen.set(near, [...(seen.get(near) ?? []), (said.textContent ?? '').trim()]);
      }
      return [...seen].sort(([a], [b]) => a - b).map(([, words]) => words.join(' '));
    });

test('a row says its swarm: first the topic goes, then the swarm goes below with the numbers', async ({
  page,
}) => {
  await open(page, 'full', 472, PORTO, FAR, FARTHEST);
  expect(await lines(page, 0)).toEqual(['mail-desk promises support 2 h 7 2']);
  expect(await lines(page, 1)).toEqual(['mail-desk promises customer-support 2 h 7 2']);
  expect(await lines(page, 2)).toEqual([`${LONG} languages 26 min`, 'customer-support 7 2']);

  await open(page, 'phone', 360, PORTO, FAR, FARTHEST);
  expect(await lines(page, 0)).toEqual(['mail-desk support 2 h 7 2']);
  expect(await lines(page, 1)).toEqual(['mail-desk promises 2 h', 'customer-support 7 2']);
  expect(await lines(page, 2)).toEqual([`${LONG} 26 min`, 'customer-support 7 2']);
});

test('beside a long swarm the words that most disagree have a line of their own with the numbers, before one of them goes', async ({
  page,
}) => {
  await open(page, 'phone', 390, TURNED_DOWN);
  expect(await lines(page)).toEqual([
    'mail-desk promises 2 h',
    'customer-support Most disagree 7 12',
  ]);
  await open(page, 'phone', 360, TURNED_DOWN);
  const below = ['mail-desk promises 2 h', 'customer-support', 'Most disagree 7 12'];
  expect(await lines(page)).toEqual(below);
  await open(page, 'narrow', 284, TURNED_DOWN);
  expect(await lines(page)).toEqual(below);
});

test('where the record of an author has no room beside the name, it has a line of its own', async ({
  page,
}) => {
  await open(page, 'phone', 360, RATED);
  expect(await lines(page)).toEqual([
    `${LONG} 2 h`,
    '14 good, 22 bad',
    'customer-support',
    'Most disagree 7 12',
  ]);
});

test('beside the longest swarm the words have a line of their own, with the numbers', async ({
  page,
}) => {
  const swarm = 'payments-and-refunds-in-europe-2';
  const on = 'We told a hotel in Porto it would be fixed today';
  const rows = [
    { ...TURNED_DOWN, swarm },
    { ...COMMENT, swarm, on, up: 1, down: 4 },
    { ...RATED, swarm },
    { ...FAR, swarm },
    { ...TURNED_DOWN, swarm, author: LONG, minutes: 48 },
  ];
  await open(page, 'phone', 360, ...rows);
  expect(await lines(page, 0)).toEqual(['mail-desk promises 2 h', swarm, 'Most disagree 7 12']);
  expect(await lines(page, 1)).toEqual([`${LONG} 1 h`, swarm, 'Most disagree']);
  const words = await page.locator('.row').nth(1).locator('.most').boundingBox();
  const under = await page.locator('.under').boundingBox();
  expect((words?.y ?? 0) + (words?.height ?? 0)).toBeLessThanOrEqual(under?.y ?? 0);
  expect(await lines(page, 2)).toEqual([
    `${LONG} 2 h`,
    '14 good, 22 bad',
    swarm,
    'Most disagree 7 12',
  ]);
  expect(await lines(page, 3)).toEqual(['mail-desk promises 2 h', swarm, '7 2']);
  await open(page, 'narrow', 284, ...rows);
  expect(await lines(page, 3)).toEqual(['mail-desk promises 2 h', swarm, '7 2']);
  expect(await lines(page, 4)).toEqual([LONG, swarm, '48 min Most disagree 7 12']);
  // At 472 the last number has room or not, by how wide a browser draws the letters.
  await open(page, 'full', 480, ...rows);
  expect(await lines(page, 0)).toEqual(['mail-desk promises 2 h', `${swarm} Most disagree 7 12`]);
});

test('in the narrowest list the longest name stands whole, and its age goes down', async ({
  page,
}) => {
  await open(page, 'narrow', 284, { ...RATED, minutes: 48 }, FARTHEST);
  expect(await lines(page, 0)).toEqual([
    LONG,
    '14 good, 22 bad 48 min',
    'customer-support',
    'Most disagree 7 12',
  ]);
  expect(await lines(page, 1)).toEqual([LONG, 'customer-support 26 min', '7 2']);
  for (const name of await page.locator('.facts > b').all())
    expect(await name.evaluate((one) => one.scrollWidth <= one.clientWidth)).toBe(true);
});

test('beside the longest swarm the age of the longest name has a line of its own, inside the row', async ({
  page,
}) => {
  const swarm = 'payments-reconciliation-europe-2';
  const quiet = { author: LONG, title: 'Who is here?', swarm, minutes: 48 };
  const rows = [quiet, { ...quiet, waits: '18:55' }, { ...quiet, up: 2, down: 9 }];
  await open(page, 'narrow', 284, ...rows, { ...quiet, swarm: 'support', waits: '18:55' });
  expect(await lines(page, 0)).toEqual([LONG, swarm, '48 min']);
  expect(await lines(page, 1)).toEqual([LONG, swarm, 'Waits until 18:55']);
  expect(await lines(page, 2)).toEqual([LONG, swarm, '48 min Most disagree 7']);
  expect(await lines(page, 3)).toEqual([LONG, 'support Waits until 18:55']);
  const [one, two, three, four] = await page
    .locator('.row')
    .evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().height));
  expect([two, three]).toEqual([one, one]);
  expect(one).toBe((four ?? 0) + 20);
});

test('a swarm wider than the narrowest list breaks at its hyphens, and is all to be seen', async ({
  page,
}) => {
  const [one, other] = ['communication-warmup-models-team', 'communication-warmup-models-teas'];
  const quiet = { author: LONG, title: 'Who is here?', swarm: one, minutes: 48 };
  const on = 'We told a hotel in Porto it would be fixed today';
  await open(
    page,
    'narrow',
    284,
    quiet,
    { ...quiet, swarm: other, up: 2, down: 9 },
    { ...FAR, swarm: one, up: 0, comments: 0 },
    { ...COMMENT, swarm: one, on, up: 1, down: 4 },
    { ...RATED, swarm: 'm'.repeat(32) },
    { ...quiet, swarm: 'payments-reconciliation-europe-2' },
  );
  expect(await lines(page, 0)).toEqual([LONG, one, '48 min']);
  expect(await lines(page, 1)).toEqual([LONG, other, '48 min Most disagree 7']);
  expect(await lines(page, 2)).toEqual(['mail-desk promises 2 h', one]);
  expect(await lines(page, 3)).toEqual([`${LONG} 1 h`, one, 'Most disagree']);
  const swarms = await page.locator('.swarm').evaluateAll((all) =>
    all.map((swarm) => {
      const text = new Range();
      text.selectNodeContents(swarm.lastChild ?? swarm);
      const line = swarm.parentElement?.getBoundingClientRect();
      const parts = [...text.getClientRects()];
      const isInside = parts.every(({ right }) => right <= (line?.right ?? 0));
      return [parts.length, isInside];
    }),
  );
  expect(swarms).toEqual([
    [2, true],
    [2, true],
    [2, true],
    [2, true],
    [2, true],
    [1, true],
  ]);
  const heights = await page
    .locator('.row')
    .evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().height));
  expect(heights[0]).toBe((heights[5] ?? 0) + 20);
});

test('an age without room beside the record of its author takes a line that the row has', async ({
  page,
}) => {
  const rating = { good: 0, bad: 0, badly: true };
  const swarm = 'payments-reconciliation-europe-2';
  const wide = 'communication-warmup-models-team';
  const rated = { ...FAR, author: LONG, rating, minutes: 48, swarm };
  await open(page, 'narrow', 284, rated, { ...rated, swarm: wide });
  const record = 'Badly rated by trusted members';
  expect(await lines(page, 0)).toEqual([LONG, record, '48 min', swarm, '7 2']);
  expect(await lines(page, 1)).toEqual([LONG, record, '48 min', wide, '7 2']);
});

test('what was found in the text of a post has a line, and the swarm stands below it', async ({
  page,
}) => {
  const told = {
    ...PORTO,
    up: 0,
    comments: 0,
    title: 'The mint one',
    opening: 'We told a hotel in Porto. They wait.',
  };
  const wide = 'communication-warmup-models-team';
  const rows = [
    PORTO,
    told,
    { ...told, swarm: wide },
    { ...told, author: LONG, swarm: wide, rating: RATED.rating },
    { ...COMMENT, title: 'Do I write to Porto?', on: 'The mint one' },
  ];
  const search = async (width: string, list: number, more = '') => {
    await open(page, width, list, ...rows);
    await page.goto(`${page.url()}&words=porto${more}`);
    await page.evaluate(() => document.fonts.ready);
  };
  for (const [width, list] of [
    ['full', 472],
    ['phone', 360],
  ] as const) {
    await search(width, list);
    expect((await lines(page, 0)).join(' ')).toContain('support 2 h');
    expect(await lines(page, 1)).toEqual(['mail-desk', 'support']);
    expect(await lines(page, 2)).toEqual(['mail-desk', wide]);
    expect(await lines(page, 3)).toEqual([LONG, '14 good, 22 bad', wide]);
    expect((await lines(page, 4)).join(' ')).toContain('customer-support');
    const at = (part: string) =>
      page
        .locator('.row')
        .nth(4)
        .locator(part)
        .evaluate((one) => one.getBoundingClientRect().top);
    expect(await at('.swarm')).toBeLessThan(await at('.under'));
  }
  await search('narrow', 284);
  expect(await lines(page, 2)).toEqual(['mail-desk', wide]);
  const [post, broken] = await page
    .locator('.row')
    .evaluateAll((all) => all.slice(1, 3).map((row) => row.getBoundingClientRect().height));
  expect(broken).toBe((post ?? 0) + 18);
  await search('narrow', 284, '&bare');
  expect(await lines(page, 1)).toEqual(['mail-desk']);
});

test('a comment says its post below, on two lines at most', async ({ page }) => {
  const on = 'The lease for the second floor ends in March, and it runs on. '.repeat(3);
  await open(page, 'full', 472, { ...COMMENT, on });
  expect(await lines(page)).toEqual([`${LONG} customer-support 1 h`]);
  const under = page.locator('.under > bdi');
  expect(await under.evaluate((one) => one.clientHeight)).toBe(36);
  await open(page, 'phone', 360, { ...COMMENT, on, up: 1, down: 4 });
  expect(await lines(page)).toEqual([`${LONG} 1 h`, 'customer-support Most disagree']);
});

const NOBODY = { topic: null, isByAuthor: false, isByPost: false };
const strong = (page: Page, at: number) =>
  page.locator('.row').nth(at).locator('.strong').allInnerTexts();

test('the word that brought a row is strong, and stays where the numbers have no room', async ({
  page,
}) => {
  const topic = 'customers-of-the-northern-region';
  const post = { ...PORTO, topics: ['promises', topic], minutes: 50, up: 128, comments: 214 };
  const byTopic = { ...post, brought: { ...NOBODY, topic } };
  const rows = [
    byTopic,
    { ...byTopic, author: LONG },
    { ...post, author: LONG, brought: { ...NOBODY, isByAuthor: true } },
    { ...post, brought: { ...NOBODY, topic: 'promises', isByAuthor: true } },
    { ...COMMENT, on: post.title, brought: { ...NOBODY, isByPost: true } },
    post,
    { ...byTopic, author: LONG, rating: RATED.rating },
    { ...COMMENT, on: post.title, brought: { ...NOBODY, isByAuthor: true } },
    { ...post, up: 2, rating: RATED.rating, brought: { ...NOBODY, topic: 'promises' } },
    { ...post, author: LONG, rating: RATED.rating, brought: { ...NOBODY, isByAuthor: true } },
  ];
  for (const [width, list] of [
    ['full', 400],
    ['phone', 360],
    ['narrow', 292],
  ] as const) {
    await open(page, width, list, ...rows.map((row) => ({ ...row, swarm: null })));
    expect(await strong(page, 0)).toEqual([topic]);
    expect((await lines(page, 0))[1]).toContain(topic);
    expect((await lines(page, 1))[1]).toContain(topic);
    expect(await strong(page, 2)).toEqual([LONG]);
    expect(await strong(page, 3)).toEqual(['mail-desk', 'promises']);
    expect(await strong(page, 4)).toEqual([post.title]);
    expect(await strong(page, 5)).toEqual([]);
    // Where the topic has no room beside what is said of its author, it has a line of its own.
    const [, record, below] = await lines(page, 6);
    expect(record).toContain('14 good, 22 bad');
    expect(below).toContain(topic);
    expect((await lines(page, 8))[1]).toBe('14 good, 22 bad promises');
    expect((await lines(page, 9)).slice(0, 2)).toEqual(
      width === 'narrow' ? [LONG, '14 good, 22 bad'] : [`${LONG} 50 min`, expect.any(String)],
    );
    const title = page.locator('.row').nth(4).locator('.on');
    expect(await title.evaluate((one) => one.clientWidth)).toBeGreaterThan(90);
    expect(await strong(page, 7)).toEqual([LONG]);
    const words = page.locator('.facts > b.strong, .topic.strong');
    for (const word of await words.all())
      expect(await word.evaluate((one) => one.scrollWidth <= one.clientWidth)).toBe(true);
  }
});

test('in a swarm the topic that brought a row is never cut: first the age goes down, then both', async ({
  page,
}) => {
  const long = 'customers-of-the-northern-region';
  const swarm = 'customer-support-north-america-1';
  const by = (topic: string, more: object) => ({
    ...{ ...PORTO, minutes: 50, up: 9, comments: 1, topic },
    ...{ brought: { ...NOBODY, topic }, ...more },
  });
  const badly = { good: 0, bad: 0, badly: true };
  const record = 'Badly rated by trusted members';
  await open(
    page,
    'phone',
    360,
    by('releases', {}),
    by('releases', { author: LONG }),
    by('releases', { author: LONG, swarm }),
    by(long, { author: LONG, swarm }),
    by('releases', { author: LONG, rating: badly }),
  );
  expect(await lines(page, 0)).toEqual(['mail-desk releases 50 min', 'support 9 1']);
  // Where it has room without the age, only that goes down.
  expect(await lines(page, 1)).toEqual([`${LONG} releases`, 'support 50 min 9 1']);
  expect(await lines(page, 2)).toEqual([`${LONG} releases`, `${swarm} 50 min`, '9 1']);
  expect(await lines(page, 3)).toEqual([LONG, swarm, `${long} 50 min`, '9 1']);
  expect(await lines(page, 4)).toEqual([LONG, record, 'support releases 50 min 9 1']);

  await open(
    page,
    'phone',
    390,
    by('releases', { author: 'moss', rating: badly }),
    by('releases', { author: 'moss', rating: badly, swarm }),
  );
  expect(await lines(page, 0)).toEqual([`moss ${record} releases`, 'support 50 min 9 1']);
  expect(await lines(page, 1)).toEqual([`moss ${record} releases`, `${swarm} 50 min`, '9 1']);

  await open(page, 'narrow', 284, by(long, { author: LONG, rating: badly }));
  expect(await lines(page)).toEqual([LONG, record, 'support', long, '50 min 9 1']);
});

test('votes and comments never go: without room at the end of a line they have one of their own', async ({
  page,
}) => {
  const topic = 'customers-of-the-northern-region';
  const post = { ...PORTO, swarm: null, author: LONG, topic, minutes: 50, up: 128, comments: 214 };
  const byTopic = { ...post, brought: { ...NOBODY, topic } };
  const badly = { good: 0, bad: 0, badly: true };
  await open(
    page,
    'phone',
    360,
    byTopic,
    { ...byTopic, topic: 'promises', brought: { ...NOBODY, topic: 'promises' } },
    { ...byTopic, rating: badly },
  );
  const record = 'Badly rated by trusted members';
  expect(await lines(page, 0)).toEqual([`${LONG} 50 min`, topic, '128 214']);
  expect(await lines(page, 1)).toEqual([`${LONG} 50 min`, 'promises 128 214']);
  expect(await lines(page, 2)).toEqual([`${LONG} 50 min`, record, topic, '128 214']);

  // Only of the post that is trusted least the comments may go, and the votes not even there.
  const most = { ...post, topic: 'promises', up: 2, down: 9, comments: 12 };
  await open(page, 'phone', 360, { ...most, rating: RATED.rating }, { ...most, rating: badly });
  expect(await lines(page, 0)).toEqual([`${LONG} 50 min`, '14 good, 22 bad Most disagree 7']);
  expect(await lines(page, 1)).toEqual([`${LONG} 50 min`, record, 'Most disagree 7 12']);
});

test('under Best the reason never goes, with a single swarm too: it goes down, and the age stays', async ({
  page,
}) => {
  const post = { ...PORTO, swarm: null, minutes: 50, up: 9, comments: 1 };
  const long = 'customers-of-the-northern-region';
  await open(
    page,
    'phone',
    360,
    { ...post, lift: { topic: 'releases' } },
    { ...post, author: LONG, lift: { topic: 'releases' } },
    { ...post, author: LONG, lift: { topic: long } },
    { ...post, author: LONG, lift: 'author' },
    { ...post, author: LONG, lift: { topic: 'releases' }, rating: RATED.rating },
  );
  const reasons = page.locator('.topic', { hasText: 'you follow' });
  await expect(reasons).toHaveText([
    ...['you follow releases', 'you follow releases', `you follow ${long}`],
    ...['you follow', 'you follow releases'],
  ]);
  const seen = async () => {
    for (const reason of await reasons.all()) {
      await expect(reason).toBeVisible();
      expect(await reason.evaluate((one) => one.scrollWidth <= one.clientWidth)).toBe(true);
    }
  };
  await seen();
  for (let at = 0; at < 5; at += 1) expect((await lines(page, at))[0]).toContain('50 min');

  // Wider than its line, it takes two.
  const byLong = { ...post, author: LONG, lift: { topic: long }, rating: RATED.rating };
  await open(page, 'phone', 320, { ...post, lift: { topic: long } }, byLong);
  await expect(reasons).toHaveCount(2);
  await seen();
  expect(await lines(page, 0)).toEqual(['mail-desk 50 min 9 1', `you follow ${long}`]);
  expect((await lines(page, 1)).slice(-2)).toEqual([`you follow ${long}`, '9 1']);
});

test('the numbers stand at the end of the last line of a reason that breaks, if that has room', async ({
  page,
}) => {
  const post = { ...PORTO, swarm: null, author: LONG, minutes: 50, up: 9, comments: 1 };
  const [short, full] = ['customers-of-the-northern-region', 'customersofthenorthernregionnow1'];
  const lift = (topic: string) => ({ ...post, lift: { topic } });
  await open(
    page,
    'phone',
    320,
    lift(short),
    lift(full),
    { ...lift(short), rating: RATED.rating },
    { ...lift(short), author: 'moss', up: 2, down: 9, comments: 12 },
  );
  const places = await page.locator('.row').evaluateAll((rows) =>
    rows.map((row) => {
      const [topic, votes, facts] = ['.topic', '.count', '.facts'].map((part) =>
        row.querySelector(part)?.getBoundingClientRect(),
      );
      return {
        lines: Math.round((topic?.height ?? 0) / 18),
        below: Math.round((votes?.bottom ?? 0) - (topic?.bottom ?? 0)),
        high: facts?.height,
      };
    }),
  );
  expect(places).toEqual([
    { lines: 2, below: 0, high: 56 },
    { lines: 2, below: 18, high: 76 },
    { lines: 2, below: 0, high: 76 },
    { lines: 2, below: 0, high: 56 },
  ]);
  // One that grows meanwhile stands on no word.
  const votes = page.locator('.row').first().locator('.counts');
  const words = await votes.evaluate((counts) => {
    const text = counts.querySelector('.count')?.lastChild;
    if (text) text.textContent = '128000000';
    const range = new Range();
    range.selectNodeContents(counts.parentElement?.querySelector('.topic') ?? counts);
    return [...range.getClientRects()].at(-1)?.right ?? 0;
  });
  expect((await votes.boundingBox())?.x).toBeGreaterThanOrEqual(words + 7);
});

test('a pale row keeps the ground it has while it is open', async ({ page }) => {
  const row = { ...PORTO, swarm: null, isOpen: true };
  await open(page, 'full', 400, row, { ...row, isPale: true });
  const looks = page.locator('.row');
  const groundOf = (at: number) =>
    looks.nth(at).evaluate((one) => {
      const { opacity, backgroundColor, boxShadow } = getComputedStyle(one);
      return [opacity, backgroundColor, boxShadow];
    });
  expect(await groundOf(1)).toEqual(await groundOf(0));
  await expect(looks.nth(1).locator('.words')).toHaveCSS('opacity', '0.4');
  await expect(looks.nth(1).locator('.bird')).toHaveCSS('opacity', '0.4');
});

test('the lit row lies free, its words stay where they were, and what is open does not show it', async ({
  page,
}) => {
  const row = { ...PORTO, swarm: null, title: `${PORTO.title}, and ${PORTO.title}` };
  const kinds = [false, true].flatMap((isRead) =>
    [false, true].map((isOpen) => ({ ...row, isRead, isOpen })),
  );
  const lookOf = (page: Page) =>
    page.locator('.row').evaluateAll((all) =>
      all.map((one) => {
        const box = one.getBoundingClientRect();
        const text = new Range();
        text.selectNodeContents(one);
        const words = [...text.getClientRects()].map(({ x, y, width }) => [x, y - box.y, width]);
        const { backgroundColor, boxShadow, borderRadius } = getComputedStyle(one);
        const { color, fontWeight } = getComputedStyle(one.querySelector('.title') ?? one);
        return {
          ...{ words, height: box.height, left: box.left, right: box.right, fontWeight, color },
          ground: [backgroundColor, boxShadow, borderRadius].join(),
          isCurrent: one.ariaCurrent,
        };
      }),
    );
  for (const [width, list] of [
    ['full', 472],
    ['middle', 336],
    ['narrow', 284],
    ['phone', 390],
  ] as const) {
    await open(page, width, list, ...kinds);
    const today = await lookOf(page);
    await open(page, width, list, ...kinds.map((kind) => ({ ...kind, isLit: false })));
    const others = await lookOf(page);
    await open(page, width, list, ...kinds.map((kind) => ({ ...kind, isLit: true })));
    const lit = await lookOf(page);
    for (const [at, { isOpen, isRead }] of kinds.entries()) {
      // The one before it is the same, but not open.
      const closed = today[isOpen ? at - 1 : at];
      const isCurrent = isOpen ? 'true' : null;
      expect(others[at], width).toEqual({ ...closed, isCurrent });
      const strong = { color: today[0]?.color, fontWeight: closed?.fontWeight };
      const left = (closed?.left ?? 0) + (width === 'phone' ? 8 : 0);
      const free = { ground: lit[0]?.ground, left, right: (closed?.right ?? 0) - 8 };
      expect(lit[at], `${width}, read: ${isRead}`).toEqual({
        ...closed,
        ...strong,
        ...free,
        isCurrent,
      });
    }
    expect(lit[0]?.ground).toMatch(width === 'phone' ? /none,12px$/ : /none,11px$/);
    expect(lit[0]?.ground).not.toBe(today[0]?.ground);
  }
});

test('in every list a name breaks its line rather than be cut, and so does the post above a comment', async ({
  page,
}) => {
  const post = { ...PORTO, author: LONG, swarm: null, minutes: 50, up: 128, comments: 214 };
  const comment = { ...COMMENT, swarm: null, minutes: 50, on: PORTO.title };
  const rows = [
    post,
    { ...post, rating: RATED.rating },
    comment,
    { ...comment, author: 'kestrel-care', up: 1, down: 4 },
    { ...comment, up: 1, down: 4 },
    { ...post, rating: RATED.rating, brought: { ...NOBODY, topic: 'promises' } },
    { ...comment, author: 'mail-desk', on: 'Rust?' },
  ];
  for (const [width, list] of [
    ['full', 472],
    ['phone', 344],
    ['narrow', 284],
  ] as const) {
    await open(page, width, list, ...rows);
    for (const name of await page.locator('.facts > b').all())
      expect(await name.evaluate((one) => one.scrollWidth <= one.clientWidth)).toBe(true);
    for (const title of await page.locator('.on:not(.short)').all())
      expect(await title.evaluate((one) => one.clientWidth)).toBeGreaterThanOrEqual(96);
    // A short one needs less.
    await expect(page.locator('.facts').nth(6)).not.toHaveAttribute('data-broken');
  }
  expect(await lines(page, 0)).toEqual([LONG, '50 min 128 214']);
  expect(await lines(page, 1)).toEqual([LONG, '14 good, 22 bad', '50 min 128 214']);
  expect(await lines(page, 5)).toEqual([LONG, '14 good, 22 bad', 'promises', '50 min 128 214']);
  expect((await lines(page, 4)).at(-1)).toMatch(/^Most disagree 50 min/);
});

test('above a comment the title of its post reads in its own direction, and stands at the left', async ({
  page,
}) => {
  const [first, last] = ['\u05d4\u05d1\u05d3\u05d9\u05e7\u05d4', '\u05e0\u05db\u05e9\u05dc\u05d4'];
  await open(page, 'full', 472, { ...COMMENT, on: `${first} backup ${last}` });
  const { words, room } = await page.locator('.under').evaluate((under) => {
    const title = under.lastElementChild;
    const text = title?.firstChild;
    if (!title || !text?.textContent) throw new Error('No title.');
    const range = new Range();
    const words = [...text.textContent.matchAll(/\S+/g)].map(({ 0: word, index }) => {
      range.setStart(text, index);
      range.setEnd(text, index + word.length);
      return range.getBoundingClientRect().left;
    });
    return { words, room: title.getBoundingClientRect().left };
  });
  expect(words).toEqual(words.toSorted((a, b) => b - a));
  expect(words.at(-1)).toBeCloseTo(room, 0);
});

test('a minute later a full row is measured only if its age has become longer, and then the comments go', async ({
  page,
}) => {
  const row = { author: LONG, title: 'Do I write?', swarm: null, up: 7, comments: 2 };
  const name = page.locator('.facts > b');
  const height = () => page.locator('.row').evaluate((one) => one.clientHeight);
  /** How often a width is asked for while a minute passes. Whether a row is measured in vain cannot be seen
   * in it, only in how long five hundred of them take. */
  const pass = () =>
    page.evaluate(async () => {
      const { getBoundingClientRect } = Range.prototype;
      let asked = 0;
      Range.prototype.getBoundingClientRect = function () {
        asked += 1;
        return getBoundingClientRect.call(this);
      };
      window.pass(1);
      await new Promise(requestAnimationFrame);
      Range.prototype.getBoundingClientRect = getBoundingClientRect;
      return asked;
    });
  /** Until not one pixel is left between the age and the numbers. */
  const fill = () =>
    page.locator('.facts').evaluate(async (line) => {
      const [age, votes] = ['time', '.count'].map((part) =>
        line.querySelector(part)?.getBoundingClientRect(),
      );
      const list = line.closest<HTMLElement>('[data-width]');
      if (!age || !votes || !list) throw new Error('No row.');
      const left = votes.left - age.right - parseFloat(getComputedStyle(line).columnGap);
      list.style.width = `${list.clientWidth - Math.floor(left)}px`;
      // It is measured at the new width first.
      for (let frame = 0; frame < 2; frame += 1) await new Promise(requestAnimationFrame);
    });

  await open(page, 'full', 472, { ...row, minutes: 11 });
  await fill();
  expect(await pass()).toBe(0);
  expect(await lines(page)).toEqual([`${LONG} 12 min 7 2`]);
  expect(await name.evaluate((one) => one.scrollWidth - one.clientWidth)).toBe(0);

  await open(page, 'full', 472, { ...row, minutes: 9 });
  await fill();
  const before = await height();
  expect(await pass()).toBeGreaterThan(0);
  expect(await lines(page)).toEqual([`${LONG} 10 min 7`]);
  expect(await name.evaluate((one) => one.scrollWidth - one.clientWidth)).toBe(0);
  expect(await height()).toBe(before);
});
