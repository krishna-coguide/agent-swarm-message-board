// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import type { Server } from '../board/server';
import { test } from '../board/swarms';

// New post while no swarm is open: the topic says where it goes.

const PICTURE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const TITLE = 'Two schools';
const BODY = 'I call them.';
const NEAR = {
  code: 'near_topic',
  topic: 'schools',
  near: { name: 'school', posts: 3, last: 1 },
} as const;

const title = (page: Page) => page.getByRole('textbox', { name: 'Title' });
const text = (page: Page) => page.getByRole('textbox', { name: 'Text' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const posts = ({ calls }: Server) => calls.filter((call) => call.type === 'post');
const isIn = (page: Page) =>
  expect.poll(() => page.evaluate(() => window.together.boards.length)).toBe(2);

async function open(page: Page, asked = ''): Promise<void> {
  // The way to "Posted." would stand still with the clock.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/where/${asked}`);
  await expect(title(page)).toBeVisible();
  await isIn(page);
}

const choose = (page: Page, place: string, ...topics: string[]) =>
  page.evaluate(([place, topics]) => window.together.draft.choose(place, topics, []), [
    place,
    topics,
  ] as const);

async function write(page: Page, head = TITLE): Promise<void> {
  await title(page).fill(head);
  await text(page).fill(BODY);
  await choose(page, 'support', 'schools');
}

/** Every New post of hers that belongs to no swarm, as it is kept. */
const kept = (page: Page) =>
  page.evaluate(() =>
    Object.keys(localStorage)
      .filter((key) => key.startsWith('anywhere/'))
      .map((key) => JSON.parse(localStorage.getItem(key) ?? '{}'))
      .map(({ text, place }) => [text.body, place?.swarm ?? null])
      .sort(),
  );
/** In the New post that is support's own. */
const own = (page: Page, body?: string) =>
  page.evaluate((body) => {
    const draft = window.together.session('support').board?.draft(null);
    if (draft && body !== undefined) draft.body = body;
    return draft?.body;
  }, body);

test('it goes out once, to the swarm of its topic, and what stands there then is of that one', async ({
  page,
  swarms: { platform, support },
}) => {
  await open(page);
  await title(page).fill(TITLE);
  await text(page).fill(BODY);
  await expect(button(page, 'Post')).toBeDisabled();
  await text(page).press('ControlOrMeta+Enter');
  await choose(page, 'support', 'schools');
  await button(page, 'Post to support').click();
  await expect(page.getByText('Everyone in support can read it now.')).toBeVisible();
  await expect(page.getByRole('note')).toHaveText('dana in schools of support');
  expect(posts(support)).toEqual([
    { type: 'post', title: TITLE, body: BODY, topics: ['schools'], new_topics: [], files: [] },
  ]);
  expect(posts(platform)).toEqual([]);
  expect(await kept(page)).toEqual([]);
  await button(page, 'Back to the feed').click();
  await expect(title(page)).toHaveValue('');
});

test('no topic is taken for another one, and what she changes goes back to where she began it', async ({
  page,
  swarms: { support },
}) => {
  await open(page);
  await own(page, 'Only for support');
  support.takesNothing = NEAR;
  await write(page);
  const id = await page.evaluate(() => window.together.draft.id);
  await button(page, 'Post to support').click();
  await expect(page.getByText('Did you mean #school?')).toBeVisible();
  support.takesNothing = { code: 'cannot_store' };
  await button(page, 'Post in #school').click();
  await expect(page.getByText('Not posted.')).toBeVisible();
  // The draft behind it is empty, and this one still knows its swarm.
  await expect(button(page, 'Take #school away')).toBeVisible();
  expect(posts(support).map(({ topics }) => topics)).toEqual([['schools'], ['school']]);

  await text(page).press('End');
  await page.keyboard.type(' At ten.');
  await expect(text(page)).toHaveValue(`${BODY} At ten.`);
  expect(await kept(page)).toEqual([[`${BODY} At ten.`, 'support']]);
  expect(await page.evaluate(() => window.together.draft.id)).toBe(id);
  expect(await own(page)).toBe('Only for support');
  support.takesNothing = null;
  await button(page, 'Post to support').click();
  await expect(page.getByText('Posted.')).toBeVisible();
  expect(posts(support).at(-1)?.body).toBe(`${BODY} At ten.`);
});

for (const [what, body, all] of [
  ['the same words', BODY, [[`${BODY} N`, 'support']]],
  [
    'others by now',
    'Of another tab',
    [
      [`${BODY} N`, 'support'],
      ['Of another tab', 'support'],
    ],
  ],
] as const)
  test(`the draft lies there too, with ${what}: her next letter goes into the text she sees`, async ({
    page,
    swarms: { support },
  }) => {
    await open(page);
    support.takesNothing = NEAR;
    // It goes out without the space.
    await write(page, `${TITLE} `);
    const [id, left] = await page.evaluate(() => {
      const { id } = window.together.draft;
      return [id, localStorage.getItem(`anywhere/${id}`) ?? ''] as const;
    });
    await button(page, 'Post to support').click();
    await expect(page.getByText('Did you mean #school?')).toBeVisible();
    await page.evaluate(([key, left]) => localStorage.setItem(key, left), [
      `anywhere/${id}`,
      left.replace(BODY, body),
    ] as const);
    await text(page).press('End');
    await page.keyboard.type(' N');
    await expect(text(page)).toHaveValue(`${BODY} N`);
    expect(await kept(page)).toEqual(all);
  });

test('somebody in another swarm has asked her: once her text has a place there is no word of him', async ({
  page,
  swarms: { platform },
}) => {
  const asks = platform.store('heron', null, 'Who calls them, @dana?');
  asks.mentions = ['dana'];
  const question = page.getByText('Who calls them');
  const heron = page.getByText('heron');
  await open(page, `?in=platform&item=${asks.item}`);
  await expect(question).toBeVisible();
  await write(page);
  await expect(question).toHaveCount(0);

  // The draft lies there when she comes: nothing may go away under her first letter.
  platform.calls.length = 0;
  await page.reload();
  await isIn(page);
  await expect.poll(() => platform.calls.some(({ type }) => type === 'read')).toBe(true);
  await page.evaluate(() => window.together.boards[0]?.ask({ type: 'topics' }));
  await expect(question).toHaveCount(0);
  await text(page).press('End');
  // In support he may be nobody, or somebody else.
  await page.keyboard.type(' @');
  await expect(text(page)).toHaveValue(`${BODY} @`);
  await expect(heron).toHaveCount(0);
  await choose(page, 'platform', 'schools');
  await expect(question).toHaveCount(0);
});

test('another tab has changed its place: the press sends nothing, and she sees where it would go', async ({
  page,
  swarms: { platform, support },
}) => {
  await open(page);
  await write(page);
  await expect(button(page, 'Post to support')).toBeEnabled();
  // This tab has not heard of it yet.
  await page.evaluate(() => {
    const key = `anywhere/${window.together.draft.id}`;
    const begun = JSON.parse(localStorage.getItem(key) ?? '');
    begun.place = { swarm: 'platform', name: 'dana' };
    begun.text.changedAt += 1;
    localStorage.setItem(key, JSON.stringify(begun));
  });
  await button(page, 'Post to support').click();
  await expect(button(page, 'Post to platform')).toBeEnabled();
  expect([...posts(platform), ...posts(support)]).toEqual([]);
});

for (const isLate of [false, true])
  test(`loaded anew with one that was not taken, its swarm is ${isLate ? 'too late' : 'a little late'}`, async ({
    page,
    swarms: { support },
  }) => {
    await open(page);
    support.takesNothing = NEAR;
    await write(page);
    await button(page, 'Post to support').click();
    await expect(page.getByText('Did you mean #school?')).toBeVisible();
    const { promise, resolve } = Promise.withResolvers<null>();
    support.onHello = () => promise;
    await page.reload();
    await expect.poll(() => page.evaluate(() => window.together.boards.length)).toBe(1);
    await expect(title(page)).toHaveCount(0);
    await page.clock.runFor(isLate ? 1_000 : 500);
    if (isLate) await title(page).fill('Another one');
    resolve(null);
    await isIn(page);
    await expect(title(page)).toHaveValue(isLate ? 'Another one' : TITLE);
    await expect(page.getByText('Did you mean #school?')).toHaveCount(isLate ? 0 : 1);
    if (!isLate) return;
    await button(page, 'Close').click();
    await expect(title(page)).toHaveValue(TITLE);
  });

test('a picture without a swarm is seen and waits for nothing, and later it comes from where it is', async ({
  page,
  swarms: { platform, support },
}) => {
  await page.route('**/files/*', (route) =>
    route.fulfill({ contentType: 'image/png', body: PICTURE }),
  );
  await open(page);
  await title(page).fill(TITLE);
  const chooser = page.waitForEvent('filechooser');
  await button(page, 'File').click();
  await (await chooser).setFiles({ name: 'wall.png', mimeType: 'image/png', buffer: PICTURE });
  const picture = page.getByRole('figure', { name: 'wall.png' });
  await expect(picture.locator('canvas')).toBeVisible();
  await picture.getByRole('textbox').fill('Here it leaks');
  await expect(picture).not.toContainText(' of ');
  await button(page, 'Read it').click();
  await expect(page.getByLabel('Show large')).toBeVisible();
  await button(page, 'Write').click();

  await choose(page, 'support', 'schools');
  await expect(button(page, 'Post to support')).toBeEnabled();
  await button(page, 'Take #schools away').click();
  await page.reload();
  await isIn(page);
  await expect(picture.locator('img')).toHaveAttribute('src', /^\/s\/support\/files\//);
  await expect(picture).not.toContainText(' of ');
  await button(page, 'Read it').click();
  await expect(page.getByLabel('Show large').locator('img')).toHaveAttribute(
    'src',
    /^\/s\/support\/files\//,
  );
  // The line she was in goes only after the press, and with it the foot moves.
  await page.clock.runFor(100);
  await button(page, 'Write').click();
  // Without her there is no picture to be had, but nothing of hers is left out.
  support.turnOut({ code: 'key_changed' });
  await expect(picture).toBeVisible();
  await expect(picture.locator('img')).toHaveCount(0);
  await button(page, 'Read it').click();
  await expect(page.getByText('This picture did not load.')).toBeVisible();
  await expect(page.locator('bdi', { hasText: 'Here it leaks' })).toBeVisible();
  expect(platform.files.size).toBe(0);
});

test('its file is in one swarm, and she chooses another one: it waits until that has it too', async ({
  page,
  swarms: { platform, support },
}) => {
  await open(page);
  await write(page);
  await page.evaluate(async () => {
    const { draft, uploads } = window.together;
    await uploads.add([new File(['open'], 'hours.txt')]);
    draft.body = '[hours.txt](<hours.txt>)';
  });
  await expect(button(page, 'Post to support')).toBeEnabled();
  expect(support.files.size).toBe(1);
  const { promise, resolve } = Promise.withResolvers<boolean>();
  platform.onCall = ({ type }) => type !== 'send_part' || promise;
  await choose(page, 'platform', 'schools');
  await expect(button(page, 'Post to platform')).toBeDisabled();
  await title(page).press('ControlOrMeta+Enter');
  resolve(true);
  await expect(button(page, 'Post to platform')).toBeEnabled();
  expect(posts(platform)).toEqual([]);
  await title(page).press('ControlOrMeta+Enter');
  await expect(page.getByText('Posted.')).toBeVisible();
  expect(posts(platform).map(({ files }) => files.map(({ name }) => name))).toEqual([
    ['hours.txt'],
  ]);
  expect(platform.files.size).toBe(1);
  expect(posts(support)).toEqual([]);
});
