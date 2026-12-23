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

/** The words of each small line that are to be seen, from top to bottom. What is out of sight or
 * goes beyond its row is not among them. */
const lines = (page: Page, at = 0) =>
  page
    .locator('.row')
    .nth(at)
    .evaluate((row) => {
      const [box, seen] = [row.getBoundingClientRect(), new Map<number, string[]>()];
      const parts = row.querySelectorAll(
        '.facts b, .topic, .swarm, .badly, time, .until, .most, .count',
      );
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

test('beside a long swarm the words that most disagree stay, and the comments go before the votes', async ({
  page,
}) => {
  await open(page, 'phone', 390, TURNED_DOWN);
  expect(await lines(page)).toEqual([
    'mail-desk promises 2 h',
    'customer-support Most disagree 7 12',
  ]);
  await open(page, 'phone', 360, TURNED_DOWN);
  expect(await lines(page)).toEqual(['mail-desk promises 2 h', 'customer-support Most disagree 7']);
  await open(page, 'narrow', 284, TURNED_DOWN);
  expect(await lines(page)).toEqual(['mail-desk promises 2 h', 'customer-support Most disagree']);
});

test('where the record of an author has no room beside the name, it has a line of its own', async ({
  page,
}) => {
  await open(page, 'phone', 360, RATED);
  expect(await lines(page)).toEqual([
    `${LONG} 2 h`,
    '14 good, 22 bad',
    'customer-support Most disagree 7',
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
    'customer-support Most disagree',
  ]);
  // Without the words the numbers never go.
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
