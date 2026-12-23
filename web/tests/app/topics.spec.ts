// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Locator, type Page } from '@playwright/test';
import examples from '../../../crates/wire/examples.json' with { type: 'json' };
import { Server, settled } from '../board/server';
import { scrollTo, T, test, waitOnce } from '../board/swarms';
import { later } from '../press';

// The page of all topics of one swarm, for whoever is in several.

const lists = (page: Page) => page.getByRole('navigation', { name: 'Lists' });
const field = (page: Page) => page.getByPlaceholder('Search');
const list = (page: Page) => page.locator('section.list');
const box = (page: Page) => page.getByRole('region', { name: 'Topics' }).locator('.box');
const total = (page: Page) => page.locator('.all .total');
const place = (page: Page) => box(page).evaluate((box) => box.scrollTop);
/** Whom platform has for these letters is in the page, perhaps since the first of them. From then on the
 * others have their time. */
async function saysNames(page: Page, { platform }: { platform: Server }, letters: string) {
  const isAsked = () =>
    platform.calls.some((call) => call.type === 'names' && letters.startsWith(call.start));
  await expect.poll(isAsked).toBe(true);
  await settled(page, platform);
}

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
    await expect(page).toHaveURL('/s/platform/search?words=nine');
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
  [820, 'Escape'],
  [820, 'the cross'],
  [390, 'Escape'],
] as const)
  for (const count of ['one swarm', 'three swarms'])
    test(`${width} wide, in ${count}, ${way} leads out of a search typed in the topics back to them`, async ({
      page,
      swarms,
    }) => {
      fill(swarms);
      swarms.platform.store('moss', null, 'We keep it at nine', ['hours'], T + 1);
      swarms.platform.store('moss', null, 'More than nine', ['hours'], T + 2);
      if (count === 'one swarm')
        await page.addInitScript(() => localStorage.removeItem('name/support'));
      const all = Object.values(swarms);
      if (count === 'three swarms') all.push(...(await join(page, ['ops'])));
      await page.setViewportSize({ width, height: 600 });
      await page.goto('/s/platform/topics');
      await expect(box(page).getByRole('link', { name: 'topic-89' }).last()).toBeAttached();
      if (width === 820) await page.keyboard.press('/');
      await field(page).fill('nine');
      const search = `/s/platform/${count === 'one swarm' ? '' : 'search'}?words=nine`;
      const leave = async () => {
        if (way === 'Escape') await page.keyboard.press('Escape');
        else await page.getByRole('button', { name: 'Stop searching' }).click();
        await expect(page).toHaveURL('/s/platform/topics');
        await expect(total(page)).toHaveText(/^9\d$/);
      };
      await field(page).press('Enter');
      await expect(page).toHaveURL(search);
      await settled(page, ...all);
      await waitOnce(page);
      await leave();
      // What she opens there is a step of its own.
      await page.goBack();
      await expect(page).toHaveURL(search);
      await settled(page, ...all);
      await waitOnce(page);
      await list(page).getByRole('link', { name: 'We keep it at nine' }).click();
      await expect(page).not.toHaveURL(search);
      if (width === 390) {
        await page.keyboard.press('Escape');
        await expect(page).toHaveURL(search);
      }
      await leave();
    });

test('a search begun in the feed leads back to the feed, also after one from the topics', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  await page.goto('/s/platform/topics');
  await field(page).fill('nine');
  await field(page).press('Enter');
  await expect(page).toHaveURL('/s/platform/search?words=nine');
  await lists(page).getByRole('link', { name: 'platform', exact: true }).click();
  await expect(page).toHaveURL('/s/platform/');
  await field(page).fill('nine');
  await expect(page).toHaveURL('/s/platform/search?words=nine');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/s/platform/');
  await page.goto('/s/platform/search?words=nine');
  // Until platform has let her in the page hears no key.
  await expect(list(page).getByRole('link', { name: /^It takes nine/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/s/platform/');
});

for (const [who, search] of [
  ['in two swarms', '/s/platform/search?words=nine'],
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
  await expect(page).toHaveURL('/s/platform/search?words=nine');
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
  await expect(page).toHaveURL('/s/platform/search?words=nine');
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
  await expect(page).toHaveURL('/s/platform/search?words=nine');
  await waitOnce(page);
  await expect(list(page).getByRole('link', { name: /^It takes nine/ })).toBeVisible();
  platform.turnOut({ code: 'key_changed' });
  // She searched from there, so its door stands before it.
  await expect(list(page)).toHaveCount(0);
  await page.route('**/s/platform/return', (route) => {
    platform.refusal = null;
    const json = { type: 'welcome', swarm: 'platform', name: 'dana', takes_files: true };
    return route.fulfill({ json });
  });
  await page.getByLabel('The new key').fill(`qualm_key_${'9c'.repeat(32)}`);
  await page.getByLabel('The new key').press('Enter');
  await expect(async () => {
    await waitOnce(page);
    await expect(list(page).getByRole('link', { name: /^It takes nine/ })).toBeVisible({
      timeout: 100,
    });
  }).toPass();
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

test('a topic too old for the list is lit where it stands with something new', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  const { platform } = swarms;
  platform.store('heron', null, 'The first notes', ['release-notes'], T);
  platform.followedTopics = ['release-notes'];
  platform.oldTopics = ['release-notes'];
  await page.goto('/s/platform/topics');
  await expect(total(page)).toHaveText('91');
  platform.store('heron', null, 'The second notes', ['release-notes'], T + 300);
  await page.reload();
  const card = box(page).getByRole('article').filter({ hasText: 'The second notes' });
  await expect(card).toBeVisible();
  await page.keyboard.press('/');
  await field(page).fill('release');
  await expect(card.locator('.name')).toHaveClass(/hit/);
  await expect(card.locator('.name')).toHaveClass(/best/);
  await expect(card).not.toHaveClass(/silent/);
});

test('letters typed before the topics have come light the name once they are there', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  const { platform } = swarms;
  const { promise, resolve } = Promise.withResolvers<boolean>();
  platform.onCall = ({ type }) => type !== 'topics' || promise;
  await page.goto('/s/platform/topics');
  await expect(page.getByRole('status', { name: 'Loading' })).toBeVisible();
  await page.keyboard.press('/');
  await field(page).fill('topic-89');
  resolve(true);
  await expect(box(page).locator('.name.best')).toHaveText('topic-89');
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
    await later(page);
  }
  expect(asked()).toBe(before);
  await page.getByRole('button', { name: 'Other swarms' }).click();
  await yours.getByRole('link', { name: 'support' }).click();
  await expect(page).toHaveURL('/s/support/topics');
  await expect(yours).toBeHidden();
});

test.describe('by finger', () => {
  test.use({ viewport: { width: 390, height: 792 }, hasTouch: true });
  for (const [on, part] of [
    ['the name', (page: Page) => head(page)],
    ['the arrow', (page: Page) => page.getByRole('button', { name: 'Other swarms' })],
  ] as const)
    test(`a double tap on ${on} opens the list of her swarms, and leaves it open`, async ({
      page,
      swarms,
    }) => {
      fill(swarms);
      await page.goto('/s/platform/topics');
      await expect(total(page)).toHaveText('90');
      const place = await part(page).boundingBox();
      if (!place) throw new Error('It has no place.');
      const at = [place.x + place.width / 2, place.y + place.height / 2] as const;
      const yours = page.getByRole('navigation', { name: 'Topics of your swarms' });
      await page.touchscreen.tap(...at);
      await expect(yours).toBeVisible();
      await page.clock.runFor(180);
      await page.touchscreen.tap(...at);
      await page.clock.runFor(180);
      await expect(yours).toBeVisible();
      await later(page);
      await page.touchscreen.tap(...at);
      await expect(yours).toBeHidden();
    });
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
      await expect(page.getByText("can't be reached,")).toBeVisible({ timeout: 100 });
    }).toPass();
    expect([await sentence.boundingBox(), await first.boundingBox()]).toEqual(stood);
    expect(await head(page).boundingBox()).toEqual(name);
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

/** Every plain object has something by this name already. */
const INHERITED = 'constructor';

for (const when of ['from the start', 'while the page is open'])
  test(`a swarm called ${INHERITED}, there ${when}, stands in the head like any other`, async ({
    page,
    swarms,
    context,
  }) => {
    fill(swarms);
    const server = new Server(INHERITED);
    await server.open(page);
    const come = (page: Page) =>
      page.evaluate((name) => localStorage.setItem(`name/${name}`, 'dana'), INHERITED);
    await page.goto('/s/platform/topics');
    await expect(others(page)).toHaveText(/^\s*support\s*$/);
    if (when === 'from the start') {
      await come(page);
      await page.reload();
    } else {
      const other = await context.newPage();
      await other.goto('/index.html');
      await come(other);
    }
    await expect(others(page)).toHaveText(new RegExp(`^\\s*${INHERITED}\\s*support\\s*$`));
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
  await scrollTo(box(page), 200);
  await field(page).fill('promi');
  const rows = page.getByRole('option');
  await field(page).press('Enter');
  // Nobody says yet that there is none.
  await page.clock.runFor(500);
  await expect(rows).toHaveCount(0);
  await expect(page.locator('.none > span:not(.none):visible')).toHaveCount(0);
  resolve(true);
  await expect(page).toHaveURL('/s/support/topic/promises');
  // The next key is for what has opened, and one press leads back.
  await expect(field(page)).not.toBeFocused();
  await page.goBack();
  await expect(field(page)).toHaveValue('promi');
  await expect.poll(() => place(page)).toBe(200);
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
  // More than one answer has, so with a further letter it is asked again.
  const others = Array.from({ length: examples.limits.names_max }, (_, at) => `reel-${at}`);
  platform.members = ['reed-9', 'refactor-bot', ...others];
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
  await expect(page).toHaveURL('/s/platform/search?words=re');
});

test('by finger, a pill opens nothing if its neighbour has moved under her thumb', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  const { platform, support } = swarms;
  platform.store('heron', null, 'All', ['all-the-returns-of-everybody'], T - 2);
  platform.store('heron', null, 'Zinc', ['zinc-returns'], T - 1);
  support.store('moss', null, 'Back', ['returns'], T);
  platform.members = ['returns-desk'];
  // Still a phone, and all of them have room.
  await page.setViewportSize({ width: 700, height: 500 });
  await page.goto('/s/platform/topics');
  await expect(total(page)).toHaveText('92');
  await field(page).fill('ret');
  const away = page.locator('.ways button');
  const pill = page.locator('.ways a').filter({ hasText: 'support' });
  await expect(page.locator('.ways a')).toHaveText([
    'Search posts',
    /returns.*support/,
    'returns-desk',
  ]);
  const cdp = await page.context().newCDPSession(page);
  await scrollTo(box(page), 200);
  for (const [from, opens] of [
    [78, null],
    [24, '/s/support/topic/returns'],
  ] as const) {
    // Only with the caret there does something say where "go" leads.
    await field(page).focus();
    await scrollTo(box(page), 0);
    await expect(away).toHaveText(/^all-the-returns-of-everybody/);
    const stood = await pill.boundingBox();
    const at = { x: (stood?.x ?? 0) + from, y: (stood?.y ?? 0) + 17 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
    // The page still rolls, and the shorter name takes the others along to the left.
    await scrollTo(box(page), 200);
    await expect(away).toHaveText(/^zinc-returns/);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await waitOnce(page);
    await expect(page).toHaveURL(opens ?? '/s/platform/topics');
  }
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
      await saysNames(page, swarms, words);
      const search = page.locator('.below, .ways').getByText('Search posts');
      // For support she waits once.
      await expect(async () => {
        await waitOnce(page);
        await expect(search).toBeVisible({ timeout: 100 });
      }).toPass({ intervals: [10] });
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

/** The latest stands at the top of the page, and the first at its end. */
function known({ platform }: { platform: Server }): void {
  for (const [at, name] of ['password-reset', 'accounts', 'billing', 'refunds'].entries())
    platform.store('heron', null, name, [name], T + at);
}

test('on the phone the row above the field goes on past the edge, and where "go" leads is whole in it', async ({
  page,
  swarms,
}) => {
  known(swarms);
  const { platform, support } = swarms;
  support.store('moss', null, 'Long', ['reviews-of-everything-in-support'], T);
  platform.members = ['reed-9', 'replies-to-customers-in-the-south'];
  await page.setViewportSize({ width: 360, height: 700 });
  await page.goto('/s/platform/topics');
  await expect(total(page)).toHaveText('4');
  const pills = page.locator('.ways > :is(a, button)');
  const row = page.locator('.ways');
  const isWhole = (says: string) =>
    row.evaluate((row, says) => {
      const pill = [...row.children].find((one) => one.textContent?.includes(says));
      const [at, edge] = [pill, row].map((one) => one?.getBoundingClientRect());
      return at && edge && at.left >= edge.left && at.right <= edge.right;
    }, says);
  await field(page).fill('re');
  await expect(pills).toHaveText(['Search posts', /reviews-of-everything.*support/, 'reed-9']);
  await expect(row).toHaveClass(/right/);
  await row.evaluate((row) => row.scrollBy(1_000, 0));
  await expect(row).toHaveClass(/left/);
  // With a letter it is at its beginning again.
  await field(page).fill('rep');
  await expect(pills.first()).toHaveText(/replies-to-customers/);
  await expect(pills.first()).toHaveClass(/lit/);
  expect(await row.evaluate((row) => row.scrollLeft)).toBe(0);
  expect(await isWhole('replies-to-customers')).toBe(true);
  // Also with the next one, when it stood there already.
  await field(page).fill('repl');
  await expect(pills.first()).toHaveText(/replies-to-customers/);
  expect(await isWhole('replies-to-customers')).toBe(true);
  await field(page).press('Enter');
  await expect(page).toHaveURL('/s/platform/by/replies-to-customers-in-the-south');
});

test('in the strip each place Enter can lead to is said, and the arrows reach it', async ({
  page,
  swarms,
}) => {
  known(swarms);
  const { platform, support } = swarms;
  support.store('moss', null, 'We keep them', ['promises'], T);
  platform.members = ['kestrel-care', 'kestrel-db'];
  await page.setViewportSize({ width: 1024, height: 300 });
  await page.goto('/s/platform/topics');
  await expect(total(page)).toHaveText('4');
  await page.keyboard.press('/');
  const says = page.locator('.all header p');
  const line = page.locator('.beside');
  await field(page).fill('promi');
  await expect(line.getByRole('link', { name: 'promises in support' })).toHaveClass(/lit/);
  await expect(line).not.toContainText('No topic');
  await page.clock.runFor(500);
  await expect(says).toHaveText('No topics. Enter opens promises in support.');
  // The field cannot finish it, so its name stands in the place of the number.
  await field(page).fill('res');
  const way = line.getByRole('button', { name: 'password-reset' });
  await way.click();
  await expect(box(page).locator('.name.best')).toHaveText('password-reset');
  await field(page).fill('kes');
  await saysNames(page, swarms, 'kes');
  await page.clock.runFor(500);
  await expect(says).toHaveText('No topics. Enter opens kestrel-care, a member.');
  await field(page).press('ArrowDown');
  await expect(says).toHaveText('Search posts');
  await field(page).fill('nine');
  await saysNames(page, swarms, 'nine');
  await page.clock.runFor(500);
  await expect(says).toHaveText('No topics. Enter searches the posts.');
});

test('the field says that a list is open once one stands there', async ({
  page,
  swarms: { platform },
}) => {
  platform.members = ['reed-9'];
  const { promise, resolve } = Promise.withResolvers<boolean>();
  platform.onCall = (call) => (call.type === 'names' ? promise : true);
  await page.goto('/s/platform/topics');
  await field(page).fill('re');
  await expect(field(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  resolve(true);
  await expect(page.getByRole('listbox')).toBeVisible();
  await expect(field(page)).toHaveAttribute('aria-expanded', 'true');
});

for (const width of [761, 820])
  test(`in the strip, ${width} wide, a long name to which Enter leads ends in dots, and pushes nothing away`, async ({
    page,
    swarms,
  }) => {
    fill(swarms);
    const { platform, support } = swarms;
    const [own, other] = [
      'ask-for-a-reset-in-the-south-west',
      'promises-that-we-made-in-the-south-west',
    ];
    platform.store('heron', null, 'Reset', [own], T - 2);
    support.store('moss', null, 'Promised', [other], T + 9);
    support.members = ['kes'];
    await page.setViewportSize({ width, height: 600 });
    await page.goto('/s/platform/topics');
    await expect(total(page)).toHaveText('91');
    await page.keyboard.press('/');
    const line = page.locator('.beside');
    const search = line.getByRole('link', { name: 'Search posts' }).locator('.ground');
    const boxOf = async (way: Locator) => {
      const { x = 0, width = 0 } = (await way.boundingBox()) ?? {};
      return { left: x, right: x + width };
    };
    await field(page).fill('nine');
    const stood = await boxOf(search);
    for (const [words, name] of [
      ['reset', own],
      ['promises-', other],
    ] as const) {
      await field(page).fill(words);
      const way = line.locator('.leads');
      await expect(way.locator('.name')).toContainText(name);
      expect(await boxOf(search)).toEqual(stood);
      expect((await boxOf(way)).right).toBeLessThan(stood.left);
      expect(await way.locator('.name').evaluate((name) => name.clientWidth)).toBeGreaterThan(42);
      if (name === other) expect((await boxOf(way.locator('i'))).right).toBeLessThan(stood.left);
    }
    // The field finishes the name, but doesn't say whose member it is. The caret goes there, and nothing
    // may change under the press.
    await field(page).fill('ke');
    const member = line.getByRole('link', { name: 'kes in support' });
    await expect(member).toHaveClass(/lit/);
    await member.focus();
    await expect(member).toBeFocused();
    await member.click();
    await expect(page).toHaveURL('/s/support/by/kes');
  });

test('beside the field nobody of a swarm she has left stays, also with the caret on his name', async ({
  page,
  swarms,
  context,
}) => {
  fill(swarms);
  swarms.support.members = ['kes'];
  await page.setViewportSize({ width: 820, height: 600 });
  await page.goto('/s/platform/topics');
  await expect(total(page)).toHaveText('90');
  await page.keyboard.press('/');
  await field(page).fill('ke');
  const member = page.locator('.beside').getByRole('link', { name: 'kes in support' });
  await member.focus();
  await expect(member).toBeFocused();
  const other = await context.newPage();
  await other.goto('/index.html');
  await other.evaluate(() => localStorage.removeItem('name/support'));
  await expect(member).toHaveCount(0);
});

test('in the narrowest strip a long swarm keeps its ending, beside six letters of the topic or all of a short one', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  const swarm = 'customer-support-of-the-evening4';
  const [other] = await join(page, [swarm]);
  other?.store('moss', null, 'Promised', ['agreements-that-we-made', 'contract'], T);
  await page.setViewportSize({ width: 761, height: 600 });
  await page.goto('/s/platform/topics');
  await expect(total(page)).toHaveText('90');
  await page.keyboard.press('/');
  for (const [words, name] of [
    ['agree', 'agreements-that-we-made'],
    ['contr', 'contract'],
  ] as const) {
    await field(page).fill(words);
    const way = page.locator('.beside').getByRole('link', { name: `${name} in ${swarm}` });
    await expect(way).toHaveClass(/lit/);
    const ending = way.getByText('evening4', { exact: true });
    await expect(ending).toBeVisible();
    const { x = 0, width = 0 } = (await way.boundingBox()) ?? {};
    const end = await ending.boundingBox();
    expect((end?.x ?? 0) + (end?.width ?? 0)).toBeLessThanOrEqual(x + width);
    const isCut = (part: Element) => part.scrollWidth > part.clientWidth;
    expect(await way.locator('.stem').evaluate(isCut)).toBe(true);
    expect(await way.locator('.name').evaluate(isCut)).toBe(name !== 'contract');
    expect(await way.locator('.name').evaluate((name) => name.clientWidth)).toBeGreaterThan(50);
  }
});

/** In the strip, 1200 wide: '#returns' is too old for the page of platform, and support has one too. The last
 * of all names on the page is `last`. */
async function searchReturns(
  page: Page,
  swarms: { platform: Server; support: Server },
  last: string,
) {
  fill(swarms);
  const { platform, support } = swarms;
  platform.store('heron', null, 'All', ['all-the-returns-of-everybody'], T - 2);
  platform.store('heron', null, 'Zinc', [last], T - 1);
  platform.store('heron', null, 'Old', ['returns'], T - 9);
  platform.oldTopics = ['returns'];
  support.store('moss', null, 'Back', ['returns'], T);
  await page.setViewportSize({ width: 1200, height: 600 });
  await page.goto('/s/platform/topics');
  await expect(total(page)).toHaveText('93');
  await page.keyboard.press('/');
  await field(page).fill('returns');
  await waitOnce(page);
  const line = page.locator('.beside');
  await expect(line.getByRole('link', { name: '#returns', exact: true })).toBeVisible();
  return { line, theirs: line.getByRole('link', { name: 'returns in support' }) };
}

test('in the strip, by finger, a pill opens nothing if its neighbour has moved under her', async ({
  page,
  swarms,
}) => {
  const { line, theirs } = await searchReturns(page, swarms, 'zinc-returns');
  await scrollTo(box(page), 700);
  await expect(line.locator('.away')).toHaveText(/^all-the-returns-of-everybody/);
  const pressed = line.locator('.pill').first();
  await expect(theirs).toBeVisible();
  const { x = 0, y = 0, width = 0 } = (await pressed.boundingBox()) ?? {};
  const cdp = await page.context().newCDPSession(page);
  const at = { x: x + width - 40, y: y + 16 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  await scrollTo(box(page), 200);
  await expect(line.locator('.away')).toHaveText(/^zinc-returns/);
  const moved = (await line.locator('.pill').nth(1).boundingBox()) ?? { x: 0, width: 0 };
  expect(moved.x).toBeLessThan(at.x);
  expect(moved.x + moved.width).toBeGreaterThan(at.x);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await waitOnce(page);
  await expect(page).toHaveURL('/s/platform/topics');
});

test('in the strip what comes late stands behind the others, and a press on what stands there holds', async ({
  page,
  swarms,
}) => {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  swarms.support.onCall = ({ type }) => type !== 'topics' || promise;
  const { line, theirs } = await searchReturns(page, swarms, 'zinc');
  const old = line.getByRole('link', { name: '#returns', exact: true });
  const search = line.getByRole('link', { name: 'Search posts' });
  const [stood, at] = [await old.boundingBox(), await search.boundingBox()];
  await page.mouse.move((at?.x ?? 0) + 20, (at?.y ?? 0) + 16);
  await page.mouse.down();
  resolve(true);
  await waitOnce(page);
  await expect(theirs).toBeVisible();
  expect(await old.boundingBox()).toEqual(stood);
  await page.mouse.up();
  await expect(page).toHaveURL('/s/platform/search?words=returns');
});

for (const [what, own] of [
  ['a far name that is long', 'all-the-returns-of-everybody'],
  ['a far name that is short', 'all-returns'],
  ['a member of a third swarm', 'the-returns'],
] as const)
  test(`the strip at each width: Enter leads to ${what}, what stands there stays, and a late pill takes what is left`, async ({
    page,
    swarms,
  }) => {
    test.slow();
    fill(swarms);
    const { platform, support } = swarms;
    platform.store('heron', null, 'All', [own], T - 2);
    platform.store('heron', null, 'Old', ['returns'], T - 9);
    platform.oldTopics = ['returns'];
    support.store('moss', null, 'Back', ['returns'], T);
    const isMember = own === 'the-returns';
    const [office] = isMember ? await join(page, ['office']) : [];
    if (office) office.members = ['returns-desk'];
    let lateWidth = 0;
    for (let width = 1279; width >= 761; width -= 20) {
      const { promise, resolve } = Promise.withResolvers<boolean>();
      support.onCall = ({ type }) => type !== 'topics' || promise;
      await page.setViewportSize({ width, height: 600 });
      await page.goto('/s/platform/topics');
      await expect(total(page)).toHaveText('92');
      await page.keyboard.press('/');
      await field(page).fill('returns');
      await waitOnce(page);
      const line = page.locator('.beside');
      const pills = line.locator('.pill');
      await expect(pills.first()).toBeAttached();
      if (isMember) {
        const member = line.locator('.pill.lit[href*="/by/"]');
        for (let at = 0; at < 4 && !(await member.count()); at += 1)
          await field(page).press('ArrowDown');
        await expect(member).toHaveCount(1);
      }
      await expect(line.locator('.leads')).toHaveCount(1);
      const count = await pills.count();
      const seen = () =>
        line.locator('.count, .away, .pill, .posts').evaluateAll((all) =>
          all.flatMap((one) => {
            const { left, right } = one.getBoundingClientRect();
            const isLed = one.matches('.leads');
            const isPill = one.matches('.pill') && !isLed;
            return right > left ? { says: one.textContent, left, right, isLed, isPill } : [];
          }),
        );
      const before = await seen();
      resolve(true);
      await expect(pills).toHaveCount(count + 1);
      await expect(line.locator('.leads')).toHaveCount(1);
      const after = await seen();
      const says = after.map((one) => one.says).join(' | ');
      const isLate = after.length > before.length;
      const at = `${width}: ${says}`;
      // What stood there is where it was, and Enter leads to one of them.
      const places = before.map(({ left, right }) => expect.objectContaining({ left, right }));
      expect(after, at).toEqual(expect.arrayContaining(places));
      const led = after.find(({ isLed }) => isLed);
      expect((led?.right ?? 0) - (led?.left ?? 0), at).toBeGreaterThan(60);
      const rights = after.map(({ right }) => right).slice(0, -1);
      for (const [index, right] of rights.entries())
        expect(right, at).toBeLessThanOrEqual((after[index + 1]?.left ?? 0) + 0.1);
      // No pill besides that one stands there without the number and the way out of sight.
      if (after.some(({ isPill }) => isPill))
        await expect(line.locator(':is(.count, .away)[hidden]'), at).toHaveCount(0);
      // The late one is there if it has room.
      const [last, search] = [after.at(-2), after.at(-1)];
      if (isLate) lateWidth ||= (last?.right ?? 0) - (last?.left ?? 0);
      else expect((search?.left ?? 0) - (last?.right ?? 0), at).toBeLessThan(lateWidth);
      // The arrow comes to the next one, also if it had no room until now.
      if (isMember) continue;
      await field(page).press('ArrowDown');
      await expect(line.locator('.leads')).toHaveText(/^\s*#returns\s*$/);
      await expect(line.locator('.leads')).toBeVisible();
    }
    expect(lateWidth).toBeGreaterThan(0);
  });

test('in the strip a press on a name holds while the page rolls or an answer comes', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  const { platform, support } = swarms;
  platform.store('heron', null, 'Old', ['returns'], T - 9);
  platform.store('heron', null, 'Far', ['zinc', 'a-zinc'], T - 8);
  platform.oldTopics = ['returns'];
  support.store('moss', null, 'Back', ['returns'], T);
  const held = Promise.withResolvers<boolean>();
  await page.setViewportSize({ width: 1200, height: 600 });
  await page.goto('/s/platform/topics');
  await expect(total(page)).toHaveText('93');
  platform.onCall = (call) => call.type !== 'feed' || held.promise;
  await page.keyboard.press('/');
  const line = page.locator('.beside');

  const goDown = async (way: Locator) => {
    const { x = 0, y = 0 } = (await way.locator('.name').boundingBox()) ?? {};
    await page.mouse.move(x + 12, y + 8);
    await page.mouse.down();
  };

  // The way out of sight says where Enter leads, and then something else.
  await field(page).fill('inc');
  const away = line.locator('.away');
  await expect(away).toHaveClass(/leads/);
  const led = await away.locator('.name').innerText();
  await goDown(away);
  await box(page)
    .locator(`[data-topic=${led}]`)
    .evaluate((link) => link.scrollIntoView({ block: 'center' }));
  await expect(away).not.toHaveClass(/leads/);
  const stands = await place(page);
  await page.mouse.up();
  await expect.poll(() => place(page)).not.toBe(stands);

  // Support's stands alone, and then an older one of platform comes.
  await field(page).fill('returns');
  await waitOnce(page);
  const theirs = line.getByRole('link', { name: 'returns in support' });
  const stood = await theirs.boundingBox();
  await goDown(theirs);
  held.resolve(true);
  await expect(line.getByRole('link', { name: '#returns', exact: true })).toBeVisible();
  expect(await theirs.boundingBox()).toEqual(stood);
  await page.mouse.up();
  await expect(page).toHaveURL('/s/support/topic/returns');
});

test('in the strip her swarms stand behind the empty field, and go with the first letter', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  await join(page, ['atlas', 'data', 'design', 'finance', 'growth', 'legal', 'mobile', 'office']);
  await page.setViewportSize({ width: 820, height: 600 });
  await page.goto('/s/platform/topics');
  await expect(total(page)).toHaveText('90');
  await page.keyboard.press('/');
  const links = others(page).getByRole('link');
  const more = others(page).getByRole('button', { name: /^\d more$/ });
  const fixed = [page.locator('search'), page.getByRole('link', { name: 'New post' })];
  const placesOf = () => Promise.all(fixed.map((one) => one.boundingBox()));
  await expect(links.first()).toHaveText('atlas');
  await expect(more).toBeVisible();
  const stood = await placesOf();
  // Alone the number would read as that of the next swarm.
  const line = page.locator('.beside');
  await expect(line).toHaveText('90 topics in platform');
  await field(page).fill('re');
  await expect(others(page)).toHaveCount(0);
  await expect(line).not.toContainText('in platform');
  expect(await placesOf()).toEqual(stood);
  await page.getByRole('button', { name: 'Empty the search' }).dblclick();
  await expect(links.first()).toHaveText('atlas');
  expect(await placesOf()).toEqual(stood);
  await expect(page).toHaveURL('/s/platform/topics');
  await expect(field(page)).toBeFocused();

  await more.click();
  await expect(links).toHaveCount(9);
  await expect(field(page)).toBeFocused();
  expect(await placesOf()).toEqual(stood);
  // The page keeps its place for the letters.
  const top = (await box(page).boundingBox())?.y;
  await field(page).fill('re');
  await expect(others(page)).toHaveCount(0);
  expect((await box(page).boundingBox())?.y).toBe(top);
  await field(page).fill('');
  await links.filter({ hasText: 'support' }).click();
  await expect(page).toHaveURL('/s/support/topics');
});

test('behind the empty field a long swarm is named whole, or not where the others have no room beside it', async ({
  page,
}) => {
  const swarm = 'customer-support-of-the-evening4';
  const [own] = await join(page, [swarm, 'atlas', 'data']);
  own?.store('heron', null, 'Paid', ['payments'], T);
  for (const width of [1100, 761]) {
    await page.setViewportSize({ width, height: 600 });
    await page.goto(`/s/${swarm}/topics`);
    await expect(total(page)).toHaveText('1');
    await page.keyboard.press('/');
    const line = page.locator('.beside');
    await expect(line.getByText('1 topic', { exact: true })).toBeVisible();
    await expect(line.getByText(`in ${swarm}`)).toBeVisible({ visible: width === 1100 });
    await expect(others(page).locator('a, button').first()).toBeVisible();
  }
});

test('in the strip a member of support to whom Enter leads stands there whole, with his bird', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.store('heron', null, 'Paid', ['payments'], T);
  support.members = ['kes'];
  await page.setViewportSize({ width: 820, height: 600 });
  await page.goto('/s/platform/topics');
  await expect(total(page)).toHaveText('1');
  await page.keyboard.press('/');
  await field(page).fill('kes');
  const line = page.locator('.beside');
  const member = line.getByRole('link', { name: 'kes in support' });
  await expect(member).toHaveClass(/lit/);
  await expect(member.locator('svg[data-name=kes]')).toBeVisible();
  const isCut = (part: Element) => part.scrollWidth > part.clientWidth;
  expect(await member.locator('.ground').evaluate(isCut)).toBe(false);
});

test('on the phone the row above the field is soft at its edge only where a pill goes on past it', async ({
  page,
  swarms: { platform },
}) => {
  for (let at = 0; at < 60; at += 1) platform.store('heron', null, 'Many', [`a-${at}`], T + at);
  platform.store('heron', null, 'Far', ['the-reset-of-all-our-south-rooms'], T - 2);
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/s/platform/topics');
  await expect(total(page)).toHaveText('61');
  await field(page).fill('rooms');
  // As wide as the row is, but for the room behind it.
  const row = page.locator('.ways');
  await expect(row.getByRole('button', { name: 'the-reset-of-all-our-south-rooms' })).toHaveClass(
    /lit/,
  );
  await expect(row).not.toHaveClass(/right|left/);
  // Narrow enough for the letters of every browser.
  await page.setViewportSize({ width: 360, height: 700 });
  await expect(row).toHaveClass(/right/);
});

for (const [typed, to, says] of [
  ['prices', '/topic/prices', 'a pill'],
  ['releases', '/topic/releases', 'the page'],
  ['zinc', '/topic/zinc-orders', 'the field'],
  ['returns', '/topic/zinc-returns', 'a pill'],
  ['kes', '/by/kestrel-care', 'a pill'],
  ['promi', '/s/support/topic/promises', 'a pill'],
  ['nine', '/s/platform/search?words=nine', 'a pill'],
] as const)
  test(`on the phone, once all have answered, "${typed}" shows where Enter leads in one place: ${says}`, async ({
    page,
    swarms: { platform, support },
  }) => {
    // Two of them out of sight, and the button only says how many.
    for (const [at, name] of ['zinc-orders', 'zinc-returns'].entries())
      platform.store('heron', null, 'Far down', [name], T - 200 + at);
    for (let at = 0; at < 40; at += 1)
      platform.store('heron', null, `Number ${at}`, [`topic-${at}`], T - 100 + at);
    platform.store('heron', null, 'Newest', ['releases'], T);
    platform.store('heron', null, 'Old', ['prices'], T - 900);
    platform.oldTopics = ['prices'];
    platform.members = ['kestrel-care'];
    support.store('moss', null, 'We keep them', ['promises'], T);
    await page.setViewportSize({ width: 390, height: 700 });
    await page.goto('/s/platform/topics');
    await expect(total(page)).toHaveText('44');
    await field(page).fill(typed);
    // An old topic is asked for only after a rest, and is there long before the wait is over.
    await page.clock.runFor(400);
    const places = {
      'a pill': page.locator('.ways > .lit'),
      'the page': box(page).locator('.name.best'),
    };
    const shown = () =>
      Promise.all(Object.entries(places).map(async ([says, lit]) => [says, await lit.count()]));
    await expect
      .poll(async () => Object.fromEntries(await shown()))
      .toEqual({
        'a pill': says === 'a pill' ? 1 : 0,
        'the page': says === 'the page' ? 1 : 0,
      });
    if (says === 'the field') await expect(page.locator('.finished .rest')).not.toBeEmpty();
    await field(page).press('Enter');
    await expect(page).toHaveURL((url) => `${url.pathname}${url.search}`.endsWith(to));
  });

test('on the phone a member of support who is there in time stands whole in the row, and nothing says that there is none', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.store('heron', null, 'Paid', ['payments'], T);
  support.members = ['kes'];
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/s/platform/topics');
  await expect(total(page)).toHaveText('1');
  await field(page).fill('kes');
  const row = page.locator('.ways');
  const member = row.getByRole('link', { name: 'kes in support' });
  await expect(member).toHaveClass(/lit/);
  // The clock has not moved, so nobody was waited for in vain.
  await waitOnce(page);
  await expect(row).not.toContainText('No topic');
  await expect(row).not.toHaveClass(/right|left/);
  await expect(member).toHaveText(/kes\s*support/);
  await field(page).press('Enter');
  await expect(page).toHaveURL('/s/support/by/kes');
});

for (const width of [390, 820])
  test(`${width} wide, with one silent swarm nothing moves and nothing goes empty while she types, and nobody says too early that there is none`, async ({
    page,
    swarms: { platform, support },
  }) => {
    for (const name of ['kiosks', 'kettles']) platform.store('heron', null, 'Paid', [name], T);
    support.members = ['kes'];
    const { promise, resolve } = Promise.withResolvers<boolean>();
    support.onCall = ({ type }) => !['names', 'topics'].includes(type) || promise;
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/s/platform/topics');
    await expect(total(page)).toHaveText('2');
    await page.clock.resume();
    if (width === 820) await page.keyboard.press('/');
    else await field(page).focus();
    // Each frame: when it is, how the row stands, whether it is empty, and what it says there is not.
    const frames = await page.evaluateHandle(() => {
      const seen: { at: number; stands: string; isEmpty: boolean; says: string }[] = [];
      const look = () => {
        const row = document.querySelector('.ways, .beside:not(.short)');
        const [list, input] = ['.all .box', 'input[placeholder=Search]'].map((one) =>
          document.querySelector(one)?.getBoundingClientRect(),
        );
        if (row && list && input) {
          const { top, height } = row.getBoundingClientRect();
          const isSeen = (part: Element) => part.checkVisibility({ visibilityProperty: true });
          seen.push({
            at: performance.now(),
            stands: [top, height, list.top, list.height, input.top].join(' '),
            isEmpty: ![...row.querySelectorAll('a')].some(isSeen),
            says: [...row.querySelectorAll('span')]
              .filter((part) => isSeen(part) && !part.querySelector('span'))
              .map((part) => part.textContent?.trim())
              .filter((words) => words?.startsWith('No topic'))
              .join(' '),
          });
        }
        requestAnimationFrame(look);
      };
      look();
      return seen;
    });
    const start = await page.evaluate(() => performance.now());
    await page.keyboard.type('kes', { delay: 180 });
    const search = page.locator('.ways, .beside').getByRole('link', { name: 'Search posts' });
    await expect(search).toBeVisible();
    // Until she has waited once.
    await page.waitForFunction((frames) => frames.at(-1)?.says, frames);
    const waited = await frames.jsonValue();
    resolve(true);
    const row = page.locator('.ways, .beside');
    await expect(row.locator('a[aria-label="kes in support"]')).toHaveCount(1);
    await expect(row).toContainText('No topic in platform is called kes');
    // She has waited once, and he is late.
    await expect(search).toHaveClass(/lit/);
    const all = await frames.jsonValue();

    expect(new Set(all.map(({ stands }) => stands)).size).toBe(1);
    const first = all.findIndex(({ isEmpty }) => !isEmpty);
    expect(all.slice(first).filter(({ isEmpty }) => isEmpty)).toEqual([]);
    // Nothing is said while support is waited for, once for all letters, and then only of platform.
    const early = waited.filter(({ at }) => at < start + 900);
    expect([...new Set(early.map(({ says }) => says))]).toEqual(['']);
    expect(waited.map(({ says }) => says).filter((says) => /^No topic is/.test(says))).toEqual([]);
    // Once said it stands.
    const said = all.map(({ says }) => says).filter(Boolean);
    expect(new Set(said).size).toBe(1);
  });

test('in the strip a member of support who comes too late for the light stands behind the sentence, whole or not at all, at each width', async ({
  page,
  swarms: { platform, support },
}) => {
  test.slow();
  platform.store('heron', null, 'Paid', ['payments'], T);
  support.members = ['kestrel-of-the-evening'];
  let widthOfHis = 0;
  let hidden = 0;
  for (let width = 1279; width >= 761; width -= 20) {
    const { promise, resolve } = Promise.withResolvers<boolean>();
    support.onCall = ({ type }) => type !== 'names' || promise;
    await page.setViewportSize({ width, height: 600 });
    await page.goto('/s/platform/topics');
    await expect(total(page)).toHaveText('1');
    await page.keyboard.press('/');
    await field(page).fill('kes');
    const line = page.locator('.beside');
    const search = line.getByRole('link', { name: 'Search posts' });
    await expect(async () => {
      await waitOnce(page);
      await expect(search).toHaveClass(/lit/, { timeout: 100 });
    }).toPass();
    const none = line.locator('.none > *').filter({ visible: true });
    await expect(none).toHaveText(/^No topic/);
    const seen = async () => ({
      says: await none.innerText(),
      none: await none.boundingBox(),
      search: await search.boundingBox(),
    });
    const before = await seen();
    resolve(true);
    const member = line.locator('.pill[aria-label="kestrel-of-the-evening in support"]');
    await expect(member).toBeAttached();
    await waitOnce(page);
    const at = `${width} wide`;
    expect(await seen(), at).toEqual(before);
    await expect(search, at).toHaveClass(/lit/);
    await expect(member, at).not.toHaveClass(/lit|leads/);
    const [left, right] = [
      (before.none?.x ?? 0) + (before.none?.width ?? 0),
      before.search?.x ?? 0,
    ];
    const his = await member.boundingBox();
    if (!his) {
      hidden += 1;
      expect(right - left, at).toBeLessThan(widthOfHis);
      // The arrow leads to him all the same, and then the sentence makes room.
      await page.keyboard.press('ArrowUp');
      await expect(member, at).toHaveClass(/lit/);
      await expect(member, at).toBeVisible();
      continue;
    }
    widthOfHis ||= his.width;
    expect(his.width, at).toBeCloseTo(widthOfHis, 1);
    expect(his.x, at).toBeGreaterThanOrEqual(left);
    expect(his.x + his.width, at).toBeLessThanOrEqual(right + 0.1);
  }
  expect(widthOfHis).toBeGreaterThan(0);
  expect(hidden).toBeGreaterThan(0);
});

for (const typed of ['xq', 'kes'])
  test(`on the phone "Search posts" stands from the first letter on, and ${typed === 'xq' ? 'the sentence' : 'a member of support'} comes behind it`, async ({
    page,
    swarms: { platform, support },
  }) => {
    platform.store('heron', null, 'Paid', ['payments'], T);
    support.members = ['kes'];
    const { promise, resolve } = Promise.withResolvers<boolean>();
    support.onCall = ({ type }) => type !== 'names' || promise;
    await page.setViewportSize({ width: 390, height: 700 });
    await page.goto('/s/platform/topics');
    await expect(total(page)).toHaveText('1');
    const row = page.locator('.ways');
    const search = row.getByRole('link', { name: 'Search posts' });
    await field(page).fill(typed.slice(0, 1));
    await expect(search).toBeVisible();
    await field(page).fill(typed);
    await expect(search).toBeVisible();
    await expect(row.locator('.lit')).toHaveCount(0);
    await expect(row).toHaveText('Search posts');
    const stood = await search.boundingBox();
    await saysNames(page, { platform }, typed);
    // Within the wait, or after it.
    if (typed === 'kes') resolve(true);
    else for (let seconds = 0; seconds < 2; seconds += 1) await waitOnce(page);
    const next =
      typed === 'kes' ? row.getByRole('link', { name: 'kes in support' }) : row.locator('.nothing');
    await expect(row.locator('.lit')).toHaveText(
      typed === 'kes' ? /^\s*kes\s*support\s*$/ : 'Search posts',
    );
    if (typed === 'xq') await expect(next).toContainText('No topic is called xq');
    expect(await search.boundingBox()).toEqual(stood);
    const box = await next.boundingBox();
    expect((box?.x ?? 0) - (stood?.x ?? 0) - (stood?.width ?? 0)).toBeCloseTo(
      typed === 'kes' ? 8 : 12,
      1,
    );
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);
  });

for (const width of [390, 375, 360])
  test(`on the phone, ${width} wide, the sentence beside "Search posts" ends in dots inside a long word, or has no word at all`, async ({
    page,
    swarms: { platform, support },
  }) => {
    platform.store('heron', null, 'Paid', ['payments'], T);
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/s/platform/topics');
    await expect(total(page)).toHaveText('1');
    const row = page.locator('.ways');
    const none = row.locator('.none .none');
    const words = 'xanthophyll-invoices-of-november';
    await field(page).fill(words);
    const word = none.locator('b');
    await expect(none.getByText('No topic is called', { exact: true })).toBeVisible();
    const { width: seen = 0, x = 0 } = (await word.boundingBox()) ?? {};
    expect(await word.evaluate((word) => word.scrollWidth > word.clientWidth)).toBe(true);
    expect(seen).toBeGreaterThan(40);
    expect(x + seen).toBeLessThanOrEqual(width - 18);
    await expect(row).not.toHaveClass(/right|left/);

    // It is known of platform alone, and that takes more room.
    support.onCall = ({ type }) => type !== 'topics';
    await page.reload();
    for (const each of [words, 'refund', 'kest', 'kes', 'xq']) {
      await field(page).fill(each);
      for (let seconds = 0; seconds < 3; seconds += 1) await waitOnce(page);
      // By its typeface a short one has room or not. Then it is not there, and nothing is ever cut.
      const seen = () =>
        none.evaluate((line, edge) => {
          const parts = [...line.children].filter((part) => part.checkVisibility());
          const isCut = (part: Element) =>
            part.scrollWidth > part.clientWidth || part.getBoundingClientRect().right > edge;
          const says = parts.map((part) => part.textContent?.trim()).join(' ');
          return parts.some(isCut) ? `cut: ${says}` : says;
        }, width - 18);
      const short = 'No topic here is called that';
      const whole = `No topic in platform is called ${each}`;
      await expect
        .poll(async () => (each === words ? [short] : [short, whole]).includes(await seen()))
        .toBe(true);
      await expect(row).not.toHaveClass(/right|left/);
    }
  });

for (const width of [1440, 820, 360])
  test(`${width} wide, the end of a long word stays in sight in the field once the light is there`, async ({
    page,
    swarms: { platform },
  }) => {
    platform.store('heron', null, 'Paid', ['payments'], T);
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/s/platform/topics');
    await expect(total(page)).toHaveText('1');
    if (width === 820) await page.keyboard.press('/');
    else await field(page).focus();
    // At each width one of them is just as long as the field.
    for (const [letters, isPasted] of [16, 20, 24, 28, 32, 40, 48].flatMap((letters) => [
      [letters, false] as const,
      [letters, true] as const,
    ])) {
      await field(page).fill('');
      const words = 'xanthophyll-invoices-of-november-and-december-too'.slice(0, letters);
      if (isPasted) await page.keyboard.insertText(words);
      else await page.keyboard.type(words);
      await waitOnce(page);
      await expect(page.locator('search .sign')).toHaveCount(1);
      const left = await field(page).evaluate(
        (field) => field.scrollWidth - field.scrollLeft - field.clientWidth,
      );
      expect(left, `${letters} letters, ${isPasted ? 'pasted' : 'typed'}`).toBeLessThanOrEqual(1);
    }
    // Without the caret it stands at its beginning, and dots say that it goes on.
    await field(page).blur();
    await expect(field(page)).toHaveCSS('text-overflow', 'ellipsis');
    await expect.poll(() => field(page).evaluate((field) => field.scrollLeft)).toBe(0);
  });

for (const [width, address] of [
  [390, '/s/platform/topics'],
  [820, '/s/platform/topics'],
  [1440, '/s/platform/'],
] as const)
  test(`${width} wide, at ${address} a member of support who answers a moment later is lit from then on, with every letter`, async ({
    page,
    swarms: { platform, support },
  }) => {
    platform.store('heron', null, 'Paid', ['payments'], T);
    support.members = ['kestrel-nine'];
    await page.setViewportSize({ width, height: 700 });
    await page.goto(address);
    await expect(page.getByRole('main').getByText('Paid').first()).toBeAttached();
    const after = (ms: number) => () =>
      new Promise<boolean>((done) => setTimeout(() => done(true), ms));
    // The posts of each letter come from platform, and his row stands there before them.
    [platform.onCall, support.onCall] = [after(60), after(80)];
    await page.clock.resume();
    if (width === 820) await page.keyboard.press('/');
    else await field(page).focus();
    // What is lit in each frame.
    const frames = await page.evaluateHandle(() => {
      const seen: string[] = [];
      const look = () => {
        const lit = document.querySelectorAll(
          ':is(.ways, .beside) .lit, [role=option][aria-selected=true]',
        );
        seen.push([...lit].map((one) => one.textContent?.replace(/\s+/g, ' ').trim()).join());
        requestAnimationFrame(look);
      };
      look();
      return seen;
    });
    await page.keyboard.type('k');
    await page.waitForFunction((frames) => frames.at(-1), frames);
    await page.keyboard.type('estrel', { delay: 150 });
    // The posts are the last that could move it. On Topics none are asked for.
    const words = () =>
      platform.calls.flatMap((call) => (call.type === 'feed' && call.words) || []);
    if (width === 1440) await expect.poll(words).toContain('kestrel');
    const { length } = await frames.jsonValue();
    await page.waitForFunction(([frames, length]) => frames.length > length + 2, [
      frames,
      length,
    ] as const);
    const all = await frames.jsonValue();
    const lit = all.slice(all.findIndex(Boolean));
    expect(new Set(lit)).toEqual(new Set([expect.stringMatching(/kestrel-nine.*support/)]));
    const asked = support.calls.flatMap((call) => (call.type === 'names' ? call.start : []));
    expect(asked).toEqual(['k']);
  });
