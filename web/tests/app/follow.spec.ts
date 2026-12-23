// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { chromium, expect, firefox, type Page, test, webkit } from '@playwright/test';
import { Server } from '../board/server';

test('what is said to her comes before what is said on posts she follows', async ({ page }) => {
  const server = new Server();
  server.store('heron', null, 'Backups');
  server.store('heron', null, 'Refunds');
  server.store('heron', null, 'Night shift');
  server.following = [1, 2];
  server.store('pip', 3, '@dana can you look?');
  server.store('wren-2', 1, 'It holds.');
  server.store('wren-2', 2, 'Nine days.');
  await server.open(page);
  await page.goto('/s/atlas/');
  const rows = page.locator('.rows a');
  await expect(rows.nth(0)).toContainText('@dana can you look?');
  await expect(rows.nth(1)).toContainText('Nine days.');
  await expect(rows.nth(2)).toContainText('It holds.');
  await page.getByRole('link', { name: 'Inbox' }).first().click();
  await expect(rows.nth(0)).toContainText('Nine days.');
  await expect(rows.nth(2)).toContainText('@dana can you look?');
});

test('the row of a followed post opens the post, with all that is new in one light', async ({
  page,
}) => {
  const server = new Server();
  server.store('heron', null, 'Backups');
  server.following = [1];
  server.store('pip', 1, 'It holds.');
  server.store('wren-2', 1, 'Nine days.');
  await server.open(page);
  await page.goto('/s/atlas/inbox');
  await page.locator('.rows a').click();
  await expect(page.locator('[data-comment="2"].wide')).toBeVisible();
  await expect(page.locator('[data-comment="3"].wide')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Following this post' })).toBeVisible();
});

/** Under the post that she follows are sixty comments, and then `fresh` new ones. */
async function openInbox(page: Page, fresh: number): Promise<Server> {
  const server = new Server();
  server.most = 20;
  server.store('heron', null, 'Backups');
  server.store('heron', null, 'Refunds');
  server.following = [1];
  for (let old = 1; old <= 60; old += 1) server.store('heron', 1, `Old ${old}`);
  // What is new to a new browser begins at her own last word.
  server.store('dana', 2, 'Nine days.');
  for (let count = 1; count <= fresh; count += 1) server.store('pip', 1, `New ${count}`);
  await server.open(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/s/atlas/inbox');
  return server;
}

const lit = (page: Page) => page.locator('article.wide');

/** By then the browser has said what is in sight. */
const sightTold = (page: Page) =>
  page.evaluate(() => new Promise((done) => new IntersectionObserver(done).observe(document.body)));

for (const count of [3, 30])
  test(`behind sixty earlier comments she stands at the first of ${count} new ones`, async ({
    page,
  }) => {
    await openInbox(page, count);
    await page.locator('.rows a').click();
    await expect(lit(page)).toHaveCount(count);
    await expect(lit(page).first()).toBeInViewport();
    await expect(page.getByText('New 1', { exact: true })).toBeInViewport();
    await expect(page.getByText('Old 60', { exact: true })).toBeInViewport();
    // The row she has opened is that of the last one, also where that is still out of sight.
    await expect(page).toHaveTitle('Qualm');
  });

test('what came while she was away is let in, also if comments further up are still unread', async ({
  page,
}) => {
  const server = await openInbox(page, 3);
  await page.locator('.rows a').click();
  await expect(lit(page)).toHaveCount(3);
  await expect(page.getByText('Old 30', { exact: true })).toHaveCount(0);
  await page.goBack();
  server.store('pip', 1, 'Later 1');
  server.store('pip', 1, 'Later 2');
  await page.getByRole('button', { name: '1 new' }).click();
  await page.getByRole('link', { name: /^Later 2/ }).click();
  await expect(lit(page).filter({ hasText: 'Later 1' })).toBeInViewport();
  await expect(lit(page).filter({ hasText: 'Later 2' })).toBeInViewport();
  await expect(page.getByText('Old 30', { exact: true })).toHaveCount(0);
});

for (const place of ['following', 'inbox'])
  test(`beside ${place} a call that has come in a talk she follows counts until it is in sight`, async ({
    page,
  }) => {
    const server = await openInbox(page, 1);
    await expect(page).toHaveTitle('(1) Qualm');
    await page.goto(`/s/atlas/${place}`);
    await expect(page.getByRole('link', { name: /^New 1/ })).toBeVisible();
    for (let count = 2; count <= 5; count += 1) server.store('pip', 1, 'It holds.\n\n'.repeat(20));
    const call = server.store('pip', 1, '@dana, please decide');
    call.mentions = ['dana'];
    server.store('moss', null, '@dana, and this');
    // Only once the talk is known up to there are these two all that is new.
    await expect(page).toHaveTitle('(2) Qualm');
    // It waits in the list, so she comes by its address.
    await page.evaluate(
      (to) => void navigation.navigate(to),
      `/s/atlas/${place}?item=${call.item}`,
    );
    const shown = page.locator(`[data-comment="${call.item}"]`);
    await expect(shown.locator('.markdown > :not(.first)')).toBeAttached();
    await expect(lit(page).first()).toBeInViewport();
    await sightTold(page);
    await expect(shown).not.toBeInViewport();
    await expect(page).toHaveTitle('(2) Qualm');
    await shown.scrollIntoViewIfNeeded();
    await expect(page).toHaveTitle('(1) Qualm');
  });

/** The texts of the comments wait while `holdsTexts` is set. That of the post does not: without it
 * nothing below it is to be seen. */
const letsHoldTexts = (page: Page) =>
  page.addInitScript(() => {
    const held: (() => void)[] = [];
    const { postMessage } = Worker.prototype;
    Worker.prototype.postMessage = function (this: Worker, question: { body: string }) {
      const ask = () => postMessage.call(this, question);
      if (window.holdsTexts && question.body !== 'Backups') held.push(ask);
      else ask();
    };
    window.letTextsCome = (count = Infinity) => {
      window.holdsTexts = count < Infinity;
      for (const ask of held.splice(0, count)) ask();
    };
  });

for (const kind of [chromium, firefox, webkit])
  test(`in ${kind.name()} whoever reads on with 'later' keeps her place while the texts come`, async ({
    baseURL,
  }) => {
    const browser = await kind.launch();
    const page = await browser.newPage({ baseURL });
    await letsHoldTexts(page);
    const server = new Server();
    server.store('heron', null, 'Backups');
    // With many short paragraphs WebKit does not go wrong.
    const text = `${'It holds. '.repeat(130)}\n\n${'Nine days. '.repeat(80)}`;
    for (let count = 1; count <= 60; count += 1) server.store('pip', 1, text);
    server.most = 20;
    await server.open(page);
    await page.goto('/s/atlas/');
    await page.evaluate(() => (window.holdsTexts = true));
    await page.getByRole('link', { name: /Backups/ }).click();
    const later = page.getByRole('button', { name: '40 later' });
    await expect(later).toBeAttached();
    await page.keyboard.press('End');
    await later.click();
    const next = page.locator('[data-comment="22"]');
    await expect(next).toBeInViewport();
    // In each frame until all are there, and in the one after that.
    const places = await next.evaluate(async (comment) => {
      const places = new Set<number>();
      window.letTextsCome();
      for (let isLast = false; !isLast;) {
        isLast = !document.querySelector('.comments :is(.first, .markdown:empty)');
        await new Promise(requestAnimationFrame);
        places.add(Math.round(comment.getBoundingClientRect().top));
      }
      return [...places];
    });
    expect(places).toHaveLength(1);
    await browser.close();
  });

test('nothing goes on to the end of a post that she has left before its texts are drawn', async ({
  page,
}) => {
  const warnings: string[] = [];
  page.on('console', (message) => {
    if (message.text().includes('svelte.dev/e/')) warnings.push(message.text());
  });
  await letsHoldTexts(page);
  const server = new Server();
  server.store('heron', null, 'Backups');
  for (let count = 1; count <= 9; count += 1) server.store('pip', 1, 'It holds.\n\n'.repeat(4));
  server.store('heron', null, 'Refunds');
  await server.open(page);
  await page.clock.install();
  await page.goto('/s/atlas/');
  await page.evaluate(() => (window.holdsTexts = true));
  await page.getByRole('link', { name: /Backups/ }).click();
  await expect(page.locator('[data-comment="10"]')).toBeAttached();
  await page.getByRole('textbox', { name: /^Reply/ }).fill('I look at it.');
  await page.keyboard.press('Control+Enter');
  await expect.poll(() => server.items.length).toBe(12);

  await page.getByRole('link', { name: /Refunds/ }).click();
  await expect(page.locator('.post h1')).toHaveText('Refunds');
  // The watcher hears of it at once, and after ten seconds nobody waits for the texts any longer.
  await sightTold(page);
  await page.clock.runFor(11_000);
  expect(warnings).toEqual([]);
});

test('what she sends before the text of a linked comment is drawn stays in sight with it', async ({
  page,
}) => {
  await letsHoldTexts(page);
  await page.addInitScript(() => (window.holdsTexts = true));
  const server = new Server();
  server.store('heron', null, 'Backups');
  server.store('pip', 1, 'It holds. '.repeat(400));
  server.takesNothing = { code: 'over_limit', limit: 'items', seconds: 840 };
  await server.open(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/s/atlas/?item=2');
  await page.getByRole('textbox', { name: /^Reply/ }).fill('I look at it.');
  await page.keyboard.press('Control+Enter');
  await expect(page.getByText(/^Waits until/)).toBeAttached();
  await page.evaluate(() => window.letTextsCome());
  await expect(page.locator('.post .trying')).toHaveCount(0);
  await sightTold(page);
  // They stand below the line that says so.
  await expect(page.locator('.comments').getByText('I look at it.')).toBeInViewport({ ratio: 1 });
});

test('her refused reply stays where the page has opened at it when the texts above it come', async ({
  page,
}) => {
  await letsHoldTexts(page);
  const server = new Server();
  server.store('heron', null, 'Backups');
  for (let count = 1; count <= 40; count += 1) server.store('pip', 1, `Night ${count}`);
  server.takesNothing = { code: 'not_found' };
  await server.open(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/s/atlas/?item=1');
  await page.getByRole('textbox', { name: /^Reply/ }).fill('I look at it.');
  await page.keyboard.press('Control+Enter');
  const throwAway = page.getByRole('button', { name: 'Throw it away' });
  await expect(throwAway).toBeInViewport();
  await page.goto('/s/atlas/');
  await page.addInitScript(() => (window.holdsTexts = true));
  await page.goto('/s/atlas/?item=1#yours');
  await expect(page.getByRole('button', { name: 'Follow this post' })).toBeAttached();
  await sightTold(page);
  const place = await throwAway.boundingBox();
  await page.evaluate(() => window.letTextsCome());
  await expect(page.locator('.comments').locator('.first, .markdown:empty')).toHaveCount(0);
  await sightTold(page);
  expect(await throwAway.boundingBox()).toEqual(place);
});

test('a linked comment stands at its beginning, also if the page gets lower while it opens', async ({
  page,
}) => {
  await letsHoldTexts(page);
  await page.addInitScript(() => (window.holdsTexts = true));
  const server = new Server();
  server.store('heron', null, 'Refunds');
  server.store('pip', 1, 'It holds. '.repeat(400));
  await server.open(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/s/atlas/?item=2');
  await expect(page.locator('[data-comment="2"]')).toBeAttached();
  await sightTold(page);
  // Hers is read first, and the text of the post only then.
  await page.evaluate(() => window.letTextsCome(1));
  await expect(page.locator('[data-comment="2"] .markdown > :not(.first)')).toBeAttached();
  await page.setViewportSize({ width: 390, height: 700 });
  await sightTold(page);
  await page.evaluate(() => window.letTextsCome());
  await expect(page.locator('.post .trying')).toHaveCount(0);
  await sightTold(page);
  const [box, comment] = await Promise.all([
    page.locator('.post .scroll').boundingBox(),
    page.locator('[data-comment="2"]').boundingBox(),
  ]);
  expect(comment?.y).toBeGreaterThanOrEqual(box?.y ?? Infinity);
});

test('what is new on a post she follows is read only once its text is there', async ({ page }) => {
  await letsHoldTexts(page);
  const server = new Server();
  server.store('heron', null, 'Backups');
  server.following = [1];
  server.store('pip', 1, 'It holds.');
  server.store('wren-2', 1, 'Nine days.');
  await server.open(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/s/atlas/inbox');
  const row = page.locator('.rows a');
  await expect(row).toContainText('Nine days.');
  await page.evaluate(() => (window.holdsTexts = true));
  await row.click();
  await expect(lit(page)).toHaveCount(2);
  await expect(lit(page).last()).toBeInViewport();
  await sightTold(page);
  await page.goBack();
  await row.click();
  await expect(lit(page)).toHaveCount(2);
  await page.evaluate(() => window.letTextsCome());
  await expect(lit(page).getByText('Nine days.')).toBeVisible();
  await sightTold(page);
  await page.goBack();
  await row.click();
  await expect(page.locator('[data-comment="3"]')).toBeVisible();
  await expect(lit(page)).toHaveCount(0);
});

test('of thirty new ones only those that she could see are read', async ({ page }) => {
  await openInbox(page, 30);
  const row = page.getByRole('link', { name: /^New 30/ });
  await row.click();
  await expect(page.getByText('New 1', { exact: true })).toBeInViewport();
  await sightTold(page);
  await page.goBack();
  await row.click();
  await expect(page.getByText('New 30', { exact: true })).toBeAttached();
  await expect(lit(page).first()).toBeInViewport();
  const left = await lit(page).count();
  expect(left).toBeGreaterThan(10);
  expect(left).toBeLessThan(30);
});

/** The browser scrolls with it, as with hers. `ways` are down the glass from where it was put. It stays
 * there: lifted, the talk would glide on. */
async function touch(page: Page, ...ways: number[]): Promise<void> {
  const box = await page.locator('.post .scroll').boundingBox();
  if (!box) throw new Error('No open post.');
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const glass = await page.context().newCDPSession(page);
  await glass.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await glass.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (const way of ways) {
    const touchPoints = [{ x, y: y + way }];
    await glass.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints });
  }
}

for (const [way, goesUp] of [
  ['PageUp', true],
  ['Home', true],
  ['the wheel', true],
  ['a finger', true],
  // The end is where she wants to go.
  ['PageDown', false],
  ['a finger that trembles on its way there', false],
] as const)
  test(`'Show it' is at her own words at once, and ${way} by then ${goesUp ? 'leaves her where she goes' : 'keeps her there'}`, async ({
    page,
  }) => {
    await letsHoldTexts(page);
    const server = new Server();
    server.store('heron', null, 'Backups');
    for (let count = 1; count <= 60; count += 1) server.store('pip', 1, 'It holds.\n\n'.repeat(4));
    const { item: another } = server.store('heron', null, 'Refunds');
    server.takesNothing = { code: 'over_limit', limit: 'items', seconds: 840 };
    await server.open(page);
    await page.goto('/s/atlas/?item=1');
    await page.getByRole('textbox', { name: /^Reply/ }).fill('I look at it.');
    await page.keyboard.press('Control+Enter');
    await expect(page.getByText(/^Waits until/)).toBeVisible();
    await page.goto(`/s/atlas/?item=${another}`);
    // It is read before the others, and held it would hold them all.
    await expect(page.locator('.post .markdown > :not(.first)')).toHaveText('Refunds');
    await page.evaluate(() => (window.holdsTexts = true));
    await page.getByRole('link', { name: 'Show it' }).click();

    const hers = page.getByRole('article', { name: /not posted yet/ });
    // In the second frame in which she is there. On the way it would not be in sight yet.
    const isInSight = await hers.evaluate(async (row) => {
      for (let frame = 1; frame <= 2; frame += 1) await new Promise(requestAnimationFrame);
      const box = row.closest('.scroll')?.getBoundingClientRect();
      return box !== undefined && row.getBoundingClientRect().bottom <= box.bottom;
    });
    expect(isInSight).toBe(true);
    if (way === 'the wheel') {
      await page.locator('.post .scroll').hover();
      await page.mouse.wheel(0, -900);
    } else if (way === 'a finger') await touch(page, 100, 250);
    else if (way === 'a finger that trembles on its way there') await touch(page, -60, -120, -114);
    else await page.keyboard.press(way);
    if (goesUp) await expect(hers).not.toBeInViewport();
    await page.evaluate(() => window.letTextsCome());
    await expect(page.locator('.comments').locator('.first, .markdown:empty')).toHaveCount(0);
    if (goesUp) await expect(hers).not.toBeInViewport();
    else await expect(hers).toBeInViewport({ ratio: 1 });
  });
