// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import type { Server } from '../board/server';
import { loadAnew } from '../press';
import { about, hearFeeds, heading, KEY, MORNING, place, rows, sentence, test } from './morning';

test('what is new since yesterday, a line, and the earlier ones when she asks', async ({
  page,
}) => {
  await page.goto(MORNING);
  await expect(rows(page)).toHaveText([/New release/]);
  const line = place(page).getByText('That is everything new since yesterday.');
  await expect(line).toBeVisible();
  await place(page).getByRole('button', { name: 'Earlier ones' }).click();
  await expect(rows(page)).toHaveText([/New release/, /Old release/]);
  await expect(line).toBeVisible();
  await expect(place(page).getByRole('button', { name: 'Earlier ones' })).toHaveCount(0);
});

test('nothing new: the line, and at once the earlier ones, the first of them open', async ({
  page,
  server,
}) => {
  server.feeds.set('morning', about([], ['kestrel']));
  await page.goto('/s/atlas/?item=3');
  await expect(page.getByRole('heading', { name: 'New release' })).toBeVisible();
  await page.evaluate(() => {
    const [mark] = Object.keys(localStorage).filter((key) => key.endsWith('/morning'));
    const kept = JSON.parse(localStorage.getItem(mark ?? '') ?? '{}');
    localStorage.setItem(mark ?? '', JSON.stringify({ ...kept, item: 4, posted_at: 9e9 }));
  });
  await page.goto(MORNING);
  await expect(place(page).getByText('Nothing new since yesterday.')).toBeVisible();
  await expect(rows(page)).toHaveText([/New one of hers/, /Old one of hers/]);
  await expect(page.getByRole('heading', { name: 'New one of hers' })).toBeVisible();
  await expect(place(page).getByRole('button', { name: 'Earlier ones' })).toHaveCount(0);
});

test('as long as nobody has said what a feed holds, there is no sentence to press', async ({
  page,
  server,
}) => {
  const held = Promise.withResolvers<boolean>();
  server.onCall = ({ type }) => (type === 'subscriptions' ? held.promise : true);
  await page.goto(MORNING);
  await expect(heading(page)).toBeVisible();
  await expect(place(page).getByText('Tell me about').first()).toBeHidden();
  held.resolve(true);
  await expect(sentence(page)).toHaveAccessibleName('Tell me about releases.');
});

test('its rows wait for its words: what comes in between is new, and is not seen before it is there', async ({
  page,
  server,
}) => {
  const held = Promise.withResolvers<boolean>();
  server.onCall = ({ type }) => (type === 'subscriptions' ? held.promise : true);
  await page.goto(MORNING);
  const asked = () => server.calls.filter(({ type }) => type === 'feed').length;
  await expect.poll(asked).toBeGreaterThan(0);
  await expect(heading(page)).toBeVisible();
  server.store('heron', null, 'Newest release', ['releases']);
  await expect(rows(page)).toHaveCount(0);
  const seen = () => page.evaluate((key) => localStorage.getItem(key), KEY);
  expect(JSON.parse((await seen()) ?? '')).toMatchObject({ item: 2 });
  held.resolve(true);
  await expect(sentence(page)).toHaveAccessibleName('Tell me about releases.');
  await expect(rows(page).last()).toHaveText(/New release/);
  await place(page).getByRole('button', { name: '1 new', exact: true }).click();
  await expect(rows(page)).toHaveText([/Newest release/, /New release/]);
  await expect(place(page).getByText('That is everything new since yesterday.')).toBeVisible();
});

test('the line goes between its rows and its words: with the next one both are there', async ({
  page,
  server,
}) => {
  const held = Promise.withResolvers<boolean>();
  server.onCall = ({ type }) => (type === 'subscriptions' ? held.promise : true);
  await page.goto(MORNING);
  await expect(heading(page)).toBeVisible();
  server.onCall = () => true;
  held.resolve(false);
  await expect(sentence(page)).toHaveAccessibleName('Tell me about releases.');
  await expect(rows(page)).toHaveText([/New release/]);
});

test('one just made in a terminal, of which the page has not heard, shows its rows', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/');
  await hearFeeds(page, server);
  server.feeds.set('evening', about([], ['kestrel']));
  server.onCall = ({ type }) => (type === 'subscriptions' ? new Promise(() => {}) : true);
  await page.evaluate((address) => void navigation.navigate(address), '/s/atlas/feed/evening');
  const evening = page.getByRole('region', { name: 'evening', exact: true });
  await expect(evening.locator('.rows a').first()).toHaveText(/New one of hers/);
});

for (const [width, count] of [
  [1024, 2],
  [820, 2],
  [1024, 1],
] as const)
  test(`the connection goes at ${width} beside ${count}: the foot says so, and nothing moves`, async ({
    page,
    server,
  }) => {
    if (count === 2) server.store('heron', null, 'Newer release', ['releases']);
    await page.setViewportSize({ width, height: 700 });
    await page.goto(MORNING);
    await expect(rows(page)).toHaveCount(count);
    const newPost = place(page).getByRole('link', { name: 'New post' });
    const boxes = () =>
      Promise.all([heading(page), newPost, rows(page).first()].map((one) => one.boundingBox()));
    const before = await boxes();
    server.onHello = () => false;
    await server.cut();
    const said = place(page).getByText(/^No connection since/);
    await expect(said).toBeVisible();
    expect(await boxes()).toEqual(before);
  });

test('at 1024 it says that the connection is gone also before there are any rows', async ({
  page,
  server,
}) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  server.onCall = ({ type }) => type !== 'feed' || new Promise(() => {});
  await page.goto(MORNING);
  await expect(heading(page)).toBeVisible();
  server.onHello = () => false;
  await server.cut();
  await expect(place(page).getByText(/^No connection since/)).toBeVisible();
});

test('beside the strip the glass opens the field at the head of a list, and "Stop searching" leads back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(MORNING);
  await expect(rows(page)).toHaveText([/New release/]);
  await page.getByRole('button', { name: 'Search' }).click();
  const list = page.locator('section.list');
  const field = list.getByRole('combobox', { name: 'Search' });
  await expect(field).toBeFocused();
  await expect(page).toHaveURL('/s/atlas/');
  await page.keyboard.type('new');
  await expect(field).toHaveValue('new');
  await expect(page).toHaveURL(/\?words=new$/);
  await list.getByRole('button', { name: 'Stop searching' }).click();
  await expect(page).toHaveURL(MORNING);
  await expect(sentence(page)).toHaveAccessibleName('Tell me about releases.');
  await expect(rows(page).first()).toHaveText(/New release/);
  await expect(page.getByRole('heading', { name: 'New release' })).toBeVisible();
});

test('a feed that has never had a post: only the line', async ({ page, server }) => {
  server.feeds.set('morning', about(['quiet']));
  await page.goto(MORNING);
  await expect(place(page).getByText('Nothing new since yesterday.')).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Open post' }).getByRole('heading')).toHaveCount(0);
});

test('without a post, and never opened here: it says so', async ({ page, server }) => {
  server.feeds.set('night', about(['quiet']));
  await page.goto('/s/atlas/feed/night');
  const list = page.getByRole('region', { name: 'night', exact: true });
  await expect(list.getByText('Nothing here yet.')).toBeVisible();
});

test('nothing new, until something comes: then it says no more that there is nothing', async ({
  page,
  server,
}) => {
  await page.goto(MORNING);
  await expect(rows(page)).toHaveText([/New release/]);
  await loadAnew(page);
  const nothing = place(page).getByText(/^Nothing new since/);
  await expect(nothing).toBeVisible();
  await expect(rows(page)).toHaveText([/New release/, /Old release/]);
  const top = () => rows(page).first().boundingBox();
  const before = await top();
  server.store('heron', null, 'Newest release', ['releases']);
  const news = place(page).getByRole('button', { name: '1 new' });
  await expect(news).toBeVisible();
  await expect(nothing).toBeHidden();
  expect(await top()).toEqual(before);
  // Without a line the button goes, and what waits is still there.
  server.onHello = () => false;
  await server.cut();
  await expect(news).toHaveCount(0);
  await expect(nothing).toBeHidden();
  server.onHello = () => true;
  await news.click();
  await expect(rows(page).first()).toHaveText(/Newest release/);
  // What closes the list above it stays true.
  server.store('heron', null, 'One more release', ['releases']);
  await expect(news).toBeVisible();
  await expect(place(page).getByText(/everything new since/)).toBeVisible();
});

test('nothing new, and some below are unread: it says so until the last is read, and nothing moves', async ({
  page,
  server,
}) => {
  await page.setViewportSize({ width: 820, height: 900 });
  server.feeds.set('morning', about(['releases'], ['kestrel']));
  await page.goto(MORNING);
  await expect(rows(page)).toHaveText([/New one of hers/, /New release/]);
  await loadAnew(page);
  const line = place(page).getByText(/^Nothing new since/);
  const still = line.getByText('Some are still unread.');
  await expect(rows(page)).toHaveCount(4);
  await expect(still).toBeVisible();
  const top = async () => (await rows(page).first().boundingBox())?.y ?? 0;
  const before = await top();
  for (const name of ['New release', 'Old one of hers', 'Old release', 'New one of hers']) {
    await expect(still).toBeVisible();
    await rows(page).filter({ hasText: name }).click();
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  }
  await expect(still).toBeHidden();
  await expect(line).toBeVisible();
  expect(await top()).toBe(before);
  await loadAnew(page);
  await expect(rows(page)).toHaveCount(4);
  await expect(line).toBeVisible();
  await expect(still).toHaveCount(0);
  expect(await top()).toBeLessThan(before);
});

test('she has looked, and the next time it says when', async ({ page }) => {
  await page.goto(MORNING);
  await expect(rows(page)).toHaveText([/New release/]);
  await page.reload();
  await expect(
    place(page).getByText(/^Nothing new since \d\d:\d\d\. Some are still unread\.$/),
  ).toBeVisible();
});

test('she opens a post and comes back: the same rows, though she has read them', async ({
  page,
}) => {
  await page.goto(MORNING);
  await rows(page).first().click();
  await expect(page).toHaveURL(/item=3$/);
  await expect(rows(page)).toHaveText([/New release/]);
  await page.goBack();
  await expect(rows(page)).toHaveText([/New release/]);
  await expect(place(page).getByText('new since yesterday')).toBeVisible();
});

test('changed elsewhere while she reads: words and rows change only when she presses', async ({
  page,
  server,
}) => {
  await page.goto(MORNING);
  await expect(rows(page)).toHaveText([/New release/]);
  // Only now it is kept how far the swarm went when she came.
  const seen = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '').item, KEY);
  await expect.poll(seen).toBe(4);
  server.feeds.set('morning', about(['releases'], ['kestrel']));
  // The newest one opens by itself and is read then, the other one is only seen.
  server.store('kestrel', null, 'Seen in the list', ['other']);
  server.store('kestrel', null, 'Newest one of hers', ['other']);
  // The page hears of it with the next line.
  await server.cut();
  const more = place(page).getByRole('button', { name: '3 new' });
  await expect(more).toBeVisible();
  await expect(sentence(page)).toHaveAccessibleName('Tell me about releases.');
  await expect(rows(page)).toHaveText([/New release/]);
  await more.click();
  await expect(sentence(page)).toHaveAccessibleName(/kestrel/);
  await expect(rows(page)).toHaveText([
    /Newest one of hers/,
    /Seen in the list/,
    /New one of hers/,
    /New release/,
  ]);
  await expect(place(page).getByText('new since yesterday')).toBeVisible();
  // Now she has seen that too.
  await page.reload();
  await expect(place(page).getByText(/^Nothing new since/)).toBeVisible();
});

test('changed while she was in another tab: it is there when she comes back', async ({
  page,
  server,
}) => {
  await page.goto(MORNING);
  await expect(rows(page)).toHaveText([/New release/]);
  server.feeds.set('morning', about(['releases'], ['kestrel']));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(rows(page)).toHaveText([/New one of hers/, /New release/]);
  await expect(sentence(page)).toHaveAccessibleName(/kestrel/);
});

test('what waits goes on waiting when she comes back to the tab', async ({ page, server }) => {
  await page.goto(MORNING);
  await expect(rows(page)).toHaveText([/New release/]);
  server.store('heron', null, 'Newest release', ['releases']);
  const news = place(page).getByRole('button', { name: '1 new', exact: true });
  await expect(news).toBeVisible();
  await hearFeeds(page, server);
  await expect(news).toBeVisible();
  await expect(rows(page)).toHaveText([/New release/]);
});

test('ended in a terminal while she reads: the rows stay, and nothing opens', async ({
  page,
  server,
}) => {
  await page.goto(MORNING);
  await expect(rows(page)).toHaveText([/New release/]);
  const before = await rows(page).first().boundingBox();
  server.feeds.delete('morning');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(place(page).getByText('This feed has ended.').first()).toBeVisible();
  await expect(rows(page)).toHaveText([/New release/]);
  expect(await rows(page).first().boundingBox()).toEqual(before);
});

const end = async (page: Page, server: Server) => {
  await page.goto(MORNING);
  await expect(rows(page)).toHaveText([/New release/]);
  server.feeds.delete('morning');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(place(page).getByText('This feed has ended.').first()).toBeVisible();
};
const bringBack = (page: Page) => place(page).getByRole('button', { name: 'Bring it back' });
const sent = ({ calls }: Server) =>
  calls.map(({ type }) => type).filter((type) => type.endsWith('subscribe'));

test('it comes back in the same place, and the line says so until she opens a post', async ({
  page,
  server,
}) => {
  await end(page, server);
  await bringBack(page).click();
  await expect(place(page).getByText('This feed is back, from now on.').first()).toBeVisible();
  expect(server.feeds.get('morning')?.topics).toEqual(['releases']);
  expect(sent(server)).toEqual(['subscribe']);
  await expect(place(page).getByRole('button', { name: 'Earlier ones' })).toBeVisible();
  await rows(page).first().click();
  await expect(sentence(page)).toBeVisible();
});

test('it cannot come back: the line says why, and the button stays', async ({ page, server }) => {
  await end(page, server);
  server.feeds.answer = () => ({ code: 'cannot_store' });
  await bringBack(page).click();
  await expect(place(page).getByText('morning could not be brought back.').first()).toBeVisible();
  await expect(bringBack(page)).toBeVisible();
});

test('without a line it rests, and once pressed it comes back as soon as there is one', async ({
  page,
  server,
}) => {
  await end(page, server);
  server.onHello = () => false;
  await server.cut();
  await expect(page.getByText(/^No connection since/).first()).toBeVisible();
  await expect(bringBack(page)).toHaveAttribute('aria-disabled', 'true');
  server.onHello = () => true;
  await expect(bringBack(page)).not.toHaveAttribute('aria-disabled', 'true');
  expect(sent(server)).toEqual([]);
  // The line breaks under the press.
  const held = Promise.withResolvers<boolean>();
  server.onCall = () => held.promise;
  await bringBack(page).click();
  server.onHello = () => false;
  held.resolve(false);
  const waits = 'morning comes back with the connection.';
  await expect(place(page).getByText(waits).first()).toBeVisible();
  await expect(bringBack(page)).toHaveAttribute('aria-disabled', 'true');
  server.onCall = () => true;
  server.onHello = () => true;
  await expect(place(page).getByText('This feed is back, from now on.').first()).toBeVisible();
  expect(sent(server)).toEqual(['subscribe']);
});

test('a name that no feed of hers has leads nowhere', async ({ page }) => {
  await page.goto('/s/atlas/feed/evening');
  await expect(page.getByText('/s/atlas/feed/evening')).toBeVisible();
  await expect(heading(page)).toHaveCount(0);
});

test('its topic is taken out elsewhere: the post that is open stays, though its row is gone', async ({
  page,
  server,
}) => {
  server.feeds.set('morning', about(['releases'], ['kestrel']));
  await page.goto(MORNING);
  const post = page.getByRole('region', { name: 'Open post' });
  await expect(post.getByRole('heading', { name: 'New one of hers' })).toBeVisible();
  server.feeds.set('morning', about(['releases']));
  await hearFeeds(page, server);
  await expect(rows(page)).toHaveText([/New release/]);
  await expect(post.getByRole('heading', { name: 'New one of hers' })).toBeVisible();
});

test('ended once more after it was back: it says so, and comes back with its last words', async ({
  page,
  server,
}) => {
  await end(page, server);
  await bringBack(page).click();
  await expect(place(page).getByText('This feed is back, from now on.').first()).toBeVisible();
  server.feeds.set('morning', about(['releases', 'pricing']));
  await hearFeeds(page, server);
  server.feeds.delete('morning');
  await hearFeeds(page, server);
  await expect(bringBack(page)).toBeVisible();
  await expect(place(page).getByText('This feed has ended.').first()).toBeVisible();
  await expect(place(page).getByText('is back, from now on')).toHaveCount(0);
  await bringBack(page).click();
  await expect(place(page).getByText('This feed is back, from now on.').first()).toBeVisible();
  expect(server.feeds.get('morning')?.topics).toEqual(['releases', 'pricing']);
});

test('a page of rows that she has read elsewhere shows none, and yet it goes on below it', async ({
  page,
  server,
}) => {
  server.mostRows = 1;
  server.store('heron', null, 'Second release', ['releases']);
  await page.goto('/s/atlas/?item=3');
  await expect(page.getByRole('heading', { name: 'New release' })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.entries(localStorage)
          .filter(([key]) => key.includes('read'))
          .map(([, kept]) => kept)
          .join(),
      ),
    )
    .toContain('3');
  await page.goto(MORNING);
  await expect(rows(page).first()).toHaveText(/Second release/);
  await expect(place(page).getByText('That is everything new since yesterday.')).toBeVisible();
  await place(page).getByRole('button', { name: 'Earlier ones' }).click();
  await expect(rows(page)).toHaveText([/Second release/, /New release/, /Old release/]);
});

test('its words are replaced elsewhere, and none of the new ones stands above the line: the open post stays', async ({
  page,
  server,
}) => {
  server.feeds.set('morning', about([], ['kestrel']));
  await page.goto(MORNING);
  const post = page.getByRole('region', { name: 'Open post' });
  await expect(post.getByRole('heading', { name: 'New one of hers' })).toBeVisible();
  server.feeds.set('morning', about(['pricing']));
  await hearFeeds(page, server);
  await expect(rows(page)).toHaveCount(0);
  await expect(post.getByRole('heading', { name: 'New one of hers' })).toBeVisible();
  // Into an empty list the next one comes at once, and it does not open either.
  server.store('pip', null, 'New price', ['pricing']);
  await expect(rows(page)).toHaveText([/New price/]);
  await expect(post.getByRole('heading', { name: 'New one of hers' })).toBeVisible();
});

const order = (page: Page, name: 'Newest' | 'Best') =>
  place(page).getByRole('group', { name: 'Order' }).getByRole('button', { name });

test('best first: the whole feed without the line, and back again as it was', async ({
  page,
  server,
}) => {
  server.ranks.set(1, 9).set(3, 5);
  await page.goto(MORNING);
  await expect(rows(page)).toHaveText([/New release/]);
  // There are two in all, though only one is new.
  await order(page, 'Best').click();
  await expect(rows(page)).toHaveText([/Old release/, /New release/]);
  await expect(place(page).getByText('That is everything new since')).toHaveCount(0);
  await expect(place(page).getByRole('button', { name: 'Earlier ones' })).toHaveCount(0);
  await expect(order(page, 'Best')).toBeFocused();
  // It opens a post and stays in that order.
  await rows(page).first().click();
  await expect(page).toHaveURL(/item=1$/);
  await expect(rows(page)).toHaveText([/Old release/, /New release/]);
  await order(page, 'Newest').click();
  await expect(rows(page)).toHaveText([/New release/]);
  await expect(place(page).getByText('That is everything new since yesterday.')).toBeVisible();
});

test('best first goes on at its lower end, and after the feed has ended too', async ({
  page,
  server,
}) => {
  server.mostRows = 1;
  server.feeds.set('morning', about(['releases', 'other']));
  await page.goto(MORNING);
  await expect(order(page, 'Best')).toBeEnabled();
  server.feeds.delete('morning');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(place(page).getByText('This feed has ended.').first()).toBeVisible();
  await order(page, 'Best').click();
  await expect(rows(page)).toHaveCount(4);
});

test('ended elsewhere, the earlier ones can still be read', async ({ page, server }) => {
  server.mostRows = 1;
  await end(page, server);
  await place(page).getByRole('button', { name: 'Earlier ones' }).click();
  await expect(rows(page)).toHaveText([/New release/, /Old release/]);
});

test('with a single post there is nothing to order', async ({ page, server }) => {
  server.store('pip', null, 'New price', ['pricing']);
  server.feeds.set('morning', about(['pricing']));
  await page.goto(MORNING);
  await expect(rows(page)).toHaveText([/New price/]);
  await expect(place(page).getByRole('group', { name: 'Order' })).toHaveCount(0);
});

test('the word that has brought a row stands there strong', async ({ page, server }) => {
  server.feeds.set('morning', about(['releases'], ['kestrel']));
  await page.goto(MORNING);
  const strong = (row: number) => rows(page).nth(row).locator('.strong').allTextContents();
  await expect(rows(page)).toHaveText([/New one of hers/, /New release/]);
  expect(await strong(0)).toEqual(['kestrel']);
  expect(await strong(1)).toEqual(['releases']);
});

test.describe('on the phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  /** A post covers the list, and behind it the feed becomes another one. */
  const changeBehindPost = async (page: Page, server: Server) => {
    await page.goto(MORNING);
    // Only then does it know how far the swarm had come when she looked.
    const seen = () => page.evaluate((key) => localStorage.getItem(key) ?? '', KEY);
    await expect.poll(async () => JSON.parse(await seen())).toMatchObject({ item: 4 });
    await rows(page).first().click();
    await expect(page).toHaveURL(/item=3$/);
    server.feeds.set('morning', about(['releases'], ['kestrel']));
    server.store('kestrel', null, 'Behind the post', ['other']);
    const asked = () => server.calls.filter(({ type }) => type === 'feed').length;
    const before = asked();
    await server.cut();
    await expect.poll(asked).toBeGreaterThan(before);
    await expect.poll(() => server.calls.at(-1)?.type).not.toBe('subscriptions');
  };

  test('what has come behind a post, and she has not seen, is new the next time', async ({
    page,
    server,
  }) => {
    await changeBehindPost(page, server);
    await page.goto(MORNING);
    await expect(rows(page)).toHaveText([/Behind the post/]);
    await expect(place(page).getByText(/everything new since/)).toBeVisible();
  });

  test('it is new also if she was in another tab before that', async ({ page, server }) => {
    await changeBehindPost(page, server);
    await hearFeeds(page, server);
    await page.goto(MORNING);
    await expect(rows(page)).toHaveText([/Behind the post/]);
    await expect(place(page).getByText(/everything new since/)).toBeVisible();
  });

  test('once she is back at the list she has looked', async ({ page, server }) => {
    await changeBehindPost(page, server);
    await page.goBack();
    await expect(rows(page)).toHaveText([/Behind the post/, /New one of hers/, /New release/]);
    await page.goto(MORNING);
    await expect(place(page).getByText(/^Nothing new since/)).toBeVisible();
  });

  test('what is new stands beside Newest and Best, clear of the plus and of the first row', async ({
    page,
    server,
  }) => {
    await page.goto(MORNING);
    await expect(order(page, 'Best')).toBeEnabled();
    const top = () => rows(page).first().boundingBox();
    const before = await top();
    server.store('heron', null, 'Newest release', ['releases']);
    const news = place(page)
      .getByRole('group', { name: 'Order' })
      .getByRole('button', { name: '1 new' });
    await expect(news).toBeVisible();
    expect(await top()).toEqual(before);
    // What a finger meets in a column through its middle, from the sentence down to the first row.
    const met = await news.evaluate((button) => {
      const { left, width, top, bottom } = button.getBoundingClientRect();
      const at = (y: number) => document.elementFromPoint(left + width / 2, y);
      return [top + 1, bottom + 3].map((y) => at(y) === button);
    });
    expect(met).toEqual([true, true]);
    await news.click();
    await expect(rows(page)).toHaveText([/Newest release/, /New release/]);
  });

  test('the way back says where she came from, and leads there', async ({ page }) => {
    await page.goto('/s/atlas/topic/releases');
    await page.evaluate((address) => navigation.navigate(address), MORNING);
    await expect(heading(page)).toBeVisible();
    await place(page).getByRole('button', { name: 'releases', exact: true }).click();
    await expect(page).toHaveURL(/topic\/releases$/);
  });

  test('from a post in it to its author and back: the way back still says where she came from', async ({
    page,
  }) => {
    await page.goto('/s/atlas/topic/releases');
    await page.evaluate((address) => void navigation.navigate(address), MORNING);
    await rows(page).first().click();
    const post = page.getByRole('region', { name: 'Open post' });
    await post.getByRole('link', { name: 'heron' }).first().click();
    await expect(page).toHaveURL('/s/atlas/by/heron');
    await page.goBack();
    await post.getByRole('button', { name: 'morning', exact: true }).click();
    await expect(page).toHaveURL(MORNING);
    await place(page).getByRole('button', { name: 'releases', exact: true }).click();
    await expect(page).toHaveURL('/s/atlas/topic/releases');
  });

  test('a post covers the list, and back it is what the feed is by now', async ({
    page,
    server,
  }) => {
    await page.goto(MORNING);
    await rows(page).first().click();
    await expect(page).toHaveURL(/item=3$/);
    server.feeds.set('morning', about(['releases'], ['kestrel']));
    // The page hears of it with the next line.
    await server.cut();
    await expect
      .poll(() => server.calls.filter(({ type }) => type === 'subscriptions').length)
      .toBe(2);
    await page.goBack();
    await expect(rows(page)).toHaveText([/New one of hers/, /New release/]);
  });
});
