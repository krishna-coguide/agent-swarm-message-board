// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import type { Server } from '../board/server';
import { scrollTo, T, test, titlesFromNow, waitOnce } from '../board/swarms';

// The Inbox of all her swarms.

const list = (page: Page) => page.locator('section.list');
const rows = (page: Page) => list(page).locator('a[data-item]');
const headings = (page: Page) => list(page).getByRole('heading', { level: 2 });
const openPost = (page: Page) => page.getByRole('region', { name: 'Open post' });
const title = (page: Page) => openPost(page).getByRole('heading', { level: 1 });
/** Only with it is the post read. The title, the reply field and the first words are there before
 * it. */
const text = (page: Page) => openPost(page).locator('.markdown > :not(.first)');
const lists = (page: Page) => page.getByRole('navigation', { name: 'Lists' });
const inSide = (page: Page) => lists(page).getByRole('link', { name: /^Inbox/ });
const call = (server: Server, author: string, words: string, at: number) =>
  server.store(author, null, `@${server.name} ${words}`, ['talk'], T + at);

/** What is new to a new browser begins at her own last word. */
async function begin(page: Page, { platform, support }: Record<'platform' | 'support', Server>) {
  call(platform, 'heron', 'long ago', 1);
  call(support, 'moss', 'before that', 0);
  for (const server of [platform, support])
    server.store(server.name, null, 'Hers', ['talk'], T + 1);
  await page.goto('/');
  await expect(rows(page)).toHaveCount(4);
}

test('calls of all swarms by time, each opened in its own, and one number for them everywhere', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  support.name = 'dana-2';
  await page.addInitScript(() => localStorage.setItem('name/support', 'dana-2'));
  await begin(page, swarms);
  call(platform, 'heron', 'the plan', 2);
  call(support, 'moss', 'the call', 3);
  await expect(inSide(page)).toHaveAccessibleName('Inbox, 2 new');
  await expect(page).toHaveTitle('(2) Qualm');
  await inSide(page).click();
  await expect(page).toHaveURL('/inbox');
  await expect(headings(page)).toHaveText(['New', 'Earlier']);
  await expect(rows(page)).toContainText(['the call', 'the plan', 'long ago', 'before that']);
  await expect(rows(page)).toContainText(['support', 'platform', 'platform', 'support']);
  // For the newest she came, and it is read by that.
  await expect(title(page)).toHaveText('@dana-2 the call');
  await expect(text(page)).toHaveText('@dana-2 the call');
  await expect(page.getByRole('textbox', { name: 'Reply to moss in support' })).toBeVisible();
  await expect(inSide(page)).toHaveAccessibleName('Inbox, 1 new');
  await expect(page).toHaveTitle('(1) Qualm');
  await page.setViewportSize({ width: 390, height: 800 });
  const sign = page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Inbox' });
  await expect(sign).toHaveAccessibleName('Inbox, something new');
  await page.setViewportSize({ width: 1280, height: 800 });
  // Both have the number 3.
  await rows(page).nth(1).click();
  await expect(page).toHaveURL('/inbox?in=platform&item=3');
  await expect(title(page)).toHaveText('@dana the plan');
  await expect(text(page)).toHaveText('@dana the plan');
  await expect(inSide(page)).toHaveAccessibleName('Inbox');
  await expect(page).toHaveTitle('Qualm');
  // What has been read stays where it is, until she comes back.
  await expect(headings(page)).toHaveText(['New', 'Earlier']);
  await expect(list(page).locator('a[aria-current]')).toContainText('the plan');
  await lists(page).getByRole('link', { name: 'Feed', exact: true }).click();
  await expect(inSide(page)).toHaveAccessibleName('Inbox');
  await inSide(page).click();
  await expect(headings(page)).toHaveText(['Earlier']);
  await expect(rows(page)).toHaveCount(4);
  // Nothing is new, and what was open still is.
  await expect(title(page)).toHaveText('@dana the plan');
  await lists(page).getByRole('link', { name: 'Feed', exact: true }).click();
  call(support, 'moss', 'once more', 4);
  await expect(inSide(page)).toHaveAccessibleName('Inbox, 1 new');
  await inSide(page).click();
  await expect(title(page)).toHaveText('@dana-2 once more');
  await expect(text(page)).toHaveText('@dana-2 once more');
  await expect(rows(page).first()).not.toHaveClass(/unread/);
});

test('what she has opened, or voted on, is read: the number falls at once, and the row stays where it is', async ({
  page,
  swarms,
}) => {
  const { platform } = swarms;
  await begin(page, swarms);
  const { item } = call(platform, 'heron', 'the plan', 2);
  platform.store('moss', item, '@dana, what do you say?', ['talk'], T + 3);
  await expect(inSide(page)).toHaveAccessibleName('Inbox, 2 new');
  await inSide(page).click();
  // It has opened by itself, and she has come for it.
  await expect(openPost(page).getByText('what do you say?')).toBeVisible();
  await expect(inSide(page)).toHaveAccessibleName('Inbox, 1 new');
  await expect(page).toHaveTitle('(1) Qualm');
  const unread = list(page).locator('a.unread');
  await expect(unread).toHaveText(/the plan/);
  // She has come for the comment, and the post above it is not read by that.
  await openPost(page).getByRole('button', { name: 'Agree' }).first().click();
  await expect(inSide(page)).toHaveAccessibleName('Inbox');
  await expect(unread).toHaveCount(0);
  await expect(headings(page)).toHaveText(['New', 'Earlier']);
  await expect(rows(page)).toContainText([
    'what do you say?',
    'the plan',
    'long ago',
    'before that',
  ]);
  await expect(list(page).locator('a[aria-current]')).toContainText('what do you say?');
});

for (const how of ['out', 'late'])
  test(`opened while a swarm is ${how}, and all that is there is new: "New" has its name from the start, and nothing moves when that swarm comes`, async ({
    page,
    swarms: { platform, support },
  }) => {
    call(platform, 'heron', 'the plan', 9);
    call(support, 'moss', 'long ago', 1);
    support.store('dana', null, 'Hers', ['talk'], T + 2);
    let letIn = () => {};
    const late = () => new Promise((resolve) => (letIn = () => resolve(true)));
    support.onHello = how === 'late' ? late : () => false;
    const count = (count: number) =>
      expect(async () => {
        await waitOnce(page);
        await expect(rows(page)).toHaveCount(count, { timeout: 100 });
      }).toPass();
    await page.goto('/inbox');
    await count(1);
    const plan = rows(page).filter({ hasText: 'the plan' });
    const before = await plan.boundingBox();
    support.onHello = () => true;
    letIn();
    await count(2);
    await expect(headings(page)).toHaveText(['New', 'Earlier']);
    expect(await plan.boundingBox()).toEqual(before);
  });

test('more are new than are drawn at once: "New" has its name from the start, and nothing moves when the older ones come', async ({
  page,
  swarms,
}) => {
  await begin(page, swarms);
  for (let at = 2; at < 32; at += 1) {
    call(swarms.platform, 'heron', 'the plan', at);
    call(swarms.support, 'moss', 'the call', at);
  }
  await expect(inSide(page)).toHaveAccessibleName('Inbox, 60 new');
  await inSide(page).click();
  await expect(headings(page)).toHaveText(['New']);
  const first = rows(page).first();
  const height = () => first.evaluate((row) => (row as HTMLElement).offsetTop);
  const before = await height();
  await rows(page).last().scrollIntoViewIfNeeded();
  await expect(headings(page)).toHaveText(['New', 'Earlier']);
  await expect(rows(page)).toHaveCount(62);
  expect(await height()).toBe(before);
});

test('For you in the feed of all shows what the number counts', async ({ page, swarms }) => {
  await begin(page, swarms);
  call(swarms.platform, 'heron', 'the plan', 2);
  call(swarms.support, 'moss', 'the call', 3);
  await expect(inSide(page)).toHaveAccessibleName('Inbox, 2 new');
  await lists(page).getByRole('link', { name: 'Feed', exact: true }).click();
  const heading = headings(page).filter({ hasText: 'For you' });
  await expect(heading).toBeVisible();
  const calls = list(page)
    .locator('h2:text("For you") ~ a')
    .filter({ hasText: /the (plan|call)/ });
  await expect(calls).toHaveCount(2);
});

test('she comes from one swarm, and somebody has called her in another: that is new, and open', async ({
  page,
  swarms,
}) => {
  await begin(page, swarms);
  await inSide(page).click();
  await expect(headings(page)).toHaveText(['Earlier']);
  await lists(page).getByRole('link', { name: 'support' }).click();
  await expect(page).toHaveURL('/s/support/');
  call(swarms.platform, 'heron', 'the plan', 2);
  await expect(inSide(page)).toHaveAccessibleName('Inbox, 1 new');
  await page.evaluate(() => void navigation.navigate('/s/support/topic/talk'));
  await inSide(page).click();
  await expect(headings(page)).toHaveText(['New', 'Earlier']);
  await expect(title(page)).toHaveText('@dana the plan');
});

test('beside one swarm it is the same Inbox, and an address from before leads into that one', async ({
  page,
  swarms,
}) => {
  await begin(page, swarms);
  call(swarms.platform, 'heron', 'the plan', 2);
  call(swarms.support, 'moss', 'the call', 3);
  await page.goto('/s/platform/inbox?item=3');
  await expect(title(page)).toHaveText('@dana the plan');
  await expect(rows(page)).toHaveCount(4);
  await expect(lists(page).locator('[aria-current]')).toContainText(['Inbox', 'platform']);
  await rows(page).filter({ hasText: 'the call' }).click();
  await expect(page).toHaveURL('/s/platform/inbox?in=support&item=3');
  await expect(title(page)).toHaveText('@dana the call');
  // She is still in platform, and what she writes there is not about a post of support.
  await expect(list(page).getByRole('link', { name: 'New post' })).toHaveAttribute(
    'href',
    '/s/platform/new',
  );
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/s/platform/');
  await page.goBack();
  await expect(title(page)).toHaveText('@dana the call');
  // One that is not hers has a door.
  await page.goto('/s/platform/inbox?in=office&item=3');
  await expect(page).toHaveURL('/s/office/inbox?item=3');
});

test('what comes while she reads waits, and nothing moves', async ({ page, swarms }) => {
  await begin(page, swarms);
  call(swarms.platform, 'heron', 'the plan', 2);
  await expect(inSide(page)).toHaveAccessibleName('Inbox, 1 new');
  await inSide(page).click();
  await expect(title(page)).toHaveText('@dana the plan');
  await page.keyboard.press('j');
  await expect(title(page)).toHaveText('@dana long ago');
  call(swarms.support, 'moss', 'the call', 3);
  await expect(list(page).getByRole('button', { name: '1 new' })).toBeVisible();
  await expect(rows(page)).toHaveCount(3);
  await expect(headings(page)).toHaveText(['New', 'Earlier']);
  await page.keyboard.press('n');
  await expect(rows(page)).toContainText(['the call', 'the plan', 'long ago', 'before that']);
  await expect(headings(page)).toHaveText(['New', 'Earlier']);
  await expect(rows(page).first()).toBeInViewport();
  await expect(title(page)).toHaveText('@dana long ago');
  await page.keyboard.press('j');
  await expect(title(page)).toHaveText('@dana the call');
});

test('a call that she lets in from the feed is under New when she is back', async ({
  page,
  swarms: { platform, support },
}) => {
  await begin(page, { platform, support });
  await inSide(page).click();
  await expect(headings(page)).toHaveText(['Earlier']);
  await lists(page).getByRole('link', { name: 'Feed', exact: true }).click();
  await expect(page).toHaveURL('/');
  call(platform, 'heron', 'the plan', 2);
  await expect(inSide(page)).toHaveAccessibleName('Inbox, 1 new');
  await expect(list(page).getByRole('button', { name: '1 new' })).toBeVisible();
  await page.keyboard.press('n');
  await expect(rows(page)).toHaveCount(5);
  await page.goBack();
  await expect(page).toHaveURL('/inbox');
  await expect(rows(page)).toContainText(['the plan', 'long ago', 'before that']);
  await expect(headings(page)).toHaveText(['New', 'Earlier']);
  await expect(title(page)).toHaveText('@dana long ago');
});

test('one that she lets in from the feed of its own swarm still waits in the Inbox', async ({
  page,
  swarms: { platform, support },
}) => {
  await begin(page, { platform, support });
  await page.goto('/s/platform/inbox');
  await expect(headings(page)).toHaveText(['Earlier']);
  await lists(page)
    .getByRole('link', { name: /^platform/ })
    .click();
  await expect(page).toHaveURL('/s/platform/');
  await expect(rows(page).filter({ hasText: 'Hers' })).toBeVisible();
  call(platform, 'heron', 'the plan', 2);
  await expect(inSide(page)).toHaveAccessibleName('Inbox, 1 new');
  await expect(list(page).getByRole('button', { name: '1 new' })).toBeVisible();
  await page.keyboard.press('n');
  await expect(rows(page)).toHaveCount(3);
  await page.goBack();
  await expect(rows(page)).toContainText(['long ago', 'before that']);
  await expect(rows(page)).toHaveCount(2);
  await expect(list(page).getByRole('button', { name: '1 new' })).toBeVisible();
  await page.keyboard.press('n');
  await expect(headings(page)).toHaveText(['New', 'Earlier']);
  await expect(rows(page).first()).toContainText('the plan');
});

test('after more than can be counted what is new stands under New as well', async ({
  page,
  swarms,
}) => {
  const { platform } = swarms;
  platform.mostRows = 2;
  await begin(page, swarms);
  await inSide(page).click();
  await expect(rows(page)).toHaveCount(2);
  await expect(headings(page)).toHaveText(['Earlier']);
  await platform.stayCut();
  for (let at = 2; at < 12; at += 1) call(platform, 'heron', `number ${at}`, at);
  platform.onHello = () => true;
  const fresh = list(page).getByRole('button', { name: '200+ new' });
  await expect(async () => {
    await waitOnce(page);
    await expect(fresh).toBeVisible({ timeout: 100 });
  }).toPass();
  await fresh.click();
  await expect(rows(page).first()).toContainText('number 11');
  await expect(headings(page).first()).toHaveText('New');
  await expect(rows(page).first()).toHaveClass(/unread/);
});

/** Platform has eight calls, all of them read, and shows three at a time. Support has three new ones, and
 * they are older than all of these. */
function drown({ platform, support }: Record<'platform' | 'support', Server>): void {
  platform.mostRows = 3;
  support.store('dana', null, 'Hers', ['talk'], T);
  for (const [at, words] of ['one', 'two', 'three'].entries()) call(support, 'moss', words, 1 + at);
  for (let at = 10; at < 18; at += 1) call(platform, 'heron', `long read ${at}`, at);
  platform.store('dana', null, 'Hers', ['talk'], T + 20);
}

test('a loud swarm has newer ones, and all are read: what is new in the quiet one stands under New, and only there', async ({
  page,
  swarms,
}) => {
  drown(swarms);
  await page.goto('/');
  await expect(inSide(page)).toHaveAccessibleName('Inbox, 3 new');
  await inSide(page).click();
  await expect(headings(page)).toHaveText(['New', 'Earlier']);
  await expect(rows(page)).toContainText(['three', 'two', 'one', 'long read 17']);
  await expect(title(page)).toHaveText('@dana three');
  await expect(text(page)).toHaveText('@dana three');
  const lit = list(page).locator('a[aria-current]');
  await expect(lit).toContainText('three');
  await page.keyboard.press('j');
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('@dana two');
  await expect(lit).toContainText('two');
  await expect(inSide(page)).toHaveAccessibleName('Inbox, 1 new');
  // By now the list goes down to where they stand by their time.
  await expect(rows(page)).toHaveCount(11);
  await expect(list(page).locator('h2:text("Earlier") ~ a')).toHaveCount(8);
  await expect(rows(page).filter({ hasText: 'support' })).toHaveText([/three/, /two/, /one/]);
  await expect(headings(page)).toHaveText(['New', 'Earlier']);
});

test('a loud swarm has newer ones, and all are read: For you has what is new in the quiet one', async ({
  page,
  swarms,
}) => {
  drown(swarms);
  await page.goto('/');
  await expect(inSide(page)).toHaveAccessibleName('Inbox, 3 new');
  await expect(headings(page).first()).toHaveText('For you');
  await expect(rows(page).nth(0)).toContainText('three');
  await expect(rows(page).nth(1)).toContainText('two');
  await expect(rows(page).nth(2)).toContainText('one');
  await expect(title(page)).toHaveText('@dana three');
});

test('a swarm is late: the call in the other one stands under For you all the same, and is open', async ({
  page,
  swarms: { platform, support },
}) => {
  call(platform, 'heron', 'the plan', 1);
  platform.store('heron', null, 'Night shift', ['talk'], T + 2);
  support.onHello = () => new Promise(() => {});
  // In a new browser the Inbox asks for her own last word too. So the feed is there before it, and
  // gives support up before it.
  const { promise, resolve } = Promise.withResolvers<boolean>();
  platform.onCall = (call) => call.type !== 'feed' || call.source.type !== 'author' || promise;
  const asked = () =>
    platform.calls.map((call) => (call.type === 'feed' ? `feed ${call.source.type}` : call.type));
  /** What the server has sent by now has been worked through. */
  const settle = () => page.evaluate(() => {});
  await page.goto('/');
  await expect.poll(asked).toContain('feed swarm');
  await settle();
  await page.clock.runFor(100);
  resolve(true);
  await expect.poll(asked).toEqual(expect.arrayContaining(['feed author', 'subscriptions']));
  await expect(inSide(page)).toHaveAccessibleName('Inbox, 1 new');
  await settle();
  await page.clock.runFor(950);
  await settle();
  await page.clock.runFor(100);
  await expect(headings(page)).toHaveText(['For you']);
  await expect(title(page)).toHaveText('@dana the plan');
});

/** Until then it answers nothing. */
function holdUp(server: Server): () => void {
  let answer = () => {};
  const isLet = new Promise<boolean>((resolve) => (answer = () => resolve(true)));
  server.onCall = () => isLet;
  return () => {
    server.onCall = () => true;
    answer();
  };
}

test('what a late swarm brings below the end waits as well, moves nothing by itself, and is let in with the rest', async ({
  page,
  swarms,
}) => {
  drown(swarms);
  const { platform, support } = swarms;
  const answer = holdUp(support);
  await page.goto('/inbox');
  await expect(async () => {
    await page.clock.runFor(1000);
    await expect(headings(page)).toHaveText(['Earlier'], { timeout: 100 });
  }).toPass();
  await expect(title(page)).toHaveText('@dana long read 17');
  const fresh = list(page).getByRole('button', { name: / new$/ });
  await expect(fresh).toBeHidden();
  answer();
  await expect(fresh).toHaveText('3 new');
  await expect(inSide(page)).toHaveAccessibleName('Inbox, 3 new');
  await expect(headings(page)).toHaveText(['Earlier']);
  await expect(rows(page).first()).toContainText('long read 17');
  await expect(title(page)).toHaveText('@dana long read 17');
  // With one that waits above, both are one number.
  call(platform, 'heron', 'the newest', 30);
  await expect(fresh).toHaveText('4 new');
  await expect(rows(page).first()).toContainText('long read 17');
  await page.keyboard.press('n');
  await expect(headings(page)).toHaveText(['New', 'Earlier']);
  await expect(rows(page)).toContainText(['the newest', 'three', 'two', 'one', 'long read 17']);
  await expect(fresh).toBeHidden();
  await expect(title(page)).toHaveText('@dana long read 17');
  await page.keyboard.press('j');
  await expect(title(page)).toHaveText('@dana the newest');
});

/** Support comes only once the calls of platform stand there. */
async function openBefore(
  page: Page,
  support: Server,
  there: RegExp[],
  address = '/inbox',
): Promise<void> {
  const answer = holdUp(support);
  await page.goto(address);
  await expect(async () => {
    await waitOnce(page);
    await expect(rows(page)).toHaveText(there, { timeout: 100 });
  }).toPass();
  answer();
}

test('of what a late swarm brings, the unread waits and stands nowhere, and what she has read comes in under Earlier', async ({
  page,
  swarms: { platform, support },
}) => {
  call(platform, 'heron', 'the plan', 20);
  call(support, 'moss', 'read below', 1);
  support.store('dana', null, 'Hers', ['talk'], T + 2);
  call(support, 'moss', 'new below', 10);
  const { item, posted_at } = call(support, 'moss', 'read above', 30);
  call(support, 'moss', 'new above', 31);
  await page.addInitScript(
    (read) => localStorage.setItem('of/support/dana/read', JSON.stringify([read])),
    { item, posted_at },
  );
  await openBefore(page, support, [/the plan/]);
  const fresh = list(page).getByRole('button', { name: / new$/ });
  await expect(fresh).toHaveText('2 new');
  await expect(inSide(page)).toHaveAccessibleName('Inbox, 2 new');
  await expect(rows(page)).toHaveText([/the plan/, /read below/]);
  await expect(headings(page)).toHaveText(['New', 'Earlier']);
  await expect(text(page)).toHaveText('@dana the plan');
  await page.keyboard.press('j');
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('@dana read below');
  await page.keyboard.press('k');
  await expect(title(page)).toHaveText('@dana the plan');
  await fresh.click();
  await expect(rows(page)).toHaveText([
    /new above/,
    /new below/,
    /read above/,
    /the plan/,
    /read below/,
  ]);
  await expect(headings(page)).toHaveText(['New', 'Earlier']);
  await expect(list(page).getByRole('button', { name: / (new|more)$/ })).toBeHidden();
});

// The first of what comes in is out of sight, or it would stand behind the line at the foot, or is seen.
for (const [press, from, height, leads] of [
  ['n', 'the top', 720, true],
  ['the button', 'the far end', 720, true],
  ['the button', 'the far end', 800, false],
] as const)
  test(`a late swarm brings only what she has read, and most of it belongs further up: ${press} brings it, from ${from}, ${height} high`, async ({
    page,
    swarms: { platform, support },
  }) => {
    await page.setViewportSize({ width: 1280, height });
    for (let at = 1; at < 20; at += 1) call(platform, 'heron', `the plan ${at}`, 2 * at);
    // The last one is above the one she has open, which is read by then.
    for (let at = 0; at < 33; at += 1) call(support, 'moss', `long read ${at}`, at && at + 7);
    support.store('dana', null, 'Hers', ['talk'], T + 100);
    await openBefore(page, support, Array<RegExp>(19).fill(/the plan/));
    const more = list(page).getByRole('button', { name: '32 more', exact: true });
    await expect(more).toHaveText('32 more');
    await rows(page).last().scrollIntoViewIfNeeded();
    await expect(rows(page)).toHaveCount(20);
    await expect(headings(page)).toHaveText(['New', 'Earlier']);
    await expect(inSide(page)).toHaveAccessibleName('Inbox, 18 new');
    const box = list(page).locator('.rows');
    if (from === 'the top') await scrollTo(box, 0);
    const last = rows(page).filter({ hasText: /the plan 1\s/ });
    const before = await last.boundingBox();
    if (press === 'n') await page.keyboard.press('n');
    else await more.click();
    await expect(more).toBeHidden();
    await expect(rows(page).filter({ hasText: 'long read 32' })).toBeInViewport({ ratio: 1 });
    const topOf = (heading: Element) =>
      heading.getBoundingClientRect().top -
      (heading.parentElement?.getBoundingClientRect().top ?? 0);
    if (leads) expect(Math.round(await headings(page).last().evaluate(topOf))).toBe(0);
    else expect(await last.boundingBox()).toEqual(before);
    await rows(page).last().scrollIntoViewIfNeeded();
    await expect(rows(page)).toHaveCount(52);
    await expect(list(page).locator('h2:text("Earlier") ~ a')).toHaveCount(34);
    await expect(headings(page)).toHaveText(['New', 'Earlier']);
    await expect(inSide(page)).toHaveAccessibleName('Inbox, 18 new');
    // Nothing of it is new, and nothing opens by itself.
    await expect(title(page)).toHaveText('@dana the plan 19');
    await page.keyboard.press('j');
    await expect(title(page)).toHaveText('@dana long read 32');
  });

test('by the side she comes for what is new: the list stands at its top, and `j` leads to the next new one', async ({
  page,
  swarms: { platform, support },
}) => {
  call(platform, 'heron', 'the plan', 20);
  call(platform, 'heron', 'the other one', 19);
  call(support, 'moss', 'long read', 30);
  support.store('dana', null, 'Hers', ['talk'], T + 100);
  await openBefore(page, support, [/the plan/, /the other one/]);
  await expect(list(page).getByRole('button', { name: '1 more' })).toBeVisible();
  await inSide(page).click();
  // What she has read by now is new no more.
  await expect(rows(page)).toHaveText([/the other one/, /long read/, /the plan/]);
  await page.keyboard.press('j');
  await expect(title(page)).toHaveText('@dana the other one');
});

test('what waits has been read in another tab: it waits all the same, and of more than 200 nobody says how many', async ({
  page,
  swarms: { platform, support },
}) => {
  support.mostRows = 300;
  call(platform, 'heron', 'the plan', 1);
  for (let at = 2; at < 203; at += 1) call(support, 'moss', `long read ${at}`, at);
  support.store('dana', null, 'Hers', ['talk'], T + 300);
  const { item, posted_at } = call(support, 'moss', 'the call', 301);
  await openBefore(page, support, [/the plan/]);
  await expect(list(page).getByRole('button', { name: '1 new' })).toBeVisible();
  await page.evaluate(
    (read) => {
      const key = 'of/support/dana/read';
      localStorage.setItem(key, JSON.stringify([read]));
      window.dispatchEvent(new StorageEvent('storage', { key }));
    },
    { item, posted_at },
  );
  await expect(list(page).getByRole('button', { name: '200+ more' })).toHaveText('200+ more');
  await expect(rows(page)).toHaveText([/the plan/]);
});

test('platform lets her in no more, and only what waits of a late swarm is left: that stands there at once', async ({
  page,
  swarms: { platform, support },
}) => {
  call(platform, 'heron', 'the plan', 20);
  call(support, 'moss', 'the call', 10);
  await openBefore(page, support, [/the plan/]);
  const fresh = list(page).getByRole('button', { name: / new$/ });
  await expect(fresh).toHaveText('1 new');
  await expect(rows(page)).toHaveText([/the plan/]);
  platform.turnOut({ code: 'key_changed' });
  await expect(rows(page)).toHaveText([/the call/]);
  await expect(fresh).toBeHidden();
});

test('the call of a late swarm that she has open has its row, also once she goes on without having touched the page', async ({
  page,
  swarms: { platform, support },
}) => {
  // To the browser every step of a test is a touch.
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'userActivation', { value: { hasBeenActive: false } }),
  );
  call(platform, 'heron', 'the plan', 20);
  call(support, 'moss', 'the call', 10);
  await openBefore(page, support, [/the plan/], '/inbox?in=support&item=1');
  await expect(title(page)).toHaveText('@dana the call');
  await expect(rows(page)).toHaveText([/the plan/, /the call/]);
  const fresh = list(page).getByRole('button', { name: / new$/ });
  await expect(fresh).toBeHidden();
  // As with the browser's own way back: nothing says that she has read it.
  await page.evaluate(() => void navigation.navigate('/inbox?in=platform&item=1'));
  await expect(title(page)).toHaveText('@dana the plan');
  await expect(rows(page).nth(1)).toHaveClass(/unread/);
  await expect(rows(page)).toHaveText([/the plan/, /the call/]);
  await expect(fresh).toBeHidden();
});

test('only a late swarm has brought something: the next `j` leads to the newest of that, wherever the open one stands by now', async ({
  page,
  swarms,
}) => {
  drown(swarms);
  const { platform, support } = swarms;
  call(platform, 'heron', 'new before', 30);
  const answer = holdUp(support);
  await page.goto('/inbox');
  await expect(async () => {
    await page.clock.runFor(1000);
    await expect(headings(page)).toHaveText(['New', 'Earlier'], { timeout: 100 });
  }).toPass();
  await expect(title(page)).toHaveText('@dana new before');
  answer();
  const fresh = list(page).getByRole('button', { name: '3 new' });
  await fresh.click();
  await expect(fresh).toBeHidden();
  await expect(rows(page)).toContainText(['three', 'two', 'one', 'new before', 'long read 17']);
  await expect(title(page)).toHaveText('@dana new before');
  await page.keyboard.press('j');
  await expect(title(page)).toHaveText('@dana three');
  await expect(list(page).locator('a[aria-current]')).toContainText('three');
});

test('a swarm that was away brings what is new below the end: that waits as well', async ({
  page,
  swarms,
}) => {
  drown(swarms);
  const { support } = swarms;
  await page.goto('/inbox');
  await expect(headings(page)).toHaveText(['New', 'Earlier']);
  await expect(rows(page)).toHaveCount(11);
  await support.cut();
  call(support, 'moss', 'four', 5);
  const fresh = list(page).getByRole('button', { name: / new$/ });
  await expect(async () => {
    await waitOnce(page);
    await expect(fresh).toHaveText('1 new', { timeout: 100 });
  }).toPass();
  await expect(list(page).locator('h2:text("Earlier") ~ a')).toContainText(['long read 17']);
  await fresh.click();
  await expect(rows(page)).toContainText(['four', 'two', 'one', 'long read 17', 'three']);
  await page.keyboard.press('j');
  await expect(title(page)).toHaveText('@dana four');
  await expect(fresh).toBeHidden();
});

for (const [where, inbox, feed] of [
  ['of all', '/inbox', '/?in=platform&item=3'],
  ['beside platform', '/s/platform/inbox', '/s/platform/?item=3'],
] as const)
  for (const way of ['Escape', 'the cross'])
    test(`beside the strip she searches from the Inbox ${where}, and ${way} leads back to it as it stood`, async ({
      page,
      swarms,
    }) => {
      await begin(page, swarms);
      call(swarms.support, 'moss', 'the call', 2);
      call(swarms.support, 'moss', 'the other call', 3);
      call(swarms.platform, 'heron', 'the plan', 4);
      await expect(inSide(page)).toHaveAccessibleName('Inbox, 3 new');
      await page.setViewportSize({ width: 1024, height: 340 });
      await page.goto(inbox);
      await expect(title(page)).toHaveText('@dana the plan');
      await expect(text(page)).toHaveText('@dana the plan');
      const box = list(page).locator('.rows');
      await scrollTo(box, 40);
      expect(await box.evaluate((box) => box.scrollTop)).toBe(40);
      const words = ['the plan', 'the other call', 'the call', 'long ago', 'before that'];
      const titles = await titlesFromNow(page);
      await page.keyboard.press('/');
      const field = list(page).getByRole('combobox', { name: 'Search' });
      await expect(field).toBeFocused();
      await expect(page).toHaveURL(feed);
      // Every letter is one of the search.
      await page.keyboard.type('uc');
      await expect(field).toHaveValue('uc');
      await expect(page).toHaveURL(/\?words=uc$/);
      await page.clock.runFor(300);
      if (way === 'Escape') await page.keyboard.press('Escape');
      else await list(page).getByRole('button', { name: 'Stop searching' }).click();
      await expect(page).toHaveURL(inbox);
      await expect(rows(page)).toContainText(words);
      await expect(headings(page)).toHaveText(['New', 'Earlier']);
      await expect(list(page).locator('h2:text("Earlier") ~ a')).toContainText(words.slice(3));
      await expect(list(page).locator('a[aria-current]')).toContainText('the plan');
      await expect.poll(() => box.evaluate((box) => box.scrollTop)).toBe(40);
      expect(await titles()).toEqual(['@dana the plan']);
      // Pressed in the side it is made anew, for what is new by now.
      await lists(page).getByRole('link', { name: 'Feed', exact: true }).click();
      await inSide(page).click();
      await expect(title(page)).toHaveText('@dana the other call');
      await expect(list(page).locator('h2:text("Earlier") ~ a')).toHaveCount(3);
    });

test('a swarm that lets her in no more takes its calls and their number along', async ({
  page,
  swarms,
}) => {
  await begin(page, swarms);
  call(swarms.platform, 'heron', 'the plan', 2);
  call(swarms.support, 'moss', 'the call', 3);
  await expect(inSide(page)).toHaveAccessibleName('Inbox, 2 new');
  await inSide(page).click();
  await expect(title(page)).toHaveText('@dana the call');
  swarms.support.turnOut({ code: 'key_changed' });
  await expect(rows(page)).toContainText(['the plan', 'long ago']);
  await expect(rows(page)).toHaveCount(2);
  await expect(inSide(page)).toHaveAccessibleName('Inbox, 1 new');
  // Nothing takes the place of what she was reading, also not once the others go and come back.
  await expect(title(page)).toHaveCount(0);
  swarms.platform.turnOut({ code: 'key_changed' });
  await expect(rows(page)).toHaveCount(0);
  swarms.platform.refusal = null;
  await page.evaluate(() => {
    const other = document.createElement('iframe');
    document.body.append(other);
    other.contentWindow?.localStorage.removeItem('name/platform');
    other.contentWindow?.localStorage.setItem('name/platform', 'dana');
    other.remove();
  });
  await expect(rows(page)).toHaveCount(2);
  await expect(title(page)).toHaveCount(0);
});

for (const [where, start] of [
  ['of all', '/inbox'],
  ['beside platform', '/s/platform/inbox'],
] as const)
  test(`the Inbox ${where}: why a swarm is not heard stands first of all, and leads to her words`, async ({
    page,
    swarms,
  }) => {
    await begin(page, swarms);
    call(swarms.platform, 'heron', 'the plan', 2);
    await expect(inSide(page)).toHaveAccessibleName('Inbox, 1 new');
    await page.evaluate(() => {
      const text = { title: 'Hours', body: '', topics: [], new_topics: [], changedAt: 1 };
      localStorage.setItem('of/support/dana/draft/new', JSON.stringify(text));
    });
    swarms.support.refusal = { code: 'swarm_closed' };
    await page.goto(start);
    const kept = list(page).getByRole('link', { name: /^support is closed. I kept what/ });
    await expect(kept).toBeVisible();
    await expect(title(page)).toHaveText('@dana the plan');
    await expect(list(page).locator('.rows > *').first()).toContainText('support is closed');
    await expect(headings(page)).toHaveText(['New', 'Earlier']);
    await expect(inSide(page)).toHaveAccessibleName('Inbox');
    await page.keyboard.press('k');
    await expect(page).toHaveURL(`${start}?in=support`);
    await expect(openPost(page).getByRole('article')).toContainText('Hours');
    await expect(kept).toHaveAttribute('aria-current', 'true');
    await expect(title(page)).toHaveText(/^support is closed/);
    await page.keyboard.press('j');
    await expect(title(page)).toHaveText('@dana the plan');
  });

test('a swarm that is closed since last week has its row below what is new', async ({
  page,
  swarms: { platform, support },
}) => {
  await page.addInitScript(() => {
    const lastWeek = Date.parse('2026-12-15T09:00:00Z');
    localStorage.setItem('of/support/dana/refused', String(lastWeek));
  });
  support.refusal = { code: 'swarm_closed' };
  call(platform, 'heron', 'the plan', 2);
  await page.goto('/inbox');
  const shown = list(page).locator('.rows');
  await expect(shown).toContainText(/the plan.*support is closed/s);
  await expect(headings(page)).toHaveCount(0);
  await expect(title(page)).toHaveText('@dana the plan');
  await expect(text(page)).toHaveText('@dana the plan');
  await expect(inSide(page)).toHaveAccessibleName('Inbox');
  await lists(page).getByRole('link', { name: 'Feed', exact: true }).click();
  await expect(inSide(page)).toHaveAccessibleName('Inbox');
  call(platform, 'heron', 'the other one', 3);
  await expect(inSide(page)).toHaveAccessibleName('Inbox, 1 new');
  await inSide(page).click();
  await expect(shown).toContainText(/New.*the other one.*support is closed.*Earlier.*the plan/s);
  await expect(text(page)).toHaveText('@dana the other one');
  // With nothing new it stands first of all.
  await lists(page).getByRole('link', { name: 'Feed', exact: true }).click();
  await expect(inSide(page)).toHaveAccessibleName('Inbox');
  await inSide(page).click();
  await expect(shown).toContainText(/support is closed.*Earlier.*the other one.*the plan/s);
  await expect(headings(page)).toHaveText(['Earlier']);
});

test('not one swarm lets her in: the rows say why, and nobody says that nobody has called her', async ({
  page,
  swarms,
}) => {
  for (const server of Object.values(swarms)) server.refusal = { code: 'key_changed' };
  await page.goto('/inbox');
  await expect(list(page).getByText('has a new key')).toHaveCount(2);
  await expect(headings(page)).toHaveCount(0);
  await expect(page.getByText('Nobody has')).toHaveCount(0);
  await expect(page.getByText('You are @dana')).toHaveCount(0);
  // Of one that is only out of reach no list can come.
  swarms.support.onHello = () => false;
  await page.reload();
  await expect(list(page).getByText('platform has a new key')).toBeVisible();
  await expect(list(page).getByText(/^No connection since/)).toBeVisible();
  await expect(list(page).getByRole('status', { name: 'Loading' })).toHaveCount(0);
});

test('that nobody has ever called her is said only once every swarm has said so', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.store('heron', null, 'Refunds fail', ['talk'], T);
  const { promise, resolve } = Promise.withResolvers<boolean>();
  support.onHello = () => promise;
  await page.goto('/inbox');
  await expect(inSide(page)).toBeVisible();
  for (let seconds = 0; seconds < 3; seconds += 1) await waitOnce(page);
  const never = page.getByRole('heading', { name: 'You are @dana' });
  await expect(never).toHaveCount(0);
  await expect(page.getByText('Nobody has named you or answered you yet')).toHaveCount(0);
  resolve(true);
  await expect(never).toBeVisible();
  await page.keyboard.press('c');
  await expect(page).toHaveURL('/new');
  await page.goBack();
  await expect(never).toBeVisible();
  // With the first one the window comes back.
  call(support, 'moss', 'the call', 3);
  await expect(rows(page)).toContainText(['the call']);
  await expect(title(page)).toHaveText('@dana the call');
  // It is new, and alone it needs no heading.
  await expect(headings(page)).toHaveCount(0);
});

test('while nobody has called her, Escape for an input method leaves her in the search', async ({
  page,
}) => {
  await page.goto('/inbox');
  await expect(page.getByRole('heading', { name: 'You are @dana' })).toBeVisible();
  const search = lists(page).getByRole('combobox', { name: 'Search' });
  await search.focus();
  await search.dispatchEvent('keydown', { key: 'Escape', keyCode: 229 });
  await expect(search).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(search).not.toBeFocused();
  await expect(page).toHaveURL('/inbox');
});

test('on her way back while she answers nothing takes the post from under her hand', async ({
  page,
  swarms,
}) => {
  await begin(page, swarms);
  call(swarms.platform, 'heron', 'the plan', 2);
  await page.goto('/inbox');
  await expect(title(page)).toHaveText('@dana the plan');
  await rows(page).nth(1).click();
  await expect(title(page)).toHaveText('@dana long ago');
  call(swarms.support, 'moss', 'the call', 3);
  await page.reload();
  await expect(rows(page)).toHaveCount(4);
  await expect(title(page)).toHaveText('@dana long ago');
  await openPost(page).getByRole('textbox', { name: 'Reply to heron in platform' }).click();
  await page.goBack();
  await expect(page).toHaveURL('/inbox');
  await page.keyboard.type('ja');
  await expect(title(page)).toHaveText('@dana long ago');
  await expect(openPost(page).getByRole('textbox', { name: 'Reply to heron' })).toHaveValue('ja');
});

test('the page behind the question for her password hears no keys', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('of/support/dana/unsaved', ''));
  // She comes from where it is known already that nobody has ever called her.
  await page.goto('/s/platform/inbox');
  await expect(page.getByRole('heading', { name: 'You are @dana' })).toBeVisible();
  await page.evaluate(() => void navigation.navigate('/inbox'));
  const question = page.getByText('Did you save your password?');
  await expect(question).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (const key of ['c', 'Escape']) {
    await page.keyboard.press(key);
    await expect(question).toBeVisible();
    await expect(page).toHaveURL('/inbox');
  }
});

for (const [where, address] of [
  ['of all', '/inbox'],
  ['beside platform', '/s/platform/inbox'],
] as const)
  test(`on the phone Following leads back behind her bird, and that to the Inbox as it stood, ${where}`, async ({
    page,
    swarms,
  }) => {
    const { platform, support } = swarms;
    support.name = 'dana-2';
    await page.addInitScript(() => localStorage.setItem('name/support', 'dana-2'));
    const about = { topics: ['talk'], authors: [], posts: [], everything: false };
    platform.feeds.set('following', about);
    await begin(page, swarms);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(address);
    await expect(rows(page)).toHaveCount(2);
    const hers = page.getByRole('region', { name: 'Yours' });
    await page.getByRole('button', { name: /^dana, yours/ }).click();
    await hers.getByRole('link', { name: 'Following' }).click();
    await expect(page).toHaveURL('/s/platform/following');
    // It waits: only a press in the side or behind her bird lets it in.
    call(platform, 'heron', 'meanwhile', 5);
    await expect(rows(page).first()).toBeVisible();
    await page.getByRole('button', { name: 'dana', exact: true }).click();
    await expect(hers).toBeVisible();
    await expect(page).toHaveURL(address);
    await page.goBack();
    await expect(hers).toHaveCount(0);
    await expect(page).toHaveURL(address);
    await expect(list(page).getByRole('button', { name: /^1 new/ })).toBeVisible();
    await expect(rows(page)).toHaveCount(2);
  });
