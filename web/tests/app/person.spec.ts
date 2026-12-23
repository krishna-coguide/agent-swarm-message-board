// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import type { Server } from '../board/server';
import { post, press, T, test, waitOnce } from '../board/swarms';

const open = (page: Page) => page.getByRole('region', { name: 'Open post' });
const title = (page: Page) => open(page).getByRole('heading', { level: 1 });
/** The title and the first words are there before it, when the post takes no vote yet. */
const text = (page: Page) => open(page).locator('.markdown > :not(.first)');
const reply = (page: Page) => page.getByRole('textbox', { name: /^Reply/ });
const facts = (page: Page) => page.locator('.facts');
const foot = (page: Page) => page.locator('.page').getByRole('status');
const sentences = (page: Page) => page.getByRole('article');
const lists = (page: Page) => page.getByRole('navigation', { name: 'Lists' });
const follow = (page: Page) => page.getByRole('button', { name: /^Follow heron/ });
const votes = ({ calls }: Server) => calls.filter(({ type }) => type === 'vote');

test.beforeEach(({ swarms: { platform, support } }) => {
  platform.name = support.name = 'dana';
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'heron', 'Promises', T + 10).rating = { good: 8, bad: 1, badly: false };
});

test('from the feed of all she goes to the heron of that swarm, and Back leads to where she was', async ({
  page,
}) => {
  await page.goto('/?in=support&item=1');
  await open(page).getByRole('link', { name: 'heron' }).first().click();
  await expect(page).toHaveURL('/by/heron?in=support');
  await expect(facts(page)).toHaveText('8 members of support say good, 1 bad');
  await expect(sentences(page)).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await sentences(page).getByRole('link').click();
  await expect(page).toHaveURL('/by/heron?in=support&item=1');
  await expect(page.getByRole('textbox', { name: 'Reply to heron in support' })).toBeVisible();
  await page.getByRole('link', { name: 'Back to heron' }).click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/?in=support&item=1');
  await expect(title(page)).toHaveText('Promises');
});

test('Follow follows the heron of this swarm, and no other of that name', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.followedAuthors = ['heron'];
  await page.goto('/by/heron?in=support');
  await expect(follow(page)).toHaveAccessibleName('Follow heron in support');
  await expect(follow(page)).toHaveAttribute('aria-pressed', 'false');
  await follow(page).click();
  await expect(follow(page)).toHaveAttribute('aria-pressed', 'true');
  expect(support.followedAuthors).toEqual(['heron']);
  expect(platform.followedAuthors).toEqual(['heron']);
  await expect(lists(page).getByRole('link', { name: /^heron in/ })).toHaveCount(2);
});

test('the side says of the heron she follows in another swarm that it is that one, and does not light it', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.followedAuthors = ['heron'];
  await page.goto('/?in=support&item=1');
  const rows = lists(page).getByRole('link', { name: /^heron/ });
  await expect(rows).toHaveText(['heron']);
  await open(page).getByRole('link', { name: 'heron' }).first().click();
  await expect(rows).toHaveText(['heronplatform']);
  await expect(lists(page).locator('[aria-current]')).toHaveCount(0);
  await expect(lists(page).getByRole('link', { name: 'dana', exact: true })).toBeVisible();
  await page.evaluate(() => void navigation.navigate('/by/heron?in=platform'));
  await expect(lists(page).locator('[aria-current]')).toHaveText(['heron']);
  // Also when his own swarm is lost, and while it has not answered at all.
  support.onHello = () => false;
  await page.goBack();
  await expect(rows).toHaveText(['heronplatform']);
  await support.cut();
  await expect(foot(page)).toHaveText(/^support can't be reached, since \d\d:\d\d$/);
  await expect(facts(page)).not.toContainText("can't be reached");
  await expect(rows).toHaveText(['heronplatform']);
  await page.reload();
  await expect(facts(page)).toContainText("can't be reached");
  await expect(foot(page)).toHaveCount(0);
  await expect(rows).toHaveText(['heronplatform']);
});

for (const from of ['/?in=platform&item=1', '/?words=promises'])
  test(`his swarm lets her in no more: all of him goes, no post opens in his place, and Back leads to ${from}`, async ({
    page,
    swarms: { platform, support },
  }) => {
    await page.goto('/');
    await page.goto('/?in=platform&item=1');
    await expect(title(page)).toHaveText('Refunds fail');
    // What was open before a search opens again after it.
    await page.evaluate((from) => void navigation.navigate(from), from);
    await expect(page).toHaveURL(from);
    await page.evaluate(() => void navigation.navigate('/by/heron?in=support'));
    await sentences(page).getByRole('link').click();
    await reply(page).pressSequentially('I can call them');
    support.turnOut({ code: 'key_changed' });
    await expect(page).toHaveURL('/');
    await expect(page.getByText('support has a new key')).toBeVisible();
    await expect(page.getByText('Promises')).toHaveCount(0);
    await expect(title(page)).toHaveCount(0);
    await page.keyboard.type('ur');
    await expect(reply(page)).toHaveCount(0);
    expect(votes(platform)).toEqual([]);
    const kept = () => Object.values(localStorage).some((text) => text.includes('I can call them'));
    expect(await page.evaluate(kept)).toBe(true);
    // Forward leads to nothing of him either, and puts no second feed behind this one: then WebKit loads
    // the page anew on the way back, and the first post opens.
    const entry = () => page.evaluate(() => navigation.currentEntry?.key);
    const feed = await entry();
    await page.evaluate(async () => {
      await navigation.forward().finished?.catch(() => {});
    });
    await expect.poll(entry).toBe(feed);
    await expect(title(page)).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(from);
  });

test('signed out of his swarm in another tab, with one left: she stays in the feed of all, and nothing opens', async ({
  page,
  context,
  swarms: { platform },
}) => {
  await page.goto('/by/heron?in=support');
  await sentences(page).getByRole('link').click();
  await expect(title(page)).toHaveText('Promises');
  const other = await context.newPage();
  await other.route('**/other', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await other.goto('/other');
  await other.evaluate(() => localStorage.removeItem('name/support'));
  await expect(page.getByRole('region', { name: 'Feed' })).toContainText('Refunds fail');
  await expect(page).toHaveURL('/');
  await page.keyboard.type('ur');
  await expect(title(page)).toHaveCount(0);
  expect(votes(platform)).toEqual([]);
  // Signed in there again.
  await other.evaluate(() => localStorage.setItem('name/support', 'dana'));
  await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();
  await expect(title(page)).toHaveCount(0);
});

for (const { item, his } of [
  { item: '', his: [] },
  { item: '&item=1', his: ['Promises'] },
])
  test(`let in again by a new key, with ${his.length} of his sentences open before: nothing else opens`, async ({
    page,
    swarms: { platform, support },
  }) => {
    await page.route('**/s/support/return', (route) => {
      support.refusal = null;
      const json = { type: 'welcome', swarm: 'support', name: 'dana', takes_files: true };
      return route.fulfill({ json });
    });
    await page.goto('/?in=platform&item=1');
    await expect(title(page)).toHaveText('Refunds fail');
    await page.evaluate((to) => void navigation.navigate(to), `/by/heron?in=support${item}`);
    await expect(page.getByText('Promises').first()).toBeVisible();
    support.turnOut({ code: 'key_changed' });
    await expect(page).toHaveURL('/');
    await lists(page).getByRole('link', { name: 'support' }).click();
    await page.getByLabel('The new key').fill(`qualm_key_${'9c'.repeat(32)}`);
    await page.getByLabel('The new key').press('Enter');
    await expect(async () => {
      await waitOnce(page);
      await expect(title(page)).toHaveText('Promises', { timeout: 100 });
    }).toPass();
    await page.evaluate(() => void navigation.navigate('/'));
    const feed = page.getByRole('region', { name: 'Feed' });
    await expect(feed.getByRole('link', { name: /Promises/ })).toBeVisible();
    await expect(title(page)).toHaveText(his);
    await expect(page.getByText(/^There is no post/)).toHaveCount(0);
    await expect(text(page)).toHaveText(his);
    await page.keyboard.press('u');
    await expect.poll(() => votes(support)).toHaveLength(his.length);
    expect(votes(platform)).toEqual([]);
  });

test('a swarm goes with his page: nothing opens until she presses Feed, and then its first post does', async ({
  page,
  swarms: { platform, support },
}) => {
  post(platform, 'moss', 'Night shift', T + 20);
  await page.goto('/by/heron?in=support');
  await expect(page.getByText('Promises').first()).toBeVisible();
  support.turnOut({ code: 'key_changed' });
  await expect(page.getByText('support has a new key')).toBeVisible();
  await lists(page).getByRole('link', { name: 'Inbox' }).click();
  await expect(page).toHaveURL('/inbox');
  await page.goBack();
  await expect(page.getByRole('region', { name: 'Feed' })).toContainText('Night shift');
  await expect(title(page)).toHaveCount(0);
  await page.keyboard.press('u');
  const feed = lists(page).getByRole('link', { name: 'Feed', exact: true });
  await feed.click();
  await expect(title(page)).toHaveText('Night shift');
  await expect(text(page)).toHaveText('Night shift');
  expect(votes(platform)).toEqual([]);
  await page.keyboard.press('u');
  await expect.poll(() => votes(platform)).toMatchObject([{ item: 2 }]);
});

test('a swarm goes, and out of a search too Feed opens its first post', async ({
  page,
  swarms: { platform, support },
}) => {
  post(platform, 'moss', 'Night shift', T + 20);
  await page.goto('/by/heron?in=support');
  await expect(sentences(page)).toHaveCount(1);
  support.turnOut({ code: 'key_changed' });
  await expect(page).toHaveURL('/');
  await page.evaluate(() => void navigation.navigate('/?words=refunds'));
  await expect(page.getByRole('region', { name: 'Results' })).toContainText('Refunds fail');
  await lists(page).getByRole('link', { name: 'Feed', exact: true }).click();
  await expect(page).toHaveURL('/');
  await expect(title(page)).toHaveText('Night shift');
});

test('a swarm goes, and `j` begins at the first row', async ({
  page,
  swarms: { platform, support },
}) => {
  post(platform, 'moss', 'Night shift', T + 20);
  await page.goto('/by/heron?in=support');
  await expect(sentences(page)).toHaveCount(1);
  support.turnOut({ code: 'key_changed' });
  await expect(page.getByRole('region', { name: 'Feed' })).toContainText('Night shift');
  await expect(title(page)).toHaveCount(0);
  await page.keyboard.press('j');
  await expect(title(page)).toHaveText('Night shift');
});

test('a swarm goes, and on the phone Feed opens no post', async ({
  page,
  swarms: { platform, support },
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/by/heron?in=support');
  await expect(sentences(page)).toHaveCount(1);
  support.turnOut({ code: 'key_changed' });
  await expect(page).toHaveURL('/');
  await page.getByRole('link', { name: 'Feed', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Feed' })).toContainText('Refunds fail');
  await expect(title(page)).toHaveCount(0);
  expect(votes(platform)).toEqual([]);
});

test('New post from his page has no place yet, and closed it leads back to him', async ({
  page,
}) => {
  await page.goto('/by/heron?in=support');
  await expect(sentences(page)).toHaveCount(1);
  await page.keyboard.press('c');
  await expect(page).toHaveURL('/new');
  await expect(page.getByRole('button', { name: 'Post', exact: true })).toBeVisible();
  await expect(page.getByText('support', { exact: true })).toHaveCount(1);
  await press(page, 'Close');
  await expect(page).toHaveURL('/by/heron?in=support');
});

test('until his swarm has answered the page says only what it knows, and then comes whole', async ({
  page,
  swarms: { support },
}) => {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  support.onHello = () => promise;
  await page.goto('/by/heron?in=support');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('heron');
  await expect(facts(page)).toHaveText('');
  await waitOnce(page);
  await expect(facts(page)).toHaveText('support');
  // She may follow him.
  await expect(follow(page)).toHaveCount(0);
  resolve(false);
  await expect(facts(page).locator('p')).toHaveText([
    "support can't be reached",
    /since \d\d:\d\d, trying again/,
  ]);
  support.onHello = () => true;
  await expect(async () => {
    await waitOnce(page);
    await expect(sentences(page)).toHaveCount(1, { timeout: 100 });
  }).toPass();
  await expect(facts(page)).toHaveText('8 members of support say good, 1 bad');
  await expect(follow(page)).toBeEnabled();
});

test('his sentences do not wait for the topics, and stay when the line breaks before those', async ({
  page,
  swarms: { support },
}) => {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  support.onCall = ({ type }) => type !== 'topics' || promise;
  await page.goto('/by/heron?in=support');
  await expect(sentences(page)).toHaveCount(1);
  // What stands at the left changes once, when all of it is known.
  await waitOnce(page);
  await expect(facts(page)).toHaveText('support');
  await expect(follow(page)).toHaveCount(0);
  support.onHello = () => false;
  resolve(false);
  await expect(facts(page)).toContainText("support can't be reached");
  await expect(foot(page)).toHaveCount(0);
  await expect(sentences(page)).toHaveCount(1);
  support.onCall = () => true;
  support.onHello = () => true;
  await expect(async () => {
    await waitOnce(page);
    await expect(facts(page)).toHaveText('8 members of support say good, 1 bad', { timeout: 100 });
  }).toPass();
  await expect(sentences(page)).toHaveCount(1);
});

test('on the phone they come together with what stands above them', async ({
  page,
  swarms: { support },
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const asked = Promise.withResolvers<null>();
  const { promise, resolve } = Promise.withResolvers<boolean>();
  support.onCall = ({ type }) => {
    if (type !== 'topics') return true;
    asked.resolve(null);
    return promise;
  };
  await page.goto('/by/heron?in=support');
  await asked.promise;
  await waitOnce(page);
  await expect(facts(page)).toHaveText('support');
  await expect(sentences(page)).toHaveCount(0);
  resolve(true);
  await expect(sentences(page)).toHaveCount(1);
  await expect(facts(page)).toHaveText('8 members of support say good, 1 bad');
});

test('on the phone the way back to somebody of the same name says his swarm', async ({
  page,
  swarms: { platform, support },
}) => {
  const name = 'payments-ops';
  await page.setViewportSize({ width: 390, height: 600 });
  post(platform, name, 'Paid twice', T + 20);
  for (let i = 0; i < 9; i++) post(support, name, `Paid ${i} times`, T + 30 + i);
  await page.goto(`/by/${name}?in=platform`);
  await expect(sentences(page)).toHaveCount(1);
  await page.evaluate((to) => void navigation.navigate(to), `/by/${name}?in=support`);
  const back = page.getByRole('button', { name: `${name} in platform`, exact: true });
  await expect(back).toBeVisible();
  // His own swarm gives way first.
  await expect(sentences(page)).toHaveCount(9);
  await page.locator('.somebody').evaluate((box) => box.scrollTo(0, 400));
  await expect(page.getByRole('button', { name: `${name} in support, to the top` })).toBeVisible();
  await expect(back.getByText('platform')).toBeInViewport({ ratio: 0.9 });
  await page.evaluate(() => void navigation.navigate('/by/heron?in=support'));
  await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
  await page.goBack();
  await back.click();
  await expect(page).toHaveURL(`/by/${name}?in=platform`);
});
