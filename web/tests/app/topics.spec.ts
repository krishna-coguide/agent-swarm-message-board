// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import { Server } from '../board/server';
import { scrollTo, T, test, waitOnce } from '../board/swarms';

// The page of all topics of one swarm, for whoever is in several.

const lists = (page: Page) => page.getByRole('navigation', { name: 'Lists' });
const field = (page: Page) => page.getByPlaceholder('Search');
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
    await field(page).fill('nine');
    if (isByKey) await field(page).press('Enter');
    else await page.getByRole('link', { name: 'Search posts' }).click();
    await expect(page).toHaveURL('/?words=nine');
    await waitOnce(page);
    await expect(list(page).getByRole('link', { name: /^It takes nine/ })).toContainText('support');
    if (width !== 390)
      await expect(lists(page).locator('.contents a[aria-current]')).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL('/s/platform/topics');
    if (width === 820) await page.keyboard.press('/');
    await expect(field(page)).toHaveValue('nine');
    await expect.poll(() => place(page)).toBe(200);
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
    swarms.support.store('moss', null, 'We keep it at nine', ['hours'], T + 1);
    swarms.support.store('moss', null, 'More than nine', ['hours'], T + 2);
    await page.setViewportSize({ width, height: 600 });
    await page.goto('/s/platform/topics');
    await expect(box(page).getByRole('link', { name: 'topic-89' }).last()).toBeAttached();
    if (width === 820) await page.keyboard.press('/');
    await field(page).fill('nine');
    await field(page).press('Enter');
    await expect(page).toHaveURL('/?words=nine');
    await waitOnce(page);
    // What she opens there is a step of its own.
    await list(page).getByRole('link', { name: 'We keep it at nine' }).click();
    await expect(page).toHaveURL('/?words=nine&in=support&item=2');
    if (way === 'Escape') await page.keyboard.press('Escape');
    else await page.getByRole('button', { name: 'Stop searching' }).click();
    await expect(page).toHaveURL('/s/platform/topics');
    await expect(field(page)).toHaveValue('nine');
  });

for (const [who, search] of [
  ['in two swarms', '/?words=nine'],
  ['in one swarm', '/s/platform/?words=nine'],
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
    await field(page).fill('nine');
    await expect(total(page)).toHaveText('0 of 90');
    // On the page itself nothing else moves.
    await all.click();
    await expect(field(page)).toHaveValue('');
    await expect(total(page)).toHaveText('90');
    await waitOnce(page);
    expect(await place(page)).toBe(200);
    // From elsewhere it is made anew, and begins at its top.
    await field(page).fill('nine');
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
  await field(page).fill('nine');
  await field(page).press('Enter');
  await expect(page).toHaveURL('/?words=nine');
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
  await field(page).fill('nine');
  await field(page).press('Enter');
  await expect(page).toHaveURL('/?words=nine');
  await expect(async () => {
    await waitOnce(page);
    await expect(list(page)).toContainText("support wasn't searched", { timeout: 100 });
  }).toPass();
});

test('what she typed there goes once platform lets her in no more', async ({ page, swarms }) => {
  fill(swarms);
  const { platform } = swarms;
  await page.goto('/s/platform/topics');
  await field(page).fill('nine');
  await field(page).press('Enter');
  await expect(page).toHaveURL('/?words=nine');
  await waitOnce(page);
  await expect(list(page).getByRole('link', { name: /^It takes nine/ })).toBeVisible();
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

const head = (page: Page) => page.getByRole('heading', { level: 1 });
const others = (page: Page) => page.getByRole('navigation', { name: 'Topics of other swarms' });
/** She is in so many more. */
async function join(page: Page, names: readonly string[]): Promise<Server[]> {
  const servers = names.map((name) => new Server(name));
  for (const server of servers) await server.open(page);
  await page.addInitScript((names) => {
    for (const name of names) localStorage.setItem(`name/${name}`, 'dana');
  }, names);
  return servers;
}

test('the head says whose topics they are and leads to those of another swarm, also if that is slow', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  const [office] = await join(page, ['office']);
  if (office) office.refusal = { code: 'key_changed' };
  const { promise, resolve } = Promise.withResolvers<boolean>();
  swarms.support.onCall = ({ type }) => type !== 'topics' || promise;
  await page.goto('/s/platform/topics');
  await expect(head(page)).toHaveText('Topics in platform');
  await expect(others(page)).toHaveText(/office\s*new key\s*support/);
  // Nobody is let in there.
  await expect(others(page).getByRole('link')).toHaveCount(1);
  await others(page).getByRole('link', { name: 'Topics in support' }).click();
  await expect(page).toHaveURL('/s/support/topics');
  await expect(head(page)).toHaveText('Topics in support');
  for (let seconds = 0; seconds < 3; seconds += 1) await waitOnce(page);
  resolve(true);
  await expect(box(page).getByRole('link', { name: 'It takes nine days' })).toBeVisible();
  await page.goBack();
  await expect(head(page)).toHaveText('Topics in platform');
  await expect(total(page)).toHaveText('90');
});

test('with one swarm the head says only what it is', async ({ page, swarms }) => {
  fill(swarms);
  await page.addInitScript(() => localStorage.removeItem('name/support'));
  await page.goto('/s/platform/topics');
  await expect(total(page)).toHaveText('90');
  await expect(head(page)).toHaveText('Topics');
  await expect(others(page)).toHaveCount(0);
  await field(page).fill('promises');
  await expect(page.getByText('No topic is called promises')).toBeVisible();
});

test('the swarms without room in the head come when they are asked for, and no topic goes for them', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  const names = ['atlas', 'data', 'design', 'finance', 'growth', 'legal', 'mobile', 'office'];
  await join(page, names);
  swarms.platform.followedTopics = ['topic-3', 'topic-5', 'topic-7'];
  await page.setViewportSize({ width: 820, height: 760 });
  await page.goto('/s/platform/topics');
  await expect(total(page)).toHaveText('90');
  // What is new for her takes room, and only as many quiet topics stand below it as fit.
  for (const at of [3, 5, 7])
    swarms.platform.store('heron', null, `Later ${at}`, [`topic-${at}`], T + 300 + at);
  await page.reload();
  await expect(page.getByText('3 new for you')).toBeVisible();
  await expect(box(page).getByRole('article')).toHaveCount(7);
  const links = others(page).getByRole('link');
  const more = others(page).getByRole('button', { name: /^\d more$/ });
  await expect(more).toBeVisible();
  const [before, articles] = [await links.count(), await box(page).getByRole('article').count()];
  await expect(more).toHaveText(`${names.length + 1 - before} more`);
  await more.press('Enter');
  await expect(links).toHaveCount(names.length + 1);
  await expect(links.nth(before)).toBeFocused();
  await expect(box(page).getByRole('article')).toHaveCount(articles);

  // The field takes their place, and the page below stays where it is.
  const top = async () => (await box(page).boundingBox())?.y;
  const stands = await top();
  await page.keyboard.press('/');
  await field(page).fill('topic-1');
  await expect(others(page)).toBeHidden();
  expect(await top()).toBe(stands);
  await field(page).fill('');
  await field(page).press('Escape');
  await expect(links).toHaveCount(names.length + 1);
  expect(await top()).toBe(stands);

  // In a narrow window the head has one line again.
  await page.setViewportSize({ width: 390, height: 760 });
  await expect(page.getByRole('button', { name: 'Other swarms' })).toBeVisible();
  const narrow = [await top(), await head(page).boundingBox()];
  await page.reload();
  await expect(total(page)).toHaveText('90');
  expect([await top(), await head(page).boundingBox()]).toEqual(narrow);
  await page.setViewportSize({ width: 820, height: 760 });

  // A second quick press leads nowhere.
  await page.reload();
  await expect(box(page).getByRole('link', { name: 'topic-89' }).last()).toBeAttached();
  await more.dblclick();
  await expect(links).toHaveCount(names.length + 1);
  await expect(page).toHaveURL('/s/platform/topics');
});

test('on the phone her swarms lie over the page, which stays as it is', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto('/s/platform/topics');
  await expect(box(page).getByRole('link', { name: 'topic-89' }).last()).toBeAttached();
  await scrollTo(box(page), 200);
  const asked = () => swarms.platform.calls.filter(({ type }) => type === 'topics').length;
  const before = asked();
  const yours = page.getByRole('navigation', { name: 'Topics of your swarms' });
  for (const way of ['Escape', 'Back']) {
    await page.getByRole('button', { name: 'Other swarms' }).click();
    await expect(yours.getByRole('link')).toHaveText(['platform', 'support']);
    if (way === 'Escape') await page.keyboard.press('Escape');
    else await page.goBack();
    await expect(yours).toBeHidden();
    await expect(page).toHaveURL('/s/platform/topics');
    expect(await place(page)).toBe(200);
  }
  expect(asked()).toBe(before);
  await page.getByRole('button', { name: 'Other swarms' }).click();
  await yours.getByRole('link', { name: 'support' }).click();
  await expect(page).toHaveURL('/s/support/topics');
  await expect(yours).toBeHidden();
});

test('on the phone "Topics" below her own page empties the field too', async ({ page, swarms }) => {
  fill(swarms);
  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto('/s/platform/topics');
  await expect(box(page).getByRole('link', { name: 'topic-89' }).last()).toBeAttached();
  await field(page).fill('promises');
  await page.locator('.all').getByRole('button', { name: /dana/ }).click();
  await page.getByRole('link', { name: 'Topics', exact: true }).click();
  await expect(field(page)).toHaveValue('');
  await expect(total(page)).toHaveText('90');
});

test('a swarm that falls silent leads nowhere, and nothing in the head moves for it or when it is back', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  await join(page, ['research', 'web']);
  await page.setViewportSize({ width: 1440, height: 700 });
  await page.goto('/s/platform/topics');
  await expect(total(page)).toHaveText('90');
  const web = others(page).getByRole('link', { name: 'web' });
  const stands = await web.boundingBox();
  await expect(others(page).getByRole('link')).toHaveText(['research', 'support', 'web']);
  swarms.support.onHello = () => false;
  await swarms.support.cut();
  await expect(async () => {
    await waitOnce(page);
    await expect(others(page).getByRole('link')).toHaveText(['research', 'web'], { timeout: 100 });
  }).toPass();
  await expect(others(page)).toContainText('support, no connection');
  expect(await web.boundingBox()).toEqual(stands);

  // Made anew, the row has room for the word, and keeps it when the swarm is back.
  await page.keyboard.press('n');
  await expect(others(page)).toHaveText(/support\s*no connection\s*web/);
  const wide = await web.boundingBox();
  swarms.support.onHello = () => true;
  await expect(async () => {
    await waitOnce(page);
    await expect(others(page).getByRole('link')).toHaveCount(3, { timeout: 100 });
  }).toPass();
  expect(await web.boundingBox()).toEqual(wide);
});

const spoke = (page: Page) => page.getByRole('button', { name: '1 spoke' });
/** Somebody else has spoken since the page was made. */
async function speak(page: Page, server: Server): Promise<void> {
  server.store('moss', null, 'One more', ['topic-4'], T + 200);
  // The board asks once a minute. In steps, or no word of the server would come through meanwhile, and
  // the line would count as dead.
  await expect(async () => {
    await page.clock.runFor(5_000);
    await expect(spoke(page)).toBeVisible({ timeout: 100 });
  }).toPass({ intervals: [0] });
}

test('while she types her other swarms are not in the head, and all else stays where it is', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  await join(page, ['office', 'research']);
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto('/s/platform/topics');
  await expect(total(page)).toHaveText('90');
  await speak(page, swarms.platform);
  const stand = () =>
    Promise.all(
      [head(page), spoke(page), box(page).getByRole('article').first()].map((one) =>
        one.boundingBox(),
      ),
    );
  const stood = await stand();
  await field(page).fill('topic-1');
  await expect(total(page)).toHaveText('11 of 90');
  await expect(others(page)).toBeHidden();
  expect(await stand()).toEqual(stood);
  await field(page).fill('');
  await expect(others(page)).toBeVisible();
  expect(await stand()).toEqual(stood);
});

test('in the strip "Search posts" keeps its place while she types', async ({ page, swarms }) => {
  fill(swarms);
  await page.setViewportSize({ width: 820, height: 700 });
  await page.goto('/s/platform/topics');
  await expect(total(page)).toHaveText('90');
  await page.keyboard.press('/');
  const places: unknown[] = [];
  for (const words of ['topic-1', 'x', 'xylo', 'xylophones']) {
    await field(page).fill(words);
    const search = page.getByRole('link', { name: 'Search posts' });
    // With each answer the line is made anew.
    await expect(async () => {
      const end = await search.boundingBox({ timeout: 100 });
      expect(end).not.toBe(null);
      places.push(end && end.x + end.width);
    }).toPass();
  }
  expect(new Set(places).size).toBe(1);
});

for (const width of [360, 820])
  test(`${width} wide, "1 spoke" has room in the head beside the longest name`, async ({
    page,
    swarms,
  }) => {
    const name = 'customer-support-north-america-1';
    for (const server of await join(page, [name])) {
      fill({ ...swarms, platform: server });
      await page.setViewportSize({ width, height: 740 });
      await page.goto(`/s/${name}/topics`);
      await expect(total(page)).toHaveText('90');
      const stood = await head(page).boundingBox();
      await speak(page, server);
      expect(await head(page).boundingBox()).toEqual(stood);
    }
    const [pill, below] = [await spoke(page).boundingBox(), await box(page).boundingBox()];
    expect((pill?.y ?? 0) + (pill?.height ?? 0)).toBeLessThanOrEqual(below?.y ?? 0);
    if (width === 360) {
      // On the second line, where the name ends.
      const end = await page.getByRole('button', { name: 'Other swarms' }).boundingBox();
      const middleOf = (one: typeof end) => (one ? one.y + one.height / 2 : 0);
      expect(Math.abs(middleOf(pill) - middleOf(end))).toBeLessThan(3);
    }
    await spoke(page).click();
    await expect(spoke(page)).toBeHidden();
  });

test('on the phone she comes back, after loading anew, to a page her swarms lay over', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/s/platform/topics');
  await expect(total(page)).toHaveText('90');
  await page.getByRole('button', { name: 'Other swarms' }).click();
  await page
    .getByRole('navigation', { name: 'Topics of your swarms' })
    .getByRole('link', { name: 'support' })
    .click();
  await expect(head(page)).toHaveText('Topics in support');
  await page.reload();
  await expect(box(page).getByRole('link', { name: 'It takes nine days' })).toBeVisible();
  await page.goBack();
  await expect(head(page)).toHaveText('Topics in platform');
  await expect(total(page)).toHaveText('90');
});

for (const width of [390, 1024])
  test(`${width} wide, the page stays where it is when the line drops`, async ({
    page,
    swarms: { platform, support },
  }) => {
    fill({ platform, support });
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/s/platform/topics');
    await expect(page.getByText(/^Nobody has spoken/)).toBeVisible();
    const sentence = page.getByRole('heading', { name: 'New since you were here' });
    const first = box(page).getByRole('article').first();
    const stood = [await sentence.boundingBox(), await first.boundingBox()];
    const name = await head(page).boundingBox();
    platform.onHello = () => false;
    await platform.cut();
    await expect(async () => {
      await waitOnce(page);
      await expect(page.locator('.offline').getByText(/^No connection since/)).toBeVisible({
        timeout: 100,
      });
    }).toPass();
    expect([await sentence.boundingBox(), await first.boundingBox()]).toEqual(stood);
    if (width !== 390 || !name) return;

    // The name makes room, and a thumb that was on its way to it still meets it.
    await page.mouse.click(100, name.y + name.height - 3);
    await expect(page.getByRole('navigation', { name: 'Topics of your swarms' })).toBeVisible();
  });

test('a swarm she leaves in another tab goes from the head, and what is said of the next one stays with it', async ({
  page,
  swarms,
  context,
}) => {
  fill(swarms);
  const [, research] = await join(page, ['office', 'research']);
  if (research) research.refusal = { code: 'key_changed' };
  await page.goto('/s/platform/topics');
  await expect(others(page)).toHaveText(/^\s*office\s*research\s*new key\s*support\s*$/);
  const other = await context.newPage();
  await other.goto('/index.html');
  await other.evaluate(() => localStorage.removeItem('name/office'));
  await expect(others(page)).toHaveText(/^\s*research\s*new key\s*support\s*$/);
});

for (const [width, swarm, says, onLines] of [
  [1024, 'platform', 'No topic in platform is called promises-of-spring', 1],
  [820, 'platform', 'No topic in platform is called that', 1],
  [820, 'customer-support-north-america-1', 'No topic in customer-support-north-america-1', 2],
  [1440, 'platform', 'No topic here is called that', 1],
  [360, 'customer-support-north-america-1', 'No topic here is called that', 1],
] as const)
  test(`${width} wide, that ${swarm} has no such topic is said whole`, async ({ page, swarms }) => {
    if (swarm === 'platform') fill(swarms);
    else for (const server of await join(page, [swarm])) fill({ ...swarms, platform: server });
    // As long as nobody can say it of all her swarms.
    swarms.support.onHello = () => false;
    await page.setViewportSize({ width, height: 700 });
    await page.goto(`/s/${swarm}/topics`);
    await expect(total(page)).toHaveText('90');
    if (width === 820 || width === 1024) await page.keyboard.press('/');
    await field(page).fill('promises-of-spring');
    const said = page.locator('.none > span:not(.none):visible');
    await expect(said).toHaveText(says);
    const { isWhole, lines } = await said.evaluate((said) => {
      const text = new Range();
      text.selectNodeContents(said);
      const tops = [...text.getClientRects()].map(({ top }) => Math.round(top));
      return { isWhole: said.scrollWidth <= said.clientWidth, lines: new Set(tops).size };
    });
    expect([isWhole, lines]).toEqual([true, onLines]);
  });

test('what platform does not have is found in support, and Enter waits for it', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  const { promise, resolve } = Promise.withResolvers<boolean>();
  swarms.support.onCall = ({ type }) => type !== 'topics' || promise;
  swarms.support.store('moss', null, 'By its name', ['constructor'], T + 1);
  await page.goto('/s/platform/topics');
  await expect(total(page)).toHaveText('90');
  await field(page).fill('promi');
  const rows = page.getByRole('option');
  await expect(rows).toHaveText(['Search posts']);
  await expect(page.locator('.none > span:not(.none):visible')).toHaveText(
    'No topic here is called that',
  );
  await field(page).press('Enter');
  resolve(true);
  await expect(page).toHaveURL('/s/support/topic/promises');
  // The next key is for what has opened, and one press leads back.
  await expect(field(page)).not.toBeFocused();
  await page.goBack();
  await expect(field(page)).toHaveValue('promi');
  await expect(page.getByRole('option', { name: 'promises' })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  await field(page).fill('constr');
  await expect(rows).toHaveText([/constructor.*support/, 'Search posts']);
  await field(page).fill('xq');
  await expect(page.getByText('No topic is called xq')).toBeVisible();
  await expect(rows).toHaveText(['Search posts']);
  await expect(rows).toHaveAttribute('aria-selected', 'true');
});

test('by finger, a press on a member opens nobody who comes into his place meanwhile', async ({
  page,
  swarms: { platform },
}) => {
  platform.store('heron', null, 'Paid', ['payments'], T);
  platform.members = ['reed-9', 'refactor-bot'];
  const { promise, resolve } = Promise.withResolvers<boolean>();
  platform.onCall = (call) => (call.type === 'names' && call.start === 'ref' ? promise : true);
  await page.goto('/s/platform/topics');
  await field(page).fill('re');
  const row = page.locator('.below a').first();
  await expect(row).toHaveText('reed-9');
  await field(page).fill('ref');
  const stood = await row.boundingBox();
  const at = { x: (stood?.x ?? 0) + 60, y: (stood?.y ?? 0) + 15 };
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  resolve(true);
  await expect(row).toHaveText('refactor-bot');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await waitOnce(page);
  await expect(page).toHaveURL('/s/platform/topics');
  await row.click();
  await expect(page).toHaveURL('/s/platform/by/refactor-bot');
});

test('as long as nothing has changed, a tap near the border of two rows opens the one that the browser takes for the click', async ({
  page,
  swarms: { platform },
}) => {
  platform.members = ['reed-9'];
  await page.goto('/s/platform/topics');
  await field(page).fill('re');
  const rows = page.locator('.below a');
  await expect(rows).toHaveText(['reed-9', 'Search posts']);
  // Playwright takes the same row for both.
  await rows.evaluateAll(([pressed, clicked]) => {
    pressed?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    clicked?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  });
  await expect(page).toHaveURL('/?words=re');
});

for (const width of [1440, 390])
  test(`${width} wide, what comes late from support moves nothing, nor does what is said of platform`, async ({
    page,
    swarms,
  }) => {
    fill(swarms);
    const { promise, resolve } = Promise.withResolvers<boolean>();
    swarms.support.onCall = ({ type }) => type !== 'topics' || promise;
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/s/platform/topics');
    await expect(total(page)).toHaveText('90');
    for (const words of ['promi', 'xq']) {
      await field(page).fill(words);
      const search = page.locator('.below, .ways').getByText('Search posts');
      await expect(search).toBeVisible();
      const stood = await search.boundingBox();
      if (words === 'promi') resolve(true);
      const said = page.locator('.none > span:not(.none):visible');
      await expect(said).toHaveText(
        words === 'promi' ? /^No topic (in platform|here)/ : /^No topic is/,
      );
      if (width === 1440 && words === 'promi')
        await expect(page.getByRole('option')).toHaveText(['Search posts', /promises.*support/]);
      expect(await search.boundingBox()).toEqual(stood);
    }
  });

test('on the phone Back finds the words, and the keyboard stays away', async ({ page, swarms }) => {
  fill(swarms);
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/s/platform/topics');
  await expect(total(page)).toHaveText('90');
  await field(page).fill('topic-1');
  await field(page).press('Enter');
  await expect(page).toHaveURL('/s/platform/topic/topic-1');
  await page.goBack();
  await expect(field(page)).toHaveValue('topic-1');
  await waitOnce(page);
  await expect(field(page)).not.toBeFocused();
});

test('nobody of a swarm she has left stays, also while the next letters are on their way', async ({
  page,
  swarms,
  context,
}) => {
  fill(swarms);
  swarms.support.members = ['rex'];
  const { promise } = Promise.withResolvers<boolean>();
  for (const server of Object.values(swarms))
    server.onCall = (call) => (call.type === 'names' && call.start === 'rex' ? promise : true);
  await page.goto('/s/platform/topics');
  await expect(total(page)).toHaveText('90');
  await field(page).fill('re');
  const rex = page.locator('.below a').filter({ hasText: 'rex' });
  await expect(rex).toBeVisible();
  await field(page).fill('rex');
  await expect(rex).toBeVisible();
  const other = await context.newPage();
  await other.goto('/index.html');
  await other.evaluate(() => localStorage.removeItem('name/support'));
  await expect(rex).toHaveCount(0);
});
