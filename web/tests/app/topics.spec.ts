// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import type { Server } from '../board/server';
import { scrollTo, T, test, waitOnce } from '../board/swarms';

// The page of all topics of one swarm, for whoever is in several.

const lists = (page: Page) => page.getByRole('navigation', { name: 'Lists' });
const field = (page: Page) => page.getByRole('textbox', { name: 'Search' });
const list = (page: Page) => page.locator('section.list');
const box = (page: Page) => page.getByRole('region', { name: 'Topics' }).locator('.box');
const total = (page: Page) => page.locator('.all .total');
const place = (page: Page) => box(page).evaluate((box) => box.scrollTop);

/** So many topics that platform's page can be scrolled, and none of them is "promises". */
function fill({ platform, support }: { platform: Server; support: Server }): void {
  for (let at = 0; at < 90; at += 1)
    platform.store('heron', null, `Number ${at}`, [`topic-${at}`], T + at);
  support.store('moss', null, 'It takes nine days', ['promises'], T);
}

for (const [width, height, isByKey] of [
  [1440, 600, true],
  [820, 600, false],
  [390, 600, false],
] as const)
  test(`${width} wide, what is searched from the topics of platform is searched everywhere, and Back finds the word`, async ({
    page,
    swarms,
  }) => {
    fill(swarms);
    await page.setViewportSize({ width, height });
    await page.goto('/s/platform/topics');
    await expect(box(page).getByRole('link', { name: 'topic-89' }).last()).toBeAttached();
    await scrollTo(box(page), 200);
    if (width === 820) await page.keyboard.press('/');
    await field(page).fill('promises');
    const typed = await place(page);
    if (isByKey) await field(page).press('Enter');
    else await page.getByRole('button', { name: 'Search posts' }).click();
    await expect(page).toHaveURL('/?words=promises');
    await waitOnce(page);
    await expect(list(page).getByRole('link', { name: /^promises/ })).toContainText('support');
    if (width !== 390)
      await expect(lists(page).locator('.contents a[aria-current]')).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL('/s/platform/topics');
    if (width === 820) await page.keyboard.press('/');
    await expect(field(page)).toHaveValue('promises');
    await expect.poll(() => place(page)).toBe(typed);
    await field(page).fill('');
    await expect.poll(() => place(page)).toBe(200);
  });

for (const [width, way] of [
  [1440, 'Escape'],
  [820, 'the cross'],
] as const)
  test(`${width} wide, ${way} leads from the search back to the topics it was typed in`, async ({
    page,
    swarms,
  }) => {
    fill(swarms);
    swarms.support.store('moss', null, 'We keep our promises', ['hours'], T + 1);
    swarms.support.store('moss', null, 'More promises', ['hours'], T + 2);
    await page.setViewportSize({ width, height: 600 });
    await page.goto('/s/platform/topics');
    await expect(box(page).getByRole('link', { name: 'topic-89' }).last()).toBeAttached();
    if (width === 820) await page.keyboard.press('/');
    await field(page).fill('promises');
    await field(page).press('Enter');
    await expect(page).toHaveURL('/?words=promises');
    await waitOnce(page);
    // What she opens there is a step of its own.
    await list(page).getByRole('link', { name: 'We keep our promises' }).click();
    await expect(page).toHaveURL('/?words=promises&in=support&item=2');
    if (way === 'Escape') await page.keyboard.press('Escape');
    else await page.getByRole('button', { name: 'Stop searching' }).click();
    await expect(page).toHaveURL('/s/platform/topics');
    if (width === 820) await page.keyboard.press('/');
    await expect(field(page)).toHaveValue('promises');
  });

for (const [who, search] of [
  ['in two swarms', '/?words=promises'],
  ['in one swarm', '/s/platform/?words=promises'],
] as const)
  test(`${who} "All topics" shows them all again, whatever she was looking for`, async ({
    page,
    swarms,
  }) => {
    fill(swarms);
    if (who === 'in one swarm')
      await page.addInitScript(() => localStorage.removeItem('name/support'));
    await page.setViewportSize({ width: 1440, height: 600 });
    await page.goto('/s/platform/topics');
    const all = lists(page).getByRole('link', { name: 'All topics' });
    await expect(box(page).getByRole('link', { name: 'topic-89' }).last()).toBeAttached();
    await scrollTo(box(page), 200);
    await field(page).fill('promises');
    await expect(total(page)).toHaveText('0 of 90');
    // On the page itself nothing else moves.
    await all.click();
    await expect(field(page)).toHaveValue('');
    await expect(total(page)).toHaveText('90');
    await waitOnce(page);
    expect(await place(page)).toBe(200);
    // From elsewhere it is made anew, and begins at its top.
    await field(page).fill('promises');
    await field(page).press('Enter');
    await expect(page).toHaveURL(search);
    await all.click();
    await expect(page).toHaveURL('/s/platform/topics');
    await expect(field(page)).toHaveValue('');
    await expect(total(page)).toHaveText('90');
    await expect.poll(() => place(page)).toBe(0);
  });

test('on the phone the sign for the topics shows them all again', async ({ page, swarms }) => {
  fill(swarms);
  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto('/s/platform/topics');
  await expect(box(page).getByRole('link', { name: 'topic-89' }).last()).toBeAttached();
  await field(page).fill('promises');
  await field(page).press('Enter');
  await expect(page).toHaveURL('/?words=promises');
  const pages = page.getByRole('navigation', { name: 'Pages' });
  await pages.getByRole('link', { name: 'Topics' }).click();
  await expect(page).toHaveURL('/s/platform/topics');
  await expect(field(page)).toHaveValue('');
  await expect(total(page)).toHaveText('90');
});

test('one that is out of reach was not searched, and that is said', async ({ page, swarms }) => {
  fill(swarms);
  swarms.support.onHello = () => false;
  await page.goto('/s/platform/topics');
  await field(page).fill('promises');
  await field(page).press('Enter');
  await expect(page).toHaveURL('/?words=promises');
  await expect(async () => {
    await waitOnce(page);
    await expect(list(page)).toContainText("support wasn't searched", { timeout: 100 });
  }).toPass();
});

test('what she typed there goes once platform lets her in no more', async ({ page, swarms }) => {
  fill(swarms);
  const { platform } = swarms;
  await page.goto('/s/platform/topics');
  await field(page).fill('promises');
  await field(page).press('Enter');
  await expect(page).toHaveURL('/?words=promises');
  await waitOnce(page);
  await expect(list(page).getByRole('link', { name: /^promises/ })).toBeVisible();
  platform.turnOut({ code: 'key_changed' });
  await expect(list(page)).toContainText("platform wasn't searched");
  platform.refusal = null;
  await page.goBack();
  await expect(page).toHaveURL('/s/platform/topics');
  await expect(box(page).getByRole('link', { name: 'topic-89' }).last()).toBeAttached();
  await expect(field(page)).toHaveValue('');
});

/** Long enough that the end of it is folded away. */
function long({ platform }: { platform: Server }): void {
  const post = platform.store('heron', null, 'Nine days', ['refunds'], T);
  const parts = ['What failed', 'What we do', 'What is left'];
  post.body = parts
    .map((name) => `## ${name}\n\n${'Nine days are too long. '.repeat(20)}`)
    .join('\n\n');
}

const post = (page: Page) => page.getByRole('region', { name: 'Open post' });
const rest = (page: Page) => post(page).getByRole('button', { name: 'Read the rest' });

test('a second Enter unfolds neither a post on its way nor one that has just come', async ({
  page,
  swarms: { platform },
}) => {
  long({ platform });
  const { promise, resolve } = Promise.withResolvers<boolean>();
  platform.onCall = (call) => (call.type === 'read' ? promise : true);
  await page.goto('/s/platform/topics');
  await expect(total(page)).toHaveText('1');
  await field(page).fill('refunds');
  await field(page).press('Enter');
  await expect(post(page).getByRole('heading', { level: 1 })).toHaveText('Nine days');
  await page.keyboard.press('Enter');
  resolve(true);
  await expect(rest(page)).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(rest(page)).toBeVisible();
  await page.clock.runFor(600);
  await page.keyboard.press('Enter');
  await expect(rest(page)).toHaveCount(0);
});

test('nor one that she has read before and comes back to from all topics', async ({
  page,
  swarms: { platform },
}) => {
  long({ platform });
  await page.goto('/s/platform/topic/refunds');
  await expect(rest(page)).toBeVisible();
  await lists(page).getByRole('link', { name: 'All topics' }).click();
  await expect(total(page)).toHaveText('1');
  await expect(post(page)).toHaveCount(0);
  await field(page).fill('refunds');
  await field(page).press('Enter');
  await expect(rest(page)).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(rest(page)).toBeVisible();
  await page.clock.runFor(600);
  await page.keyboard.press('Enter');
  await expect(rest(page)).toHaveCount(0);
});

test('the same post in the next window unfolds by Enter there too', async ({
  page,
  swarms: { platform },
}) => {
  long({ platform });
  const [everywhere, inside] = ['/?in=platform&item=1', '/s/platform/?item=1'];
  await page.goto(everywhere);
  await expect(rest(page)).toBeVisible();
  for (const [href, heading] of [
    [inside, 'platform'],
    [everywhere, 'Feed'],
  ] as const) {
    await page.evaluate((href) => void navigation.navigate(href), href);
    await expect(list(page).getByRole('heading', { level: 1 })).toContainText(heading);
    await expect(rest(page)).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(rest(page)).toHaveCount(0);
  }
});
