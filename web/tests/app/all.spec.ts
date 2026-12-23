// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Locator, type Page } from '@playwright/test';
import { Server } from '../board/server';
import { letIn, press, T, test, waitOnce } from '../board/swarms';
import { later } from '../press';

const store = (server: Server, title: string, at: number, up = 0) => {
  const item = server.store('heron', null, title, ['talk'], T + at);
  item.votes = { up, down: 0, mine: 'none' };
  server.ranks.set(item.item, up);
  return item.item;
};
const post = (page: Page) => page.getByRole('region', { name: 'Open post' });
const title = (page: Page) => post(page).getByRole('heading', { level: 1 });
/** The title and the first words are there before it, when the post is not read yet and takes no
 * vote. */
const text = (page: Page) => post(page).locator('.markdown > :not(.first)');
const lists = (page: Page) => page.getByRole('navigation', { name: 'Lists' });
const row = (page: Page, name: string) => page.locator('section.list').getByRole('link', { name });
const reply = (page: Page) => page.getByRole('textbox', { name: /^Reply/ });
/** Without loading the page anew. */
const goTo = (page: Page, address: string) =>
  page.evaluate(async (address) => void (await navigation.navigate(address).finished), address);
/** The page hears of it from the browser. */
const signOutElsewhere = (page: Page, swarm: string) =>
  page.evaluate((swarm) => {
    const key = `name/${swarm}`;
    localStorage.removeItem(key);
    window.dispatchEvent(new StorageEvent('storage', { key, oldValue: 'dana', newValue: null }));
  }, swarm);
/** With a third swarm the page stays that of several when one goes. */
async function joinOffice(page: Page): Promise<void> {
  await new Server('office').open(page);
  await page.addInitScript(() => localStorage.setItem('name/office', 'dana'));
}
const votes = ({ calls }: Server) => calls.filter(({ type }) => type === 'vote');
const said = ({ calls }: Server) => calls.filter(({ type }) => type === 'comment');

test('two posts with one number: each opens, and is answered, in its own swarm', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Promises', 2);
  await page.goto('/');
  await expect(title(page)).toHaveText('Promises');
  await expect(page).toHaveURL('/');
  await row(page, 'Refunds fail').click();
  await expect(page).toHaveURL('/?in=platform&item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  await row(page, 'Promises').click();
  await expect(page).toHaveURL('/?in=support&item=1');
  await expect(page.getByRole('textbox', { name: 'Reply to heron in support' })).toBeVisible();
  await reply(page).fill('I can call them');
  await reply(page).press('Control+Enter');
  await expect.poll(() => said(support).length).toBe(1);
  expect(said(platform)).toEqual([]);
});

test('replies begun on both stand each in its own row, and go each to its own swarm', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Promises', 2);
  await page.goto('/?in=support&item=1');
  await reply(page).fill('For support');
  await expect(row(page, 'Refunds fail')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('j');
  await expect(title(page)).toHaveText('Refunds fail');
  await expect(reply(page)).toHaveValue('');
  await expect(row(page, 'Promises')).toContainText('For support');
  await expect(row(page, 'Refunds fail')).not.toContainText('For support');
  await reply(page).fill('For platform');
  await reply(page).press('Control+Enter');
  await expect.poll(() => said(platform)).toMatchObject([{ body: 'For platform' }]);
  await row(page, 'Promises').click();
  await expect(reply(page)).toHaveValue('For support');
  await reply(page).press('Control+Enter');
  await reply(page).press('Control+Enter');
  await expect.poll(() => said(support)).toMatchObject([{ body: 'For support' }]);
  expect(said(platform)).toHaveLength(1);
});

test('she follows fifty in the swarm of the open post: the way to all of them leads there', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 2);
  store(support, 'Promises', 1);
  support.followedTopics = Array.from({ length: 50 }, (_, index) => `topic-${index}`);
  await page.goto('/?in=support&item=1');
  await expect(title(page)).toHaveText('Promises');
  await post(page).getByRole('button', { name: 'Follow this post' }).click();
  await post(page).getByRole('link', { name: 'See them all' }).click();
  await expect(page).toHaveURL('/s/support/following');
  await expect(page.getByRole('heading', { name: 'Following', level: 1 })).toBeVisible();
});

test('while the swarm of the address is late nothing else opens in its place', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Promises', 2);
  const { promise, resolve } = Promise.withResolvers<boolean>();
  support.onHello = () => promise;
  await page.goto('/?in=support&item=1');
  await expect(async () => {
    await waitOnce(page);
    await expect(row(page, 'Refunds fail')).toBeVisible({ timeout: 100 });
  }).toPass();
  await expect(title(page)).toHaveCount(0);
  resolve(true);
  await expect(title(page)).toHaveText('Promises');
});

test('her name is of the swarm she was in last here, whatever another tab opens', async ({
  page,
  swarms: { support },
}) => {
  support.name = 'dana-2';
  await page.addInitScript(() => localStorage.setItem('name/support', 'dana-2'));
  await page.goto('/');
  await lists(page).getByRole('link', { name: 'platform' }).click();
  await expect(page).toHaveURL('/s/platform/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('last'))).toBe('platform');
  await page.evaluate(() => localStorage.setItem('last', 'support'));
  await page.goBack();
  await expect(page).toHaveURL('/');
  await expect(lists(page).getByRole('link', { name: 'dana', exact: true })).toBeVisible();
});

test('the feed is lit and no swarm, and New post knows only what is open', async ({
  page,
  swarms: { support },
}) => {
  store(support, 'Promises', 2);
  await page.goto('/?in=support&item=1');
  await expect(title(page)).toHaveText('Promises');
  await expect(lists(page).locator('[aria-current]')).toHaveText(['Feed']);
  await expect(lists(page).getByRole('link', { name: 'Feed' })).toHaveAttribute('href', '/');
  await expect(page.getByRole('link', { name: 'New post' })).toHaveAttribute(
    'href',
    '/new?in=support&item=1',
  );
  await lists(page).getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('button', { name: 'Sign out of both' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^New password/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('c');
  await expect(page).toHaveURL('/new?in=support&item=1');
});

test('from one swarm the feed leads back to all, and lets in what waits there', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Promises', 2);
  await page.goto('/');
  await expect(title(page)).toHaveText('Promises');
  await lists(page).getByRole('link', { name: 'support' }).click();
  await expect(page.locator('section.list h1')).toHaveText('support');
  const marked = lists(page).locator('[aria-current]');
  await expect(marked).toHaveText(['support']);
  await expect(marked).toHaveAttribute('aria-current', 'page');
  await lists(page).getByRole('link', { name: 'Inbox' }).click();
  await expect(marked).toHaveText(['Inbox', 'support']);
  await expect(marked.last()).toHaveAttribute('aria-current', 'true');
  store(platform, 'Meanwhile', 3);
  await expect(lists(page).getByRole('link', { name: 'platform, 1 new' })).toBeVisible();
  await lists(page).getByRole('link', { name: 'Feed' }).click();
  await expect(page).toHaveURL('/');
  await expect(row(page, 'Meanwhile')).toBeVisible();
  await expect(title(page)).toHaveText('Promises');
});

test('from a page that she opened from the feed of all, the way back leads there', async ({
  page,
  swarms: { support },
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  store(support, 'Promises', 2);
  await page.goto('/s/support/');
  await page.getByRole('link', { name: 'Feed', exact: true }).click();
  await expect(page).toHaveURL('/');
  await page.getByRole('link', { name: 'New post' }).click();
  await expect(page).toHaveURL('/new');
  await press(page, 'Close');
  await expect(page).toHaveURL('/');
  await page.evaluate(() => void navigation.navigate('/s/support/by/heron'));
  await press(page, 'Feed');
  await expect(page).toHaveURL('/');
});

test('what she opened from behind her bird leads back there, but her own page and New post do not', async ({
  page,
  swarms: { platform, support },
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  support.name = 'dana-s';
  await page.addInitScript(() => localStorage.setItem('name/support', 'dana-s'));
  store(support, 'Promises', 2);
  store(platform, 'Refunds fail', 1);
  for (const { feeds } of [platform, support])
    feeds.set('following', { topics: [], authors: ['heron'], posts: [], everything: false });
  const hers = page.getByRole('region', { name: 'Yours' });
  const open = () => page.getByRole('button', { name: /, yours/ }).click();
  await page.goto('/s/support/');
  await open();
  await hers.getByRole('link', { name: /^heron/ }).click();
  await expect(page).toHaveURL('/s/support/by/heron');
  await expect(hers).toHaveCount(0);
  await press(page, 'dana-s');
  await expect(hers).toBeVisible();

  await hers.getByRole('link', { name: /^dana-s/ }).click();
  await press(page, 'support');
  await expect(page).toHaveURL('/s/support/');
  await expect(hers).toHaveCount(0);

  await open();
  await page.getByRole('link', { name: 'New post' }).click();
  await press(page, 'Close');
  await expect(page).toHaveURL('/s/support/');
  await expect(hers).toHaveCount(0);

  // At the feed of all it is the name in the swarm she was in last, and once she comes back that is another.
  await page.getByRole('link', { name: 'Feed', exact: true }).click();
  await open();
  await expect(hers.locator('.her b')).toHaveText('dana-s');
  await hers.getByRole('link', { name: 'heron in platform' }).click();
  await press(page, 'dana');
  await expect(page).toHaveURL('/');
  await expect(hers.locator('.her b')).toHaveText('dana');
});

test('on the phone the heading behind her bird opens Following, a row its feed, and both lead back there', async ({
  page,
  swarms: { support },
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const about = { topics: ['talk'], authors: [], posts: [], everything: false };
  store(support, 'Promises', 2);
  support.feeds.set('following', about);
  support.feeds.set('morning', about);
  const hers = page.getByRole('region', { name: 'Yours' });
  await page.goto('/s/support/');
  await page.getByRole('button', { name: /^dana, yours/ }).click();
  for (const [name, address] of [
    ['Following', '/s/support/following'],
    ['morning', '/s/support/feed/morning'],
  ] as const) {
    await hers.getByRole('link', { name }).click();
    await expect(page).toHaveURL(address);
    await expect(row(page, 'Promises')).toBeVisible();
    await press(page, 'dana');
    await expect(hers).toBeVisible();
  }
  // From a post to whoever wrote it, and back: the page is made anew while the post lies open.
  await hers.getByRole('link', { name: 'morning' }).click();
  await row(page, 'Promises').click();
  await post(page).getByRole('link', { name: 'heron' }).first().click();
  await expect(page).toHaveURL('/s/support/by/heron');
  await page.goBack();
  await expect(title(page)).toHaveText('Promises');
  await page.goBack();
  await press(page, 'dana');
  await expect(hers).toBeVisible();
});

test('on the phone a topic has a way back only if it was opened from behind her bird, and keeps it', async ({
  page,
  swarms: { support },
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  store(support, 'Promises', 2);
  support.followedTopics = ['talk'];
  const hers = page.getByRole('region', { name: 'Yours' });
  const way = page.locator('section.list').getByRole('button', { name: 'dana', exact: true });
  const name = page.locator('section.list h1');
  const go = (address: string) =>
    page.evaluate((address) => void navigation.navigate(address), address);
  await page.goto('/s/support/');
  await go('/s/support/topic/talk');
  await expect(name).toHaveText('talk');
  await expect(way).toHaveCount(0);

  await go('/s/support/');
  await expect(name).toHaveText('support');
  await page.getByRole('button', { name: /^dana, yours/ }).click();
  await hers.getByRole('link', { name: 'talk' }).click();
  await expect(page).toHaveURL('/s/support/topic/talk');
  await expect(way).toBeVisible();
  await row(page, 'Promises').click();
  await post(page).getByRole('link', { name: 'heron' }).first().click();
  await expect(page).toHaveURL('/s/support/by/heron');
  await page.goBack();
  await expect(title(page)).toHaveText('Promises');
  await page.goBack();
  await way.click();
  await expect(hers).toBeVisible();
});

test('on the phone too the feed of one swarm has its name, and so has the way back to it', async ({
  page,
  swarms: { support },
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  store(support, 'Promises', 2);
  await page.goto('/s/support/');
  await expect(page.locator('section.list h1')).toHaveText('support');
  const bar = page.getByRole('navigation', { name: 'Pages' });
  await expect(bar.getByRole('link', { name: 'Feed' })).toHaveAttribute('href', '/');
  await expect(bar.locator('[aria-current]')).toHaveCount(0);
  await row(page, 'Promises').click();
  await press(page, 'support');
  await expect(page).toHaveURL('/s/support/');
});

test('a late swarm brings one that belongs between those shown: after `n` the next `j` leads to that one, and not to the top of the list', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Old', 1);
  store(platform, 'Newest', 9);
  store(support, 'Between', 5);
  let answer = () => {};
  const isLet = new Promise<boolean>((resolve) => (answer = () => resolve(true)));
  support.onCall = () => isLet;
  await page.goto('/');
  await expect(async () => {
    await page.clock.runFor(1000);
    await expect(title(page)).toHaveText('Newest', { timeout: 100 });
  }).toPass();
  support.onCall = () => true;
  answer();
  await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();
  await expect(title(page)).toHaveText('Newest');
  await page.keyboard.press('n');
  await expect(title(page)).toHaveText('Newest');
  await expect(row(page, 'Between')).toBeVisible();
  await page.keyboard.press('j');
  await expect(title(page)).toHaveText('Between');
});

test('the open post stays while the list grows, and `j` leads to the new one of that swarm', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Promises', 3);
  await page.goto('/');
  await expect(title(page)).toHaveText('Promises');
  store(platform, 'Between', 2);
  store(support, 'Newest of all', 4);
  await expect(page.getByRole('button', { name: '2 new' })).toBeVisible();
  await page.keyboard.press('n');
  await expect(row(page, 'Newest of all')).toBeVisible();
  await expect(title(page)).toHaveText('Promises');
  await page.keyboard.press('j');
  await expect(page).toHaveURL('/?in=support&item=2');
  await expect(title(page)).toHaveText('Newest of all');
});

test('back from a swarm: the same rows, the same post, and how far she had read', async ({
  page,
  swarms: { platform, support },
}) => {
  for (let at = 1; at <= 30; at += 1) store(at % 2 ? platform : support, `Post ${at}`, at);
  await page.goto('/');
  await row(page, 'Post 12').click();
  await expect(title(page)).toHaveText('Post 12');
  const box = page.locator('section.list .rows');
  const top = await box.evaluate((rows) => rows.scrollTop);
  expect(top).toBeGreaterThan(0);
  const before = await box
    .getByRole('link')
    .evaluateAll((rows) => rows.map((one) => one.textContent));
  await lists(page).getByRole('link', { name: 'support' }).click();
  await expect(page).toHaveURL('/s/support/');
  await expect(row(page, 'Post 30')).toBeVisible();
  store(support, 'Meanwhile', 40);
  await page.goBack();
  await expect(title(page)).toHaveText('Post 12');
  expect(await box.evaluate((rows) => rows.scrollTop)).toBe(top);
  await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();
  expect(
    await box.getByRole('link').evaluateAll((rows) => rows.map((one) => one.textContent)),
  ).toEqual(before);
  await press(page, '1 new');
  await expect(row(page, 'Meanwhile')).toBeVisible();
  await expect(title(page)).toHaveText('Post 12');
});

test('far down in the feed `n` with nothing new, and the feed in the side, take no row away and leave her where she is', async ({
  page,
  swarms: { platform, support },
}) => {
  for (let at = 1; at <= 90; at += 1) store(at % 2 ? platform : support, `Post ${at}`, at);
  await page.goto('/');
  const box = page.locator('section.list .rows');
  const all = box.locator('a[data-item]');
  await expect(all).toHaveCount(50);
  await all.last().scrollIntoViewIfNeeded();
  await expect(all).toHaveCount(90);
  await all.nth(80).click();
  await expect(title(page)).toHaveText('Post 10');
  const top = await box.evaluate((rows) => rows.scrollTop);
  await page.keyboard.press('n');
  await expect(all).toHaveCount(90);
  expect(await box.evaluate((rows) => rows.scrollTop)).toBe(top);
  await lists(page).getByRole('link', { name: 'Inbox' }).click();
  await expect(all).toHaveCount(0);
  await lists(page).getByRole('link', { name: 'Feed', exact: true }).click();
  await expect(all).toHaveCount(90);
  expect(await box.evaluate((rows) => rows.scrollTop)).toBe(top);
});

test('a scroll that is said only once the page has gone does not move her place in the post', async ({
  page,
  swarms: { support },
}) => {
  const talk = store(support, 'Promises', 1);
  for (let at = 2; at <= 40; at += 1) support.store('moss', talk, `Number ${at}`, [], T + at);
  await page.goto('/s/support/?item=1');
  const box = page.locator('section.post .scroll');
  await expect(post(page).getByText('Number 40', { exact: true })).toBeAttached();
  const top = () => box.evaluate((box) => box.scrollTop);
  await box.hover();
  await page.mouse.wheel(0, 300);
  await expect.poll(top).toBe(300);
  const gone = await box.elementHandle();
  await page.evaluate(() => void navigation.navigate('/'));
  await expect(page.locator('section.list h1')).toHaveText('Feed');
  await gone?.dispatchEvent('scroll');
  await page.goBack();
  await expect.poll(top).toBe(300);
});

test('a swarm refuses her: no door stands before the others, and no other post opens by itself', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Promises', 2);
  await page.goto('/');
  await expect(title(page)).toHaveText('Promises');
  support.turnOut({ code: 'key_changed' });
  await expect(row(page, 'Promises')).toHaveCount(0);
  await expect(title(page)).toHaveCount(0);
  await expect(row(page, 'Refunds fail')).toBeVisible();
  await page.keyboard.press('u');
  await row(page, 'Refunds fail').click();
  await expect(title(page)).toHaveText('Refunds fail');
  expect(platform.calls.filter(({ type }) => type === 'vote')).toEqual([]);
});

test('turned out and let in again: the posts of that swarm stand among the others again', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Promises', 2);
  await page.route('**/s/support/return', (route) => {
    support.refusal = null;
    const json = { type: 'welcome', swarm: 'support', name: 'dana', takes_files: true };
    return route.fulfill({ json });
  });
  await page.goto('/');
  await expect(title(page)).toHaveText('Promises');
  support.turnOut({ code: 'key_changed' });
  await expect(row(page, 'Promises')).toHaveCount(0);
  await lists(page).getByRole('link', { name: 'support' }).click();
  await page.getByLabel('The new key').fill(`qualm_key_${'9c'.repeat(32)}`);
  await page.getByLabel('The new key').press('Enter');
  await expect(async () => {
    await waitOnce(page);
    await expect(title(page)).toHaveText('Promises', { timeout: 100 });
  }).toPass();
  await page.goBack();
  await expect(page).toHaveURL('/');
  await expect(row(page, 'Refunds fail')).toBeVisible();
  await expect(row(page, 'Promises')).toBeVisible();
});

test('let in at the door of a new swarm: what stands in the pages of all is made anew with it, and what she had open stays', async ({
  page,
  swarms: { platform, support },
}) => {
  const office = new Server('office');
  await office.open(page);
  await page.addInitScript(() => {
    if (localStorage.getItem('name/office')) return;
    localStorage.setItem('name/office', 'dana');
    localStorage.removeItem('name/support');
  });
  store(platform, '@dana the refunds', 1);
  store(office, 'The room is taken', 2);
  store(support, '@dana the export', 3);
  store(support, '@dana the invoice', 4);
  support.refusal = { code: 'bad_credential' };
  await page.route('**/join', (route) => {
    support.refusal = null;
    const json = { type: 'welcome', swarm: 'support', name: 'dana', takes_files: true };
    return route.fulfill({ json });
  });
  const list = page.locator('section.list');

  await page.goto('/inbox');
  await expect(title(page)).toHaveText('@dana the refunds');
  await expect(text(page)).toHaveText('@dana the refunds');
  await lists(page).getByRole('link', { name: 'Feed' }).click();
  await row(page, 'The room is taken').click();
  await expect(title(page)).toHaveText('The room is taken');
  await goTo(page, '/enter');
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('dana');
  await page.getByLabel('The key you were given').fill(`qualm_key_${'9c'.repeat(32)}`);
  await press(page, 'Join');
  await press(page, 'Come in as dana');
  await page.getByRole('button', { name: 'Go in' }).press('Enter');
  await press(page, 'It is saved, go in');
  await page.clock.runFor(2_000);
  await expect(title(page)).toHaveText('@dana the invoice');
  store(support, 'Promises', 5, 2);
  await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL('/?in=office&item=1');
  const groups =
    /For you.*the invoice.*the export.*From each swarm.*Promises.*Newest.*the refunds/s;
  await expect(list).toHaveText(groups);
  await expect(page.getByRole('button', { name: /new$/ })).toHaveCount(0);
  await expect(title(page)).toHaveText('The room is taken');
  await goTo(page, '/inbox');
  await expect(list).toHaveText(/New post.*New.*the invoice.*the export.*Earlier.*the refunds/s);
});

test('the swarm she was in last refuses her from the start: the page stands there all the same', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.refusal = { code: 'key_changed' };
  store(support, 'Promises', 2);
  await page.goto('/');
  await expect(title(page)).toHaveText('Promises');
  await expect(lists(page).getByRole('link', { name: 'dana' })).toBeVisible();
});

test('somebody else signs in there: what she has thrown away under the open post is not his', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Promises', 2);
  await page.goto('/?in=support&item=1');
  await reply(page).fill('Mine, and not yet sent');
  await row(page, 'Refunds fail').click();
  await expect(title(page)).toHaveText('Refunds fail');
  await row(page, 'Promises').click();
  await press(page, 'Throw it away');
  await expect(page.getByRole('button', { name: 'Bring it back' })).toBeVisible();
  support.name = 'moss';
  await page.evaluate(() => localStorage.setItem('name/support', 'moss'));
  await support.cut();
  await expect(async () => {
    await waitOnce(page);
    expect(support.visitors).toBe(1);
  }).toPass();
  await expect(title(page)).toHaveText('Promises');
  await expect(page.getByRole('button', { name: 'Bring it back' })).toHaveCount(0);
});

test('a swarm that nobody hears says so in place of its number, also behind her bird', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Promises', 2);
  await page.goto('/s/support/');
  await expect(title(page)).toHaveText('Promises');
  await lists(page).getByRole('link', { name: 'platform' }).click();
  await expect(title(page)).toHaveText('Refunds fail');
  store(support, 'Meanwhile', 3);
  const inSide = lists(page).getByRole('link', { name: /^support/ });
  await expect(inSide).toHaveAccessibleName('support, 1 new');
  await support.stayCut();
  await expect(inSide).toHaveAccessibleName('support, no connection');
  await expect(inSide.getByText('no connection')).toBeVisible();
  await letIn(page, support);
  await expect(inSide).toHaveAccessibleName('support, 1 new');

  support.turnOut({ code: 'key_changed' });
  await expect(inSide).toHaveAccessibleName('support, new key');
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(
    lists(page).getByRole('button', { name: 'Following and swarms, support: new key' }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: /^dana/ }).click();
  const hers = page.getByRole('region', { name: 'Yours' });
  await expect(hers.getByRole('link', { name: 'support, new key' })).toBeVisible();

  await platform.stayCut();
  await expect(hers.getByRole('link', { name: 'platform, no connection' })).toBeVisible();
});

test('what stands in the side of a swarm that nobody hears goes one step darker, and nothing else', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.store('heron', null, 'Refunds fail', ['refunds'], T + 1);
  support.store('heron', null, 'Promises', ['promises'], T + 2);
  for (const server of [platform, support]) server.speaking = ['heron'];
  support.followedTopics = ['answers'];
  await page.goto('/');
  const link = (name: RegExp) => lists(page).getByRole('link', { name });
  const colours = () =>
    Promise.all(
      [/^refunds/, /^platform/, /^promises/, /^answers/, /^support/].map((name) =>
        link(name).evaluate((row) => getComputedStyle(row).color),
      ),
    );
  await expect(link(/^answers/)).toBeVisible();
  await expect(link(/^promises/)).toBeVisible();
  await expect(link(/^refunds/)).toBeVisible();
  const [as] = await colours();
  expect(await colours()).toEqual([as, as, as, as, as]);
  await support.stayCut();
  await expect(link(/^support, no connection/)).toBeVisible();
  const [, , quiet] = await colours();
  expect(quiet).not.toBe(as);
  expect(await colours()).toEqual([as, as, quiet, quiet, quiet]);
  await letIn(page, support);
  await expect.poll(colours).toEqual([as, as, as, as, as]);
});

test('in the strip a long word breaks in its middle, and the search of the browser finds it whole', async ({
  page,
  swarms: { platform, support },
}) => {
  const breaks = {
    documentation: ['documen', 'tation'],
    notifications: ['notifications'],
    'release-notes-42': ['release-', 'notes-42'],
    'commercial-warehouse-management1': ['commercial-', 'warehouse-', 'manage', 'ment1'],
    refunds: ['refunds'],
  };
  for (const [at, name] of Object.keys(breaks).entries())
    platform.store('heron', null, 'Hours', [name], T + at);
  support.store('heron', null, 'Hours', ['refunds'], T + 9);
  for (const server of [platform, support]) server.speaking = ['heron-of-the-northern-lakes'];
  await page.setViewportSize({ width: 1024, height: 1200 });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  const linesOf = (part: Element) => {
    const lines = new Map<number, string>();
    const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode as Text;
      for (let at = 0; at < text.length; at += 1) {
        const letter = new Range();
        letter.setStart(text, at);
        letter.setEnd(text, at + 1);
        const { top } = letter.getBoundingClientRect();
        lines.set(top, (lines.get(top) ?? '') + letter.toString());
      }
    }
    return [...lines.values()].map((line) => line.trim()).filter(Boolean);
  };
  for (const [name, lines] of Object.entries(breaks)) {
    const topic = lists(page).getByRole('link', { name: new RegExp(`^${name}[, ]`) });
    await expect(topic.first()).toBeVisible();
    expect(await topic.first().locator('.name').evaluate(linesOf)).toEqual(lines);
    const isFound = await page.evaluate((name) => {
      const find = Reflect.get(window, 'find') as (text: string) => boolean;
      getSelection()?.removeAllRanges();
      return find.call(window, name);
    }, name);
    expect(isFound).toBe(true);
  }
  const isWhole = (rows: Element) =>
    [...rows.querySelectorAll('a')].every(
      (row) => row.getBoundingClientRect().right <= rows.getBoundingClientRect().right,
    );
  expect(await lists(page).locator('.moving').evaluate(isWhole)).toBe(true);
  // The name of a bird moves nothing.
  const row = lists(page).getByRole('link', { name: /^documentation/ });
  const before = await row.boundingBox();
  await row.locator('.seat').hover();
  await expect(row.locator('.who')).toBeVisible();
  expect(await row.boundingBox()).toEqual(before);
});

test('payments moves in one swarm and is followed in another: both rows say which, and in platform there is one', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.store('heron', null, 'Refunds fail', ['payments'], T + 1);
  platform.followedTopics = ['payments'];
  support.store('heron', null, 'Promises', ['payments', 'promises'], T + 2);
  support.speaking = ['heron', 'moss'];
  const long = new Server('the-support-desk-of-the-platform');
  long.store('heron', null, 'Hours', ['payments'], T);
  long.speaking = ['heron', 'moss', 'tern-lead'];
  await long.open(page);
  await page.addInitScript(() =>
    localStorage.setItem('name/the-support-desk-of-the-platform', 'dana'),
  );
  await page.goto('/');
  const named = lists(page).getByRole('link', { name: /^payments/ });
  await expect(named).toHaveText([
    /^\s*payments\s*3\s*the-support-desk-of-the-platform\s*$/,
    /^\s*payments\s*2\s*support\s*$/,
    'paymentsplatform',
  ]);
  const isCut = (one: Element) => one.scrollWidth > one.clientWidth;
  for (const swarm of await named.locator('.swarm').all())
    expect(await swarm.evaluate(isCut)).toBe(false);
  // It takes no bird its place, and stands as close below the name as in Following.
  const below = await named.first().evaluate((row) => {
    const middleOf = (one: Element | null) => {
      const { top = 0, bottom = 0 } = one?.getBoundingClientRect() ?? {};
      return (top + bottom) / 2;
    };
    const line = middleOf(row.querySelector('.name'));
    const birds = [...row.querySelectorAll('.seat')].map((bird) => middleOf(bird) - line);
    const text = document.createRange();
    text.selectNodeContents(row.querySelector('.swarm') ?? row);
    const { top = 0, bottom = 0 } = text.getClientRects()[0] ?? {};
    return { birds, swarm: (top + bottom) / 2 - line };
  });
  expect(below).toEqual({ birds: [0, 0, 0], swarm: 20 });
  // Its line counts: before a swarm falls out below, Moving gives way.
  const isOver = () =>
    lists(page)
      .locator('.lists')
      .evaluate((all) => all.scrollHeight > all.clientHeight && !all.matches('.scrolls'));
  for (let height = 720; height > 400; height -= 10) {
    await page.setViewportSize({ width: 1440, height });
    await expect.poll(isOver, String(height)).toBe(false);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(named.nth(1)).toHaveAccessibleName(
    'payments in support, 2 names in the last hour, last heron, moss',
  );
  await expect(named.last()).toHaveAccessibleName('payments in platform');
  await expect(lists(page).getByRole('link', { name: /^promises/ })).toHaveText('promises 2');
  await expect(lists(page).locator('[aria-current]')).toHaveText(['Feed']);

  await named.last().click();
  await expect(page).toHaveURL('/s/platform/topic/payments');
  await expect(named).toHaveText(['payments']);
  await expect(lists(page).locator('[aria-current="page"]')).toHaveText(['payments']);
});

test('the word for a swarm with a long name stands below it, but no row changes its height under her hand', async ({
  page,
}) => {
  const long = new Server('customer-support-eu');
  await long.open(page);
  await new Server('the-support-desk-of-the-platform').open(page);
  await page.addInitScript(() => {
    localStorage.setItem('name/customer-support-eu', 'dana');
    localStorage.setItem('name/the-support-desk-of-the-platform', 'dana');
  });
  await page.goto('/');
  const row = lists(page).getByRole('link', { name: /^customer-support/ });
  const height = async () => (await row.boundingBox())?.height;
  const heard = () => expect(row).toHaveAccessibleName('customer-support-eu');
  const lost = () => expect(row).toHaveAccessibleName('customer-support-eu, no connection');
  // WebKit tells the page of the pointer only a little later.
  const pointAtSide = async () => {
    const isTold = lists(page).evaluate(
      (side) =>
        new Promise<void>((done) =>
          side.addEventListener('pointerenter', () => done(), { once: true }),
        ),
    );
    await lists(page).hover();
    await isTold;
  };
  await heard();
  // Before she is let in there is no line to cut.
  await expect.poll(() => long.visitors).toBe(1);
  expect(await height()).toBe(32);
  const longest = lists(page).getByRole('link', { name: /^the-support-desk/ });
  expect((await longest.boundingBox())?.height).toBe(52);
  await long.stayCut();
  await lost();
  expect(await height()).toBe(48);
  await pointAtSide();
  await letIn(page, long);
  await heard();
  expect(await height()).toBe(48);
  await page.mouse.move(800, 400);
  await expect.poll(height).toBe(32);

  await pointAtSide();
  await long.stayCut();
  await lost();
  await expect(row).toContainText('no connection');
  expect(await height()).toBe(32);
  await page.mouse.move(800, 400);
  await expect.poll(height).toBe(48);
});

test('the row that had the focus is gone with its swarm: the other rows still make room', async ({
  page,
  swarms: { support },
}) => {
  const long = new Server('customer-support');
  await long.open(page);
  await page.addInitScript(() => localStorage.setItem('name/customer-support', 'dana'));
  store(support, 'Promises', 1);
  support.speaking = ['heron'];
  await page.goto('/');
  const topic = lists(page).getByRole('link', { name: /^talk/ });
  await expect(topic).toBeVisible();
  // Firefox and WebKit do not tell of it either.
  await page.evaluate(() =>
    window.addEventListener('focusout', (event) => event.stopImmediatePropagation(), true),
  );
  await lists(page).getByRole('link', { name: 'Feed' }).focus();
  await page.keyboard.press('Tab');
  await topic.focus();
  expect(await topic.evaluate((row) => row.matches(':focus-visible'))).toBe(true);
  support.turnOut({ code: 'key_changed' });
  await expect(topic).toHaveCount(0);
  await long.stayCut();
  const row = lists(page).getByRole('link', { name: 'customer-support, no connection' });
  await expect.poll(async () => (await row.boundingBox())?.height).toBe(48);
});

/** The window is just high enough for four topics that move and `answers`, which she follows, and the page
 * knows it. */
async function leaveNoRoom(page: Page): Promise<void> {
  const box = lists(page).locator('.lists');
  const room = () =>
    box.evaluate((all) => {
      const last = all.lastElementChild as HTMLElement;
      const end =
        last.offsetTop + last.offsetHeight + parseFloat(getComputedStyle(all).paddingBottom);
      return all.clientHeight - end;
    });
  await expect(lists(page).getByRole('link', { name: 'answers' })).toBeVisible();
  await expect(moving(page)).toHaveCount(4);
  await page.setViewportSize({ width: 1280, height: 720 - (await room()) });
  await expect.poll(room).toBe(0);
  // WebKit tells of the new height only later, and with that Moving is made anew.
  await box.evaluate((all) => new Promise((done) => new ResizeObserver(done).observe(all)));
  await expect(moving(page)).toHaveCount(4);
}
const moving = (page: Page) => lists(page).locator('.moving').getByRole('link');
/** The line is back, and the page has heard what she follows there. */
async function comeBack(page: Page, server: Server): Promise<void> {
  const asked = () => server.calls.filter(({ type }) => type === 'subscriptions').length;
  const before = asked();
  // After a second break the pause is up to 2 s.
  await expect(async () => {
    await waitOnce(page);
    expect(asked()).toBe(before + 1);
  }).toPass();
  await waitOnce(page);
}

test('Moving gives way for a word below its swarm, and comes back only when it is made anew', async ({
  page,
  swarms: { platform },
}) => {
  const long = new Server('customer-support');
  long.followedTopics = ['answers'];
  await long.open(page);
  await page.addInitScript(() => localStorage.setItem('name/customer-support', 'dana'));
  for (const topic of ['payments', 'refunds', 'pricing', 'incidents'])
    platform.store('heron', null, topic, [topic]);
  platform.speaking = ['heron'];
  await page.goto('/');
  await leaveNoRoom(page);
  await long.cut();
  await expect(moving(page)).toHaveCount(3);
  await comeBack(page, long);
  await expect(
    lists(page).getByRole('link', { name: 'customer-support', exact: true }),
  ).toBeVisible();
  await expect(moving(page)).toHaveCount(3);
  await lists(page).getByRole('link', { name: 'platform' }).click();
  await lists(page).getByRole('link', { name: 'Feed' }).click();
  await expect(moving(page)).toHaveCount(4);
});

test('she follows a topic more in another tab, and then one less: Moving gives way for its row, and comes back', async ({
  page,
  swarms: { platform, support },
}) => {
  support.followedTopics = ['answers'];
  for (const topic of ['payments', 'refunds', 'pricing', 'incidents'])
    platform.store('heron', null, topic, [topic]);
  platform.speaking = ['heron'];
  await page.goto('/');
  await leaveNoRoom(page);
  const row = lists(page).getByRole('link', { name: 'releases' });
  // The page asks for it when its line is back.
  support.followedTopics = ['answers', 'releases'];
  await support.cut();
  await comeBack(page, support);
  await expect(row).toBeVisible();
  await expect(moving(page)).toHaveCount(3);
  support.followedTopics = ['answers'];
  await support.cut();
  await comeBack(page, support);
  await expect(row).toHaveCount(0);
  await expect(moving(page)).toHaveCount(4);
});

test('with the phone nothing opens by itself, and the open post says its swarm', async ({
  page,
  swarms: { support },
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  store(support, 'Promises', 2);
  await page.goto('/');
  await expect(row(page, 'Promises')).toBeVisible();
  await expect(title(page)).toHaveCount(0);
  await row(page, 'Promises').click();
  await expect(post(page).getByText('support', { exact: true })).toBeVisible();
  await press(page, 'Feed');
  await expect(page).toHaveURL('/');
  await expect(title(page)).toHaveCount(0);
});

test('a password that may be nowhere else: the page waits for nobody, and once she is in there it is asked for', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  await page.addInitScript(() => localStorage.setItem('of/support/dana/unsaved', ''));
  const { promise, resolve } = Promise.withResolvers<boolean>();
  support.onHello = () => promise;
  await page.goto('/');
  await expect(async () => {
    await waitOnce(page);
    await expect(title(page)).toHaveText('Refunds fail', { timeout: 100 });
  }).toPass();
  resolve(true);
  await expect(page.getByText('Did you save your password?')).toBeVisible();
  await expect(title(page)).toHaveCount(0);
  await press(page, 'It is saved, go in');
  // The door takes a moment to go.
  await waitOnce(page);
  await expect(title(page)).toHaveText('Refunds fail');
  await expect(page).toHaveURL('/');
});

test('a new password made at that question stays until she goes on, also if the swarm refuses her then', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  await page.addInitScript(() => localStorage.setItem('of/support/dana/unsaved', ''));
  await page.goto('/');
  await press(page, 'Make a new one');
  const made = page.getByLabel('Your new password');
  await expect(made).toBeVisible();
  const password = await made.inputValue();
  support.turnOut({ code: 'key_changed' });
  for (let seconds = 0; seconds < 5; seconds += 1) {
    await waitOnce(page);
    await expect(made).toHaveValue(password);
  }
  await expect(title(page)).toHaveCount(0);
});

test('closing the page asks for words that are kept nowhere, and otherwise not', async ({
  page,
  swarms: { support },
}) => {
  store(support, 'Promises', 2);
  await page.goto('/?in=support&item=1');
  await expect(title(page)).toHaveText('Promises');
  const asks = () =>
    page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
  expect(await asks()).toBe(false);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await reply(page).fill('Kept nowhere');
  await expect.poll(asks).toBe(true);
});

test('nothing can be reached: the foot of the list says since when', async ({
  page,
  swarms: { platform, support },
}) => {
  for (const server of [platform, support]) server.onHello = () => false;
  await page.goto('/');
  await expect(page.getByText(/^No connection since/)).toBeVisible();
});

for (const [address, width] of [
  ['/', 1440],
  ['/', 390],
  ['/inbox', 1440],
] as const)
  test(`${address}, ${width} wide: only when every swarm is gone the foot says so, over nothing that is lit, and nothing moves`, async ({
    page,
    swarms: { platform, support },
  }) => {
    for (const server of [platform, support])
      for (let at = 1; at <= 12; at += 1) store(server, `@dana look at ${at}`, at);
    await page.setViewportSize({ width, height: 700 });
    await page.goto(address);
    const list = page.locator('section.list');
    const rows = list.locator('a[data-item]');
    await expect(rows.first()).toBeVisible();
    await list.locator('.rows').evaluate((box) => box.scrollTo(0, box.scrollHeight));
    await expect(rows.last()).toBeInViewport({ ratio: 1 });
    const says = list.getByText(/^No connection since/);
    const parts = [list.getByRole('heading', { level: 1 }), rows.last()];
    const places = () => Promise.all(parts.map((part) => part.boundingBox()));
    const drop = async (server: Server) => {
      server.onHello = () => false;
      await server.cut();
      await expect(async () => {
        await waitOnce(page);
        expect(server.visitors).toBe(0);
      }).toPass();
    };
    await drop(support);
    await page.clock.runFor(1000);
    await expect(says).toHaveCount(0);
    const stood = await places();
    await drop(platform);
    await expect(async () => {
      await waitOnce(page);
      await expect(says).toBeVisible({ timeout: 100 });
    }).toPass();
    expect(await places()).toEqual(stood);
    // Reached from above it comes to rest over the line.
    await list.locator('.rows').evaluate((box) => box.scrollTo(0, 0));
    await rows.last().evaluate((row) => row.scrollIntoView({ block: 'nearest' }));
    const [last, line] = [await rows.last().boundingBox(), await says.locator('..').boundingBox()];
    expect((last?.y ?? 0) + (last?.height ?? 0)).toBeLessThanOrEqual(line?.y ?? 0);
    expect(line?.height).toBe(44);
  });

test('nobody has posted: said only if every swarm lets her look', async ({
  page,
  swarms: { support },
}) => {
  const isEmpty = page.getByText('Nobody has posted here yet');
  await page.goto('/');
  await expect(isEmpty).toBeVisible();
  support.turnOut({ code: 'key_changed' });
  await expect(isEmpty).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'New post' })).toBeVisible();
});

test('signed out of one she stays, and out of the last one the door comes', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Promises', 2);
  await page.goto('/');
  await expect(title(page)).toHaveText('Promises');
  await signOutElsewhere(page, 'support');
  await expect(row(page, 'Promises')).toHaveCount(0);
  await expect(row(page, 'Refunds fail')).toBeVisible();
  await expect(page).toHaveURL('/');
  await signOutElsewhere(page, 'platform');
  await expect(page).toHaveURL('/s/platform/enter?back');
});

test('signed out of one, what called her there goes too, and one that only drops keeps its own', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, '@dana Refunds fail', 1);
  store(support, '@dana Promises', 2);
  store(support, 'Opening hours', 3);
  await page.goto('/');
  await expect(row(page, '@dana Refunds fail')).toBeVisible();
  await signOutElsewhere(page, 'platform');
  await expect(row(page, '@dana Refunds fail')).toHaveCount(0);
  await press(page, 'Best');
  await expect(page.getByRole('button', { name: 'Best' })).toHaveAttribute('aria-pressed', 'true');
  await expect(row(page, '@dana Refunds fail')).toHaveCount(0);
  support.onHello = () => false;
  await support.cut();
  await waitOnce(page);
  await expect(page.locator('section.list').getByText(/^No connection/)).toBeVisible();
  await expect(row(page, '@dana Promises')).toBeVisible();
});

test('signed out of one while she searches: back in the feed the first post of another one opens', async ({
  page,
  swarms: { platform, support },
}) => {
  await joinOffice(page);
  store(platform, '@dana Refunds fail', 2);
  store(support, '@dana Mails fail', 1);
  await page.goto('/?words=fail');
  await expect(title(page)).toHaveText('@dana Refunds fail');
  await signOutElsewhere(page, 'platform');
  await expect(row(page, '@dana Refunds fail')).toHaveCount(0);
  await lists(page).getByRole('link', { name: 'Feed' }).click();
  await expect(page).toHaveURL('/');
  await expect(title(page)).toHaveText('@dana Mails fail');
});

const goes = {
  'signed out': (page: Page) => signOutElsewhere(page, 'platform'),
  'with a new key': async (_: Page, platform: Server) => platform.turnOut({ code: 'key_changed' }),
};
for (const [how, leave] of Object.entries(goes)) {
  test(`${how}, the post that was open there gives way to nothing, and Feed opens the first of the others`, async ({
    page,
    swarms: { platform, support },
  }) => {
    await joinOffice(page);
    store(platform, 'Refunds fail', 1);
    store(support, 'Promises', 2);
    await page.goto('/?in=platform&item=1');
    await expect(title(page)).toHaveText('Refunds fail');
    await leave(page, platform);
    await expect(row(page, 'Refunds fail')).toHaveCount(0);
    await expect(title(page)).toHaveCount(0);
    await page.keyboard.press('u');
    await lists(page).getByRole('link', { name: 'Feed' }).click();
    await expect(title(page)).toHaveText('Promises');
    await expect(text(page)).toHaveText('Promises');
    expect(votes(support)).toEqual([]);
    await page.keyboard.press('u');
    await expect.poll(() => votes(support)).toHaveLength(1);
    expect(votes(platform)).toEqual([]);
  });
}

test('signed out while she searches, where a search began beside its post: Feed opens the first of the others', async ({
  page,
  swarms: { platform, support },
}) => {
  await joinOffice(page);
  store(platform, 'Refunds fail', 1);
  store(support, 'Promises', 2);
  await page.goto('/?in=platform&item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  await goTo(page, '/?words=promises');
  await row(page, 'Promises').click();
  await expect(title(page)).toHaveText('Promises');
  await signOutElsewhere(page, 'platform');
  await lists(page).getByRole('link', { name: 'Feed' }).click();
  await expect(page).toHaveURL('/');
  await expect(title(page)).toHaveText('Promises');
});

test('one that only drops keeps its post open, also when she presses Feed', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Promises', 2);
  await page.goto('/?in=platform&item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  platform.onHello = () => false;
  await platform.cut();
  await waitOnce(page);
  await expect(page.locator('section.list')).toContainText("platform can't be reached");
  await lists(page).getByRole('link', { name: 'Feed' }).click();
  await expect(page).toHaveURL('/');
  await expect(title(page)).toHaveText('Refunds fail');
});

test('signed out of the swarm whose call is open: Inbox opens the first of the others', async ({
  page,
  swarms: { platform, support },
}) => {
  await joinOffice(page);
  store(platform, '@dana Refunds fail', 2);
  store(support, '@dana Promises', 1);
  await page.goto('/inbox');
  await expect(title(page)).toHaveText('@dana Refunds fail');
  await signOutElsewhere(page, 'platform');
  await expect(title(page)).toHaveCount(0);
  await lists(page).getByRole('link', { name: 'Inbox' }).click();
  await expect(title(page)).toHaveText('@dana Promises');
});

test('out of the first and not out of the second: that one is named, and what she began there stays', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Promises', 2);
  await page.route('**/s/platform/sign-out', (route) => route.fulfill({ status: 204 }));
  await page.route('**/s/support/sign-out', (route) => route.abort());
  await page.goto('/?in=platform&item=1');
  await reply(page).fill('Goes');
  await row(page, 'Promises').click();
  await expect(title(page)).toHaveText('Promises');
  await reply(page).fill('Stays');
  await lists(page).getByRole('button', { name: 'Settings' }).click();
  await press(page, 'Sign out of both');
  await later(page);
  await press(page, 'Sign out');
  await expect(page.getByRole('alert')).toHaveText(
    'You are still in support. The connection dropped.',
  );
  await expect(row(page, 'Refunds fail')).toHaveCount(0);
  await expect(reply(page)).toHaveValue('Stays');
  await expect(page).toHaveURL('/?in=support&item=1');
  const kept = await page.evaluate(() => Object.keys(localStorage).join());
  expect(kept).toContain('of/support/dana/');
  expect(kept).not.toContain('of/platform/dana/');
});

const LONGEST = 'payments-reconciliation-europe-2';

for (const [where, swarm, list, says] of [
  // Its name has no room whole there.
  ['swarm', LONGEST, `/s/${LONGEST}/`, "can't be reached"],
  ['topic', 'support', `/s/support/topic/${LONGEST}`, "support can't be reached"],
] as const)
  test(`on the phone nothing moves under her when the line drops, beside the longest name of a ${where}`, async ({
    page,
    swarms,
  }) => {
    const server = swarm === 'support' ? swarms.support : new Server(swarm);
    if (server !== swarms.support) await server.open(page);
    await page.addInitScript((swarm) => localStorage.setItem(`name/${swarm}`, 'dana'), swarm);
    await page.setViewportSize({ width: 360, height: 640 });
    server.store('heron', null, 'Promises', [LONGEST], T);
    await page.goto(`${list}?item=1`);
    await expect(title(page)).toHaveText('Promises');
    const back = page.getByRole('button', { name: LONGEST, exact: true });
    const name = back.getByText(LONGEST);
    const topOf = async () => (await title(page).boundingBox())?.y;
    await expect(name).toBeInViewport({ ratio: 1 });
    const top = await topOf();
    server.onHello = () => false;
    await server.cut();
    const offline = post(page)
      .getByText(/be reached$/)
      .filter({ visible: true });
    await expect(async () => {
      await waitOnce(page);
      await expect(offline).toBeInViewport({ ratio: 1, timeout: 100 });
    }).toPass();
    await expect(offline).toHaveText(says);
    // It ends in dots before it.
    const [way, line] = [await back.boundingBox(), await offline.boundingBox()];
    expect(way?.width).toBeGreaterThanOrEqual(44);
    expect((way?.x ?? 0) + (way?.width ?? 0)).toBeLessThanOrEqual(line?.x ?? 0);
    expect(await topOf()).toBe(top);
    server.onHello = () => true;
    await expect(async () => {
      await waitOnce(page);
      await expect(offline).toHaveCount(0, { timeout: 100 });
    }).toPass();
    await expect(name).toBeInViewport({ ratio: 1 });
    expect(await topOf()).toBe(top);
  });

test('the longest name of a swarm never takes three lines, and nothing moves when something comes', async ({
  page,
}) => {
  const server = new Server(LONGEST);
  await server.open(page);
  await page.addInitScript((swarm) => localStorage.setItem(`name/${swarm}`, 'dana'), LONGEST);
  store(server, 'Promises', 1, 1);
  store(server, 'Refunds fail', 2, 1);
  const head = page.locator('section.list h1');
  const first = page.locator('section.list .rows a').first();
  const fresh = page.getByRole('button', { name: / new$/ });
  let at = 10;
  for (const width of [360, 390, 761, 1024, 1440]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto(`/s/${LONGEST}/`);
    await expect(head).toHaveText(LONGEST);
    await expect(first).toBeVisible();
    const lines = await head.evaluate((h1) => {
      const range = document.createRange();
      range.selectNodeContents(h1);
      return new Set([...range.getClientRects()].map(({ top }) => top)).size;
    });
    expect(lines, `${width}`).toBeLessThan(3);
    const before = [await head.boundingBox(), await first.boundingBox()];
    store(server, 'One more', (at += 1));
    await expect(fresh).toHaveText('1 new');
    await expect(fresh).toBeInViewport({ ratio: 1 });
    expect([await head.boundingBox(), await first.boundingBox()], `${width}`).toEqual(before);
    if (width < 761) continue;
    // It would touch the row that is lit.
    const [pill, row] = [await fresh.boundingBox(), await first.boundingBox()];
    expect((row?.y ?? 0) - (pill ? pill.y + pill.height : 0), `${width}`).toBeGreaterThanOrEqual(8);
  }
});

for (const width of [360, 820])
  test(`in the feed of a swarm with one post nothing moves when many are new, ${width} wide`, async ({
    page,
  }) => {
    const server = new Server('atlas');
    // Without a text it would be the first room.
    server.store('heron', null, 'Promises', ['talk'], T).body = 'It takes nine days.';
    await server.open(page);
    await page.addInitScript(() => localStorage.setItem('name/atlas', 'dana'));
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/s/atlas/');
    const head = page.locator('section.list h1');
    const last = page.locator('section.list .rows a').last();
    const places = () => Promise.all([head, last].map((part) => part.boundingBox()));
    await expect(head).toHaveText('atlas');
    await expect(last).toBeVisible();
    const before = await places();
    for (let at = 1; at <= 57; at += 1) store(server, 'One more', at);
    await expect(page.getByRole('button', { name: / new$/ })).toHaveText('57 new');
    expect(await places()).toEqual(before);
  });

test('another tab signs moss in where a swarm closes: signing out of all clears what she has begun there, and nothing of his', async ({
  page,
  swarms: { support },
  context,
}) => {
  await page.route('**/sign-out', (route) => route.fulfill({ status: 204 }));
  store(support, 'Promises', 1);
  await page.goto('/?in=support&item=1');
  await expect(title(page)).toHaveText('Promises');
  await reply(page).fill('Of dana');
  const other = await context.newPage();
  await other.route('**/other', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await other.goto('/other');
  await other.evaluate(() => {
    localStorage.setItem('name/support', 'moss');
    const text = { title: 'Of moss', body: '', topics: [], new_topics: [], changedAt: 1 };
    localStorage.setItem('of/support/moss/draft/new', JSON.stringify(text));
    localStorage.setItem('of/support/moss/anywhere/his', '{}');
    localStorage.setItem('anywhere/his', JSON.stringify({ text }));
  });
  await expect.poll(() => page.evaluate(() => localStorage.getItem('name/support'))).toBe('moss');
  support.turnOut({ code: 'swarm_closed' });
  await expect(title(page)).toHaveCount(0);
  await lists(page).getByRole('button', { name: 'Settings' }).click();
  await press(page, 'Sign out of both');
  await later(page);
  await press(page, 'Sign out');
  await expect(page).toHaveURL(/enter\?back/);
  const kept = await page.evaluate(() => Object.keys(localStorage));
  expect(kept.filter((key) => /draft|anywhere/.test(key)).sort()).toEqual([
    'anywhere/his',
    'of/support/moss/anywhere/his',
    'of/support/moss/draft/new',
  ]);
});

test('without room the reply leaves out the swarm, whole, and still says it to who listens', async ({
  page,
  swarms: { support },
}) => {
  support.store('dana', null, 'Hers', ['talk'], T);
  support.store('mail-desk', null, 'Promises', ['talk'], T + 1);
  await page.setViewportSize({ width: 360, height: 640 });
  const shown = page.locator('section.post form .asks');
  for (const [item, said, asks] of [
    [1, 'Reply in support', 'Reply in support'],
    [2, 'Reply to mail-desk in support', 'Reply to mail-desk'],
  ] as const) {
    await page.goto(`/?in=support&item=${item}`);
    await expect(page.getByRole('textbox', { name: said, exact: true })).toBeVisible();
    await expect(shown).toHaveText(asks);
    expect(await shown.evaluate((text) => text.scrollWidth > text.clientWidth)).toBe(false);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(shown).toHaveText('Reply to mail-desk in support');
});

for (const start of ['/', '/inbox'])
  test(`nothing stands at ${start} yet, and one swarm never answers: the page says so`, async ({
    page,
    swarms: { platform, support },
  }) => {
    support.onHello = () => new Promise(() => {});
    await page.goto(start);
    const feed = page.locator('section.list');
    const loading = feed.getByRole('status', { name: 'Loading' });
    const why = feed.getByText(/^support can't be reached since/);
    await expect(loading).toBeVisible();
    // Only support is out of reach.
    await expect.poll(() => platform.calls.length).toBeGreaterThan(0);
    // It is never empty without a word.
    for (let seconds = 0; seconds < 60 && !(await why.isVisible()); seconds += 1) {
      await waitOnce(page);
      await expect(loading.or(why)).toBeVisible();
    }
    await expect(why).toBeVisible();
    await expect(loading).toHaveCount(0);
    await expect(feed.getByText('Nobody has')).toHaveCount(0);
    // Then the head says it of all, and the row stays where it stood.
    platform.onHello = () => false;
    await platform.cut();
    await expect(async () => {
      await waitOnce(page);
      await expect(feed.getByText(/^No connection since/)).toBeVisible({ timeout: 100 });
    }).toPass();
    await expect(why).toBeVisible();
    await expect(loading).toHaveCount(0);
  });

for (const start of ['/', '/inbox'])
  test(`nothing stands at ${start} but why office is closed: that does not wait for another one`, async ({
    page,
    swarms: { support },
  }) => {
    support.onHello = () => new Promise(() => {});
    const office = new Server('office');
    office.refusal = { code: 'swarm_closed' };
    await office.open(page);
    await page.addInitScript(() => localStorage.setItem('name/office', 'dana'));
    await page.goto(start);
    const feed = page.locator('section.list');
    await expect(async () => {
      await waitOnce(page);
      await expect(feed.getByText(/^office is closed/)).toBeVisible({ timeout: 100 });
    }).toPass();
    await expect(feed.getByText(/^support/)).toHaveCount(0);
    await expect(feed.getByText('Nobody has')).toHaveCount(0);
  });

/** Until the page has noticed. */
async function drop(page: Page, server: Server, says: Locator): Promise<void> {
  server.onHello = () => false;
  await server.cut();
  await expect(async () => {
    await waitOnce(page);
    await expect(says).toBeVisible({ timeout: 100 });
  }).toPass();
}

for (const width of [1440, 390])
  test(`${width} wide, on the pages of support: it is named as long as another swarm can be reached`, async ({
    page,
    swarms: { platform, support },
  }) => {
    store(platform, 'Refunds fail', 1);
    store(support, 'Promises', 2);
    const says = page.getByRole('status').filter({ hasText: /be reached|No connection/ });
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/s/support/');
    await expect(row(page, 'Promises')).toBeVisible();
    await drop(page, support, says);
    for (const address of [
      '/s/support/',
      '/s/support/topic/talk',
      '/s/support/topics',
      '/s/support/by/heron',
    ]) {
      await goTo(page, address);
      await expect(says).toHaveText(/^\s*support can't be reached, since \d\d:\d\d\s*$/);
    }
    await goTo(page, '/s/platform/');
    await expect(row(page, 'Refunds fail')).toBeVisible();
    await expect(says).toHaveCount(0);
    await goTo(page, '/s/support/');
    await drop(page, platform, page.getByText(/^No connection since/));
    for (const address of ['/s/support/', '/s/support/topics']) {
      await goTo(page, address);
      await expect(says).toHaveText(/^No connection since \d\d:\d\d$/);
    }
  });

const outside = (page: Page) =>
  page.getByRole('status').filter({ hasText: /can't be reached|No connection|open ten times/ });
/** In three swarms, each with a post that calls her. */
async function inThree(page: Page, { platform, support }: Record<string, Server>) {
  const office = new Server('office');
  await office.open(page);
  await page.addInitScript(() => localStorage.setItem('name/office', 'dana'));
  for (const [server, title] of [
    [platform, 'Refunds fail'],
    [support, 'Promises'],
    [office, 'Night shift'],
  ] as const)
    server?.store('heron', null, `@dana ${title}`, ['talk'], T);
  return office;
}

for (const width of [1440, 390])
  for (const start of ['/', '/inbox'])
    test(`${width} wide at ${start}: the foot names who can't be reached, and nothing moves`, async ({
      page,
      swarms,
    }) => {
      const office = await inThree(page, swarms);
      const says = outside(page);
      await page.setViewportSize({ width, height: 700 });
      await page.goto(start);
      const last = page.locator('section.list a[data-item]').last();
      await expect(row(page, 'Night shift')).not.toHaveCount(0);
      const stood = await last.boundingBox();
      await expect(says).toHaveCount(0);
      await drop(page, swarms.support, says);
      await expect(says).toHaveText(/^\s*support can't be reached, since \d\d:\d\d\s*$/);
      const both = page.getByText("office and support can't be reached");
      await drop(page, office, both.filter({ visible: true }));
      await expect(says).not.toContainText('since');
      expect((await says.boundingBox())?.height).toBe(44);
      swarms.support.onHello = () => true;
      await expect(async () => {
        await waitOnce(page);
        await expect(says).toHaveText(/^\s*office can't be reached, since \d\d:\d\d\s*$/, {
          timeout: 100,
        });
      }).toPass();
      await drop(page, swarms.support, both.filter({ visible: true }));
      await drop(page, swarms.platform, page.getByText(/^No connection since \d\d:\d\d$/));
      await expect(says).toHaveCount(1);
      expect(await last.boundingBox()).toEqual(stood);
    });

for (const start of ['/', '/inbox'])
  test(`at ${start} a swarm with a row of its own is not named at the foot too`, async ({
    page,
    swarms,
  }) => {
    const office = await inThree(page, swarms);
    const says = outside(page);
    const why = page.locator('section.list').getByText("support can't be reached", { exact: true });
    await page.goto(start);
    await expect(row(page, 'Night shift')).not.toHaveCount(0);
    await drop(page, swarms.support, says);
    swarms.platform.store('heron', null, '@dana Day shift', ['talk'], T + 9);
    await press(page, '1 new');
    await expect(why).toBeVisible();
    await expect(says).toHaveCount(0);
    await drop(page, office, says);
    await expect(says).toHaveText(/^\s*office can't be reached, since/);
    await expect(why).toBeVisible();
    // Nobody is let in there any more: that has a row, whatever else is out.
    swarms.platform.turnOut({ code: 'key_changed' });
    await expect(page.getByText('platform has a new key')).toBeVisible();
    await expect(says).not.toContainText('platform');
  });

for (const start of ['/', '/inbox'])
  test(`${start} is opened while support is out: its row says so, and the foot never did`, async ({
    page,
    swarms: { platform, support },
  }) => {
    platform.store('heron', null, '@dana Refunds fail', ['talk'], T);
    support.onHello = () => false;
    const answer = Promise.withResolvers<boolean>();
    platform.onHello = () => answer.promise;
    await page.addInitScript(() => {
      const look = () => {
        for (const strip of document.querySelectorAll('[role="status"]'))
          if (/support|No connection/.test(strip.textContent ?? ''))
            document.documentElement.dataset.said = 'at the foot';
      };
      new MutationObserver(look).observe(document, { childList: true, subtree: true });
    });
    await page.goto(start);
    await expect(page.getByRole('status', { name: 'Loading' }).first()).toBeVisible();
    // Long after it is known of support.
    for (let seconds = 0; seconds < 5; seconds += 1) await waitOnce(page);
    answer.resolve(true);
    await expect(row(page, 'Refunds fail').first()).toBeVisible();
    await expect(page.locator('section.list .rows')).toContainText("support can't be reached");
    await expect(page.locator('html')).not.toHaveAttribute('data-said');
    await drop(page, platform, page.getByText(/^No connection since \d\d:\d\d$/));
  });

test('opened while support is out, and platform never answers: only then is there no connection', async ({
  page,
  swarms: { platform, support },
}) => {
  support.onHello = () => false;
  platform.onHello = () => new Promise(() => {});
  const says = page.getByText(/^No connection since \d\d:\d\d$/);
  await page.goto('/');
  await expect(page.getByRole('status', { name: 'Loading' }).first()).toBeVisible();
  for (let seconds = 0; seconds < 5; seconds += 1) await waitOnce(page);
  await expect(says).toHaveCount(0);
  await expect(async () => {
    await waitOnce(page);
    await expect(says).toBeVisible({ timeout: 100 });
  }).toPass();
});

test('she signs out in another tab of the only one that is heard: at once there is no connection', async ({
  page,
  swarms,
}) => {
  const office = await inThree(page, swarms);
  await page.goto('/inbox');
  await expect(row(page, 'Night shift')).toBeVisible();
  await drop(page, swarms.support, outside(page));
  await drop(page, office, page.getByText("office and support can't be reached").last());
  await page.evaluate(() => {
    const key = 'name/platform';
    localStorage.removeItem(key);
    window.dispatchEvent(new StorageEvent('storage', { key, oldValue: 'dana', newValue: null }));
  });
  // No time goes by here, and no line breaks.
  await expect(outside(page)).toHaveText(/^\s*No connection since \d\d:\d\d\s*$/);
});

test('in a search the foot names nobody: below the field it stands who was not searched', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Refunds wait', 2);
  const missing = page.getByRole('status').filter({ hasText: "support wasn't searched" });
  await page.goto('/');
  await expect(row(page, 'Refunds wait')).toBeVisible();
  await drop(page, support, outside(page));
  await goTo(page, '/?words=fail');
  await expect(missing).toBeVisible();
  await expect(outside(page)).toHaveCount(0);
});

test('one is out in the Inbox of whom nobody has called yet: the foot names it there too', async ({
  page,
  swarms: { support },
}) => {
  for (const start of ['/inbox', '/s/platform/inbox']) {
    support.onHello = () => true;
    await page.goto(start);
    await expect(page.getByText('Nobody has written that or answered you yet.')).toBeVisible();
    await drop(page, support, outside(page));
    await expect(outside(page)).toHaveText(/^\s*support can't be reached, since \d\d:\d\d\s*$/);
    await expect(page.getByText('Nobody has written that or answered you yet.')).toBeVisible();
  }
});

test('names are said whole at the foot, or their swarms are counted', async ({
  page,
  swarms: { support },
}) => {
  const other = 'customer-support-escalation-emea';
  const [first, second] = [new Server(LONGEST), new Server(other)];
  for (const server of [first, second]) await server.open(page);
  await page.addInitScript(
    (names) => names.forEach((swarm) => localStorage.setItem(`name/${swarm}`, 'dana')),
    [LONGEST, other],
  );
  const says = outside(page);
  const both = says.getByText(`${other} and ${LONGEST} can't be reached`).filter({ visible: true });
  const two = says.getByText("Two swarms can't be reached");
  const fits = () =>
    says.evaluate((strip) => {
      const words = strip.firstElementChild?.getBoundingClientRect();
      const { top, bottom, height } = strip.getBoundingClientRect();
      return height === 44 && words && words.top >= top && words.bottom <= bottom;
    });
  store(support, 'Promises', 1);
  await page.setViewportSize({ width: 820, height: 700 });
  await page.goto('/');
  await expect(row(page, 'Promises')).toBeVisible();
  await drop(page, first, says);
  await expect(says).toContainText(`${LONGEST} can't be reached,`);
  expect(await fits()).toBe(true);
  await drop(page, second, two);
  expect(await fits()).toBe(true);
  /** Each name stands in one line, or its half would read like the name of another swarm. */
  const linesOf = (name: string) =>
    both.evaluate((words, name) => {
      const texts = document.createTreeWalker(words, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const at = texts.currentNode.textContent?.indexOf(name) ?? -1;
        if (at < 0) continue;
        const range = new Range();
        range.setStart(texts.currentNode, at);
        range.setEnd(texts.currentNode, at + name.length);
        return new Set([...range.getClientRects()].map(({ top }) => top)).size;
      }
      return 0;
    }, name);
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 700 });
    await expect(both).toBeVisible();
    await expect(two).toHaveCount(0);
    expect(await fits()).toBe(true);
    for (const name of [LONGEST, other]) expect(await linesOf(name)).toBe(1);
  }
  await page.setViewportSize({ width: 820, height: 700 });
  await expect(two).toBeVisible();
  await expect(both).toHaveCount(0);
});

test('open ten times: the foot says so, and of several only how many there are', async ({
  page,
  swarms,
}) => {
  const office = await inThree(page, swarms);
  const { platform, support } = swarms;
  const says = outside(page);
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/');
  await expect(row(page, 'Night shift')).not.toHaveCount(0);
  /** All seats of hers are taken. */
  const crowd = async (server: Server, now: string) => {
    server.refusal = { code: 'over_limit', limit: 'connections', seconds: 45 };
    await server.cut();
    await expect(async () => {
      await waitOnce(page);
      await expect(says.getByText(now).filter({ visible: true })).toBeVisible({ timeout: 100 });
    }).toPass();
  };
  await crowd(support, 'support is open ten times as dana. Close one and I let you in.');
  await drop(page, office, says.getByText('No connection to two swarms'));
  // That is true of all she has, and since when is not.
  await crowd(platform, 'No connection to three swarms');
  office.onHello = () => true;
  await expect(async () => {
    await waitOnce(page);
    await expect(says).toHaveText('No connection to two swarms', { timeout: 100 });
  }).toPass();
  platform.refusal = null;
  await expect(async () => {
    await waitOnce(page);
    await expect(says).toContainText('support is open ten times as dana.', { timeout: 100 });
  }).toPass();
  expect((await says.boundingBox())?.height).toBe(44);
  platform.store('heron', null, '@dana Day shift', ['talk'], T + 9);
  await press(page, '1 new');
  await expect(page.locator('section.list .rows')).toContainText('support is open ten times');
  await expect(says).toHaveCount(0);
});

const WIDE = 'commerce-warehouse-management-mm';

for (const [name, sentence] of [
  ['dana', `${WIDE} is open ten times as dana`],
  ['commerce-warehouse-management-ww', `${WIDE} is open ten times`],
] as const)
  test(`820 wide, open ten times as ${name}: what has no room in two lines goes`, async ({
    page,
    swarms: { support },
  }) => {
    const server = new Server(WIDE);
    server.name = name;
    await server.open(page);
    await page.addInitScript(([swarm, name]) => localStorage.setItem(`name/${swarm}`, name), [
      WIDE,
      name,
    ] as const);
    store(support, 'Promises', 1);
    await page.setViewportSize({ width: 820, height: 700 });
    await page.goto('/');
    await expect(row(page, 'Promises')).toBeVisible();
    server.refusal = { code: 'over_limit', limit: 'connections', seconds: 45 };
    await server.cut();
    const words = outside(page).locator('p > span:not([aria-hidden])');
    await expect(async () => {
      await waitOnce(page);
      await expect(words).toHaveText(sentence, { timeout: 100 });
    }).toPass();
    expect((await words.boundingBox())?.height).toBeLessThanOrEqual(36);
  });

test('a new post in support, which has never answered: that one is named, and not the whole window', async ({
  page,
  swarms: { support },
}) => {
  support.onHello = () => false;
  await page.goto('/s/support/new');
  const says = page.getByRole('status', { name: 'Loading' });
  await expect(async () => {
    await waitOnce(page);
    await expect(says).toHaveText(/^\s*support can't be reached, since \d\d:\d\d\s*$/, {
      timeout: 100,
    });
  }).toPass();
});
