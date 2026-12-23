// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Locator, type Page } from '@playwright/test';
import { Server } from '../board/server';
import { test, waitOnce } from '../board/swarms';
import { later } from '../press';

// The line that asks where a post goes, and the list below it.

const line = (page: Page) => page.getByRole('combobox', { name: 'Topic' });
const list = (page: Page) => page.getByRole('group', { name: 'Where?' });
const text = (page: Page) => page.getByRole('textbox', { name: 'Text' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const lit = (page: Page) => list(page).locator('.lit');
const place = (page: Page) =>
  page.evaluate(() => {
    const { place, topics, new_topics } = window.together.draft;
    return [place, ...topics, ...new_topics];
  });

function fill({ platform, support }: { platform: Server; support: Server }): void {
  for (const topic of ['releases', 'customers', 'payments'])
    platform.store('heron', null, topic, [topic]);
  for (const topic of ['promises', 'replies', 'payments'])
    support.store('moss', null, topic, [topic]);
}

async function open(page: Page): Promise<void> {
  await page.goto('/where/');
  await expect(text(page)).toBeVisible();
  await button(page, 'Topic').click();
}

test('she types where it goes, and Enter takes it only if it is there once', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  await open(page);
  await expect(list(page).getByRole('button')).toHaveCount(6);
  await expect(lit(page)).toHaveCount(0);

  await page.keyboard.type('payments');
  await expect(button(page, 'payments in platform')).toBeVisible();
  await expect(button(page, 'payments in support')).toBeVisible();
  await expect(lit(page)).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(line(page)).toHaveValue('payments');
  expect(await place(page)).toEqual([null]);

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(lit(page)).toHaveAccessibleName('payments in support');
  await page.keyboard.press('Enter');
  expect(await place(page)).toEqual(['support', 'payments']);
  await expect(text(page)).toBeFocused();
});

test('the Enter that ends a composition in Safari takes no place', async ({ page, swarms }) => {
  fill(swarms);
  await open(page);
  await page.keyboard.type('repl');
  await expect(lit(page)).toHaveAccessibleName('replies in support');
  await line(page).dispatchEvent('keydown', { key: 'Enter', keyCode: 229 });
  await expect(line(page)).toHaveValue('repl');
  expect(await place(page)).toEqual([null]);
  await page.keyboard.press('Enter');
  expect(await place(page)).toEqual(['support', 'replies']);
});

test('while a swarm is still on its way nothing is lit', async ({ page, swarms }) => {
  fill(swarms);
  const { promise, resolve } = Promise.withResolvers<boolean>();
  swarms.support.onHello = () => promise;
  await open(page);
  await page.keyboard.type('payments');
  await expect(line(page)).toHaveValue('payments');
  await waitOnce(page);
  await expect(button(page, 'payments in platform')).toBeVisible();
  await expect(lit(page)).toHaveCount(0);
  await page.keyboard.press('Enter');
  expect(await place(page)).toEqual([null]);
  resolve(true);
  await expect(button(page, 'payments in support')).toBeVisible();
  await expect(lit(page)).toHaveCount(0);
});

test('all swarms stand there at once, and a press beside a topic closes nothing', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  const { promise, resolve } = Promise.withResolvers<boolean>();
  swarms.platform.onCall = ({ type }) => type !== 'topics' || promise;
  await open(page);
  await expect
    .poll(() => page.evaluate(() => window.together.boards.map(({ topics }) => topics !== null)))
    .toEqual([false, true]);
  await expect(list(page)).toHaveCount(0);
  resolve(true);
  await expect(list(page).getByRole('button')).toHaveCount(6);
  await list(page).getByText('support', { exact: true }).click();
  await expect(line(page)).toBeFocused();
  await expect(list(page)).toBeVisible();
});

test('a new topic: first she takes the offers away, then she says in which swarm', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  await open(page);
  await page.keyboard.type('pay');
  await expect(button(page, 'payments in support')).toBeVisible();
  await page.keyboard.press('Backspace');
  await expect(line(page)).toHaveValue('pay');
  await expect(page.getByText('Nobody has spoken here yet')).toBeVisible();
  await button(page, 'pay in support').click();
  expect(await place(page)).toEqual(['support', 'pay']);
});

test('a new topic, and one after the other is out of reach: each says why, and nothing claims to know', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  const { platform, support } = swarms;
  support.refusal = { code: 'key_changed' };
  await open(page);
  // One of support, but who knows that now?
  await page.keyboard.type('promises');
  const rows = list(page).locator('p, button');
  await expect(rows).toHaveText([/^platform\s*$/, 'promises', /^support\s*,\s*new key$/]);
  const sentence = page.getByText('Nobody has spoken here yet');
  await expect(sentence).toHaveCount(0);
  await expect(page.locator('footer')).toContainText('Where? Choose a swarm');

  platform.refusal = { code: 'swarm_closed' };
  await platform.cut();
  await waitOnce(page);
  await expect(rows).toHaveText([/^platform\s*,\s*closed$/, /^support\s*,\s*new key$/]);
  await expect(page.locator('footer')).toContainText('None of your swarms can be reached.');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Control+Enter');
  await expect(line(page)).toHaveValue('promises');
  expect(await place(page)).toEqual([null]);
  await expect(button(page, 'Post')).toBeDisabled();
});

for (const width of [1440, 390])
  test(`a letter that no topic can have falls out with a word, ${width} wide, but not over what stops her`, async ({
    page,
    swarms,
  }) => {
    fill(swarms);
    await page.setViewportSize({ width, height: 800 });
    await open(page);
    const says = page.locator('footer p').first();
    const words = 'a to z, 0 to 9 and -, nothing else.';
    await page.keyboard.type('\u00fc');
    await expect(says).toHaveText(words);
    await page.keyboard.type('gr');
    await expect(says).toHaveText('Where? Choose a swarm');
    await page.keyboard.type('\u00fc');
    await expect(says).toHaveText(words);
    await expect(line(page)).toHaveValue('gr');
    await text(page).focus();
    await expect(says).toHaveText('Where? Choose a swarm');
    await line(page).focus();
    for (const server of Object.values(swarms)) server.turnOut({ code: 'key_changed' });
    await expect(says).toHaveText('None of your swarms can be reached.');
    await page.keyboard.type('\u00fc');
    await expect(line(page)).toHaveValue('gr');
    await expect(says).toHaveText('None of your swarms can be reached.');
  });

test('none can take it from the start: the foot says so, and typing changes nothing in it', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  swarms.platform.refusal = { code: 'swarm_closed' };
  swarms.support.refusal = { code: 'key_changed' };
  await open(page);
  const foot = page.locator('footer');
  const says = foot.locator('p');
  const both = ['None of your swarms can be reached.', 'Go on writing, it is kept here.'];
  await expect(says).toHaveText(both);
  const before = await foot.boundingBox();
  await page.keyboard.type('promises');
  await expect(list(page).getByText('closed')).toBeVisible();
  await expect(says).toHaveText(both);
  expect(await foot.boundingBox()).toEqual(before);
  swarms.support.refusal = null;
  await page.evaluate(() => void window.together.letIn('support'));
  await expect(says).toHaveText(['Where? Choose a swarm', /^\s*Only you see this so far\./]);
});

test('both lines drop and are back, one after the other: foot and list say so at once', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  await open(page);
  await page.keyboard.type('zebra');
  const sentence = page.getByText('Nobody has spoken here yet');
  await expect(sentence).toBeVisible();
  // Nobody is let in yet: the page also tries again when the browser says that it is online or in
  // sight, and for that no clock has to go on.
  for (const server of Object.values(swarms)) {
    server.onHello = () => false;
    await server.cut();
  }
  const foot = page.locator('footer');
  await expect(foot).toContainText('No connection. Go on writing, it is kept here.');
  await expect(sentence).toHaveCount(0);
  await expect(list(page).getByRole('button')).toHaveCount(0);
  swarms.platform.onHello = () => true;
  await expect(async () => {
    await waitOnce(page);
    await expect(button(page, 'zebra in platform')).toBeVisible({ timeout: 100 });
  }).toPass();
  await expect(foot).toContainText('Where? Choose a swarm');
  await expect(list(page).getByText('no connection')).toHaveCount(1);
  await expect(sentence).toHaveCount(0);
  swarms.support.onHello = () => true;
  await expect(async () => {
    await waitOnce(page);
    await expect(button(page, 'zebra in support')).toBeVisible({ timeout: 100 });
  }).toPass();
  await expect(sentence).toBeVisible();
});

/** Platform stands first, and does not say which topics it has until the answer is let go. */
async function openWithout(page: Page, { platform }: { platform: Server }): Promise<() => void> {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  platform.onCall = ({ type }) => type !== 'topics' || promise;
  await open(page);
  await expect
    .poll(() => page.evaluate(() => window.together.boards.map(({ topics }) => topics !== null)))
    .toEqual([false, true]);
  await waitOnce(page);
  return () => resolve(true);
}
for (const width of [1280, 390]) {
  test(`${width} wide, a slow swarm pushes nothing away that she is about to press`, async ({
    page,
    swarms,
  }) => {
    fill(swarms);
    await page.setViewportSize({ width, height: 640 });
    const letGo = await openWithout(page, swarms);
    await expect(button(page, 'payments in support')).toBeVisible();
    const last = list(page).locator('p, button').last();
    await expect(last).toHaveText(/^\s*platform\s*,\s*loading\s*$/);
    const before = await placesOf(page, 'support');
    letGo();
    // It stands behind the others, and only her next letter puts it at its place.
    await expect(list(page).getByRole('button', { name: 'in platform' })).toHaveCount(3);
    await expect(list(page).getByText('loading')).toHaveCount(0);
    expect(await placesOf(page, 'support')).toEqual(before);
    await expect(last).toHaveAccessibleName(/ in platform$/);
    await page.keyboard.type('pay');
    await expect(list(page).getByRole('button').first()).toHaveAccessibleName(
      'payments in platform',
    );
  });

  test(`${width} wide, only the slow swarm has her word: it comes in behind those that offer it as new`, async ({
    page,
    swarms,
  }) => {
    fill(swarms);
    const TOPIC = 'promises-in-the-evening';
    const others = [`${TOPIC} in platform`, `${TOPIC} in support`];
    const [atlas] = await join(page, ['atlas'], TOPIC);
    await page.setViewportSize({ width, height: 640 });
    const { promise, resolve } = Promise.withResolvers<boolean>();
    if (atlas) atlas.onCall = ({ type }) => type !== 'topics' || promise;
    await open(page);
    await expect(async () => {
      await waitOnce(page);
      await expect(button(page, 'payments in support')).toBeVisible({ timeout: 100 });
    }).toPass();
    await page.keyboard.type(TOPIC);
    const offers = () =>
      list(page)
        .getByRole('button')
        .evaluateAll((all) => all.map((one) => one.ariaLabel));
    await expect.poll(offers).toEqual(others);
    await expect(list(page).getByText('loading')).toHaveCount(1);
    await expect(page.getByText('Nobody has spoken here yet')).toHaveCount(0);
    // On the phone she has moved the row, and it stays there.
    await list(page).evaluate((row) => row.scrollTo(12, 0));
    expect(await scrolled(page)).toBe(width === 390 ? 12 : 0);
    const before = await placesOf(page, 'platform');
    resolve(true);
    await expect.poll(offers).toEqual([...others, `${TOPIC} in atlas`]);
    expect(await placesOf(page, 'platform')).toEqual(before);
    await page.keyboard.press('Enter');
    expect(await place(page)).toEqual([null]);
    await button(page, `${TOPIC} in atlas`).click();
    expect(await place(page)).toEqual(['atlas', TOPIC]);
  });

  test(`${width} wide, Enter takes her word once a slow swarm has said that it is there only once`, async ({
    page,
    swarms,
  }) => {
    fill(swarms);
    await page.setViewportSize({ width, height: 640 });
    const letGo = await openWithout(page, swarms);
    await page.keyboard.type('promises');
    await expect(button(page, 'promises in support')).toBeVisible();
    await page.keyboard.press('Enter');
    expect(await place(page)).toEqual([null]);
    letGo();
    await expect(page.getByText('promises in support, Enter takes it')).toBeAttached();
    await page.keyboard.press('Enter');
    expect(await place(page)).toEqual(['support', 'promises']);
  });
}

test('in the row of a phone a slow swarm that then refuses her pushes nothing away either', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  await page.setViewportSize({ width: 390, height: 640 });
  await openWithout(page, swarms);
  await expect(button(page, 'payments in support')).toBeVisible();
  const before = await placesOf(page, 'support');
  swarms.platform.turnOut(refused);
  await expect.poll(() => page.evaluate(() => window.together.silent.length)).toBe(1);
  expect(await placesOf(page, 'support')).toEqual(before);
  await expect(list(page).locator('p, button').last()).toHaveText(/^\s*platform\s*,\s*new key\s*$/);
  await page.keyboard.type('zebra');
  await expect(list(page).locator('p, button').first()).toHaveText(
    /^\s*platform\s*,\s*new key\s*$/,
  );
});

for (const width of [1280, 390])
  for (const word of ['', 'pay'])
    test(`${width} wide, a slow swarm drops and is back${word && ', and she has typed'}: it comes in behind the others`, async ({
      page,
      swarms,
    }) => {
      fill(swarms);
      const { platform } = swarms;
      await page.setViewportSize({ width, height: 640 });
      await openWithout(page, swarms);
      if (word) await page.keyboard.type(word);
      await expect(list(page).getByText('loading')).toHaveCount(1);
      const before = await placesOf(page, 'support');
      platform.onHello = () => false;
      await platform.cut();
      await page.clock.runFor(2_000);
      await expect(list(page).getByText('no connection')).toHaveCount(1);
      [platform.onHello, platform.onCall] = [() => true, () => true];
      const inPlatform = list(page).getByRole('button', { name: 'in platform' });
      await expect(async () => {
        await page.clock.runFor(5_000);
        await expect(inPlatform).toHaveCount(word ? 1 : 3, { timeout: 100 });
      }).toPass();
      await expect(list(page).getByText('no connection')).toHaveCount(0);
      expect(await placesOf(page, 'support')).toEqual(before);
    });

const refused = { code: 'key_changed' } as const;
async function letIn(page: Page, server: Server, swarm: string): Promise<void> {
  server.refusal = null;
  const isIn = (name: string) => {
    const board = window.together.boards.find(({ swarm }) => swarm === name);
    return Boolean(board?.topics && board.following);
  };
  await page.evaluate((name) => void window.together.letIn(name), swarm);
  await expect.poll(() => page.evaluate(isIn, swarm)).toBe(true);
}
const placesOf = (page: Page, swarm: string) =>
  list(page)
    .getByRole('button', { name: `in ${swarm}` })
    .evaluateAll((all) =>
      all.map((one) => {
        const { x, y, width } = one.getBoundingClientRect();
        return [one.textContent.trim(), x, y, width];
      }),
    );

test('one that is back stands there at once if it moves nothing, else with her next letter', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  const { platform, support } = swarms;
  platform.refusal = refused;
  support.refusal = refused;
  await open(page);
  await page.keyboard.type('zebra');
  await expect(list(page).getByText('new key')).toHaveCount(2);

  await letIn(page, support, 'support');
  await expect(button(page, 'zebra in support')).toBeVisible();
  await expect(list(page).getByText('new key')).toHaveCount(1);
  await expect(lit(page)).toHaveCount(0);
  const before = await placesOf(page, 'support');

  await letIn(page, platform, 'platform');
  await expect(list(page).getByText('new key')).toHaveCount(1);
  expect(await placesOf(page, 'support')).toEqual(before);
  await page.keyboard.type('s');
  await expect(button(page, 'zebras in platform')).toBeVisible();
  await expect(list(page).getByText('new key')).toHaveCount(0);
});

test('one is back and has her word whole: Enter still takes the topic it lit before', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  platform.store('heron', null, 'Late', ['refunds-late']);
  support.store('moss', null, 'Refunds', ['refunds']);
  support.refusal = refused;
  await open(page);
  await page.keyboard.type('refunds');
  await expect(lit(page)).toHaveAccessibleName('refunds-late in platform');
  await letIn(page, support, 'support');
  await page.keyboard.press('Enter');
  expect(await place(page)).toEqual(['platform', 'refunds-late']);
});

for (const [what, width, height, typed, others, atOnce] of [
  ['a list with too little room', 1280, 400, '', 3, 3],
  ['a row where nothing has to go', 320, 640, '', 2, 1],
  ['a row where one of the others would go', 460, 640, '', 3, 0],
  ['a row, and she has typed a new word', 360, 640, 'zebra', 1, 1],
] as const)
  test(`the last one is back in ${what}: none of the others goes or moves`, async ({
    page,
    swarms,
  }) => {
    fill(swarms);
    swarms.support.refusal = refused;
    await page.setViewportSize({ width, height });
    await open(page);
    await page.keyboard.type(typed);
    await expect(list(page).getByText('new key')).toBeVisible();
    await expect(list(page).getByRole('button')).toHaveCount(others);
    const before = await placesOf(page, 'platform');
    await letIn(page, swarms.support, 'support');
    await expect(list(page).getByText('new key')).toHaveCount(atOnce ? 0 : 1);
    await expect(list(page).getByRole('button', { name: 'in support' })).toHaveCount(atOnce);
    expect(await placesOf(page, 'platform')).toEqual(before);
    await page.keyboard.type('s');
    await expect(list(page).getByText('new key')).toHaveCount(0);
  });

test('the list ends above the edge of the window', async ({ page, swarms }) => {
  fill(swarms);
  const HEIGHT = 400;
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  await open(page);
  await expect(button(page, 'payments in support')).toBeVisible();
  const box = await list(page).boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(HEIGHT - 16);
  // Each swarm has fewer by the same, and nothing is cut off.
  const inside = list(page).locator('> div');
  expect(await inside.evaluate((all) => all.scrollHeight - all.clientHeight)).toBe(0);
  for (const swarm of ['platform', 'support'])
    await expect(list(page).getByRole('button', { name: `in ${swarm}` })).toHaveCount(2);
});

test('on a phone a swarm out of reach keeps its place, and a press on it closes nothing', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  swarms.support.refusal = { code: 'key_changed' };
  await page.setViewportSize({ width: 390, height: 640 });
  await open(page);
  await expect(button(page, 'payments in platform')).toBeVisible();
  await list(page).getByText('new key').click();
  await expect(line(page)).toBeFocused();
  await expect(list(page)).toBeVisible();
});

test('on a phone they stand above the keyboard, whole, and her word is completed', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  await page.setViewportSize({ width: 360, height: 640 });
  await open(page);
  const offers = list(page).getByRole('button');
  await expect(button(page, 'payments in support')).toBeVisible();
  await expect(button(page, 'payments in platform')).toBeVisible();
  // More would have to be cut. Turned over, there is room for all.
  expect(await offers.count()).toBeLessThan(6);
  await page.setViewportSize({ width: 700, height: 640 });
  await expect(offers).toHaveCount(6);
  await page.setViewportSize({ width: 360, height: 640 });
  await expect.poll(() => offers.count()).toBeLessThan(6);
  const edges = await offers.evaluateAll((all) =>
    all.map((one) => one.getBoundingClientRect().right),
  );
  expect(Math.max(...edges)).toBeLessThanOrEqual(360 - 8);

  // Once she types, none of what fits is left out, and the row goes on to the side.
  await page.keyboard.type('p');
  await expect(offers).toHaveCount(5);
  await page.keyboard.type('rom');
  await expect(page.getByText('ises', { exact: true })).toBeVisible();
  await button(page, 'promises in support').click();
  expect(await place(page)).toEqual(['support', 'promises']);
});

/** She is in so many more, and each of them has the topic. */
async function join(page: Page, names: readonly string[], topic: string): Promise<Server[]> {
  const servers = names.map((name) => new Server(name));
  for (const server of servers) {
    server.store('heron', null, topic, [topic]);
    await server.open(page);
  }
  await page.addInitScript((names) => {
    for (const name of names) localStorage.setItem(`name/${name}`, 'dana');
  }, names);
  return servers;
}
/** All of it, and not under the soft edge of 48. Safari counts in parts of a pixel. */
const isInSight = (offer: Locator) =>
  offer.evaluate((offer) => {
    const row = offer.parentElement;
    if (!row) return false;
    const [inner, outer] = [offer.getBoundingClientRect(), row.getBoundingClientRect()];
    const isFirst = row.scrollLeft < 1;
    const isLast = row.scrollLeft + row.clientWidth > row.scrollWidth - 1;
    const [before, after] = [isFirst ? -1 : 47, isLast ? -1 : 47];
    return inner.left >= outer.left + before && inner.right <= outer.right - after;
  });
const scrolled = (page: Page) => list(page).evaluate((row) => row.scrollLeft);

for (const width of [360, 390])
  test(`${width} wide, each swarm she can mean stands in the row, however many they are`, async ({
    page,
    swarms,
  }) => {
    for (const server of Object.values(swarms)) server.store('heron', null, 'Hello', ['general']);
    await join(page, ['atlas', 'office', 'web'], 'general');
    await page.setViewportSize({ width, height: 640 });
    await open(page);
    const inEach = (topic: string) =>
      ['atlas', 'office', 'platform', 'support', 'web'].map((swarm) => `${topic} in ${swarm}`);
    const names = () =>
      list(page)
        .getByRole('button')
        .evaluateAll((all) => all.map((one) => one.ariaLabel));
    await expect.poll(names).toEqual(inEach('general'));
    for (const word of ['general', 'brandnew']) {
      await line(page).fill(word);
      await expect.poll(names).toEqual(inEach(word));
    }

    // What an arrow leads to is in sight, and with the next letter the row begins anew.
    await expect.poll(() => scrolled(page)).toBe(0);
    for (const swarm of ['atlas', 'office', 'platform', 'support', 'web']) {
      await page.keyboard.press('ArrowDown');
      const offer = button(page, `brandnew in ${swarm}`);
      await expect(offer).toHaveClass(/taken/);
      await expect.poll(() => isInSight(offer)).toBe(true);
    }
    expect(await scrolled(page)).toBeGreaterThan(0);
    await page.keyboard.type('s');
    await expect(button(page, 'brandnews in atlas')).toBeVisible();
    expect(await scrolled(page)).toBe(0);
    await button(page, 'brandnews in web').click();
    expect(await place(page)).toEqual(['web', 'brandnews']);
  });

test('on a phone what Enter takes is still in sight once the window is narrower', async ({
  page,
  swarms,
}) => {
  for (const server of Object.values(swarms)) server.store('heron', null, 'Hello', ['general']);
  await join(page, ['atlas', 'office', 'web'], 'general');
  await page.setViewportSize({ width: 640, height: 360 });
  await open(page);
  await page.keyboard.type('general');
  await expect(button(page, 'general in web')).toBeVisible();
  await page.keyboard.press('ArrowUp');
  const offer = button(page, 'general in web');
  await expect(offer).toHaveClass(/taken/);
  await page.setViewportSize({ width: 320, height: 640 });
  await expect.poll(() => isInSight(offer)).toBe(true);
});

test('on a phone the row stays where she has moved it, whatever the swarms say meanwhile', async ({
  page,
  swarms,
}) => {
  for (const server of Object.values(swarms)) server.store('heron', null, 'Hello', ['general']);
  const [, , , zoo] = await join(page, ['atlas', 'office', 'web', 'zoo'], 'general');
  await page.setViewportSize({ width: 360, height: 640 });
  await open(page);
  await page.keyboard.type('general');
  await expect(button(page, 'general in zoo')).toBeAttached();
  await list(page).evaluate((row) => row.scrollTo(20, 0));
  expect(await scrolled(page)).toBe(20);
  zoo?.turnOut({ code: 'key_changed' });
  await expect(button(page, 'general in zoo')).toHaveCount(0);
  expect(await scrolled(page)).toBe(20);
});

test('on a phone a swarm out of reach stands in the row, also as the last of many', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  const [, web] = await join(page, ['office', 'web', 'zoo'], 'customers-of-the-north');
  if (web) web.refusal = { code: 'key_changed' };
  await page.setViewportSize({ width: 360, height: 640 });
  await open(page);
  await expect(list(page).getByText('new key')).toHaveCount(1);
  await expect(list(page).getByRole('button', { name: 'in zoo' })).toHaveCount(1);
});

test.describe('by finger', () => {
  test.use({ viewport: { width: 390, height: 792 }, hasTouch: true });
  const posts = ({ platform, support }: { platform: Server; support: Server }) =>
    [platform, support].flatMap(({ calls }) => calls.filter(({ type }) => type === 'post'));

  /** She has written something, and the topics stand where Post stood. */
  async function choosing(page: Page): Promise<{ topic: Point; beside: Point }> {
    await page.goto('/where/');
    await page.getByRole('textbox', { name: 'Title' }).fill('Two schools');
    await text(page).fill('I call them.');
    await button(page, 'Topic').tap();
    const row = await list(page).boundingBox();
    const last = await list(page).getByRole('button').last().boundingBox();
    if (!row || !last) throw new Error('No topics.');
    await later(page);
    const [y, end] = [last.y + last.height / 2, last.x + last.width];
    return { topic: [end - 6, y], beside: [(end + row.x + row.width) / 2, y] };
  }
  type Point = [x: number, y: number];

  test('a double tap on a topic takes it, and does not post', async ({ page, swarms }) => {
    fill(swarms);
    const { topic } = await choosing(page);
    await page.touchscreen.tap(...topic);
    await expect(button(page, 'Post to support')).toBeEnabled();
    await page.touchscreen.tap(...topic);
    await later(page);
    // Posted by the second one, the third would do nothing.
    await expect(button(page, 'Post to support')).toBeEnabled();
    expect(posts(swarms)).toEqual([]);
    await page.touchscreen.tap(...topic);
    await expect.poll(() => posts(swarms).length).toBe(1);
  });

  test('a double tap beside the topics leaves her there, and does not post', async ({
    page,
    swarms,
  }) => {
    fill(swarms);
    const { beside } = await choosing(page);
    await page.touchscreen.tap(...beside);
    await expect(line(page)).toBeFocused();
    await page.touchscreen.tap(...beside);
    await later(page);
    await expect(line(page)).toBeFocused();
    await expect(list(page)).toBeVisible();
    expect(posts(swarms)).toEqual([]);
  });
});
