// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Locator, type Page } from '@playwright/test';
import { Server } from '../board/server';
import { scrollTo, T, test, titlesFromNow, waitOnce } from '../board/swarms';

const store = (server: Server, title: string, at: number, author = 'heron') =>
  server.store(author, null, title, ['talk'], T + at).item;
const list = (page: Page) => page.locator('section.list');
const field = (page: Page) => page.getByRole('textbox', { name: 'Search' });
const head = (page: Page) => list(page).getByRole('heading', { level: 1 });
const rows = (page: Page) => list(page).locator('a[data-item]');
const title = (page: Page) =>
  page.getByRole('region', { name: 'Open post' }).getByRole('heading', { level: 1 });
const said = (page: Page) => list(page).locator('p[role="status"]');
const top = async (page: Page) => (await rows(page).first().boundingBox())?.y;
const rest = (page: Page) => page.clock.runFor(300);
/** It answers everything but the search, until it is let go. */
function holdSearch(server: Server): { isAsked: () => boolean; letGo: () => void } {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  let isAsked = false;
  server.onCall = (call) => {
    if (call.type !== 'feed' || !call.words) return true;
    isAsked = true;
    return promise;
  };
  return { isAsked: () => isAsked, letGo: () => resolve(true) };
}

test('found in both, by time, each with its swarm, and Escape brings back what was there', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Promises', 2);
  store(support, 'Refunds take nine days', 3);
  await page.goto('/');
  await rows(page).filter({ hasText: 'Promises' }).click();
  await expect(title(page)).toHaveText('Promises');
  await page.keyboard.press('/');
  await page.keyboard.type('refunds');
  await expect(rows(page)).toHaveCount(2);
  await expect(page).toHaveURL('/?words=refunds');
  await expect(rows(page).first()).toContainText('Refunds take nine days');
  await expect(rows(page).first()).toContainText('support');
  await expect(rows(page).last()).toContainText('platform');
  await expect(said(page)).toHaveCount(0);
  await expect(title(page)).toHaveText('Promises');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/?words=refunds&in=support&item=2');
  await expect(title(page)).toHaveText('Refunds take nine days');
  await field(page).focus();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/?in=support&item=1');
  await expect(title(page)).toHaveText('Promises');
  await expect(rows(page)).toHaveCount(3);
});

test('what she opens in a search does not outlast it', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Promises', 2);
  store(support, 'Night shift', 3);
  await page.goto('/');
  await expect(title(page)).toHaveText('Night shift');
  await field(page).fill('promises');
  await expect(rows(page)).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('Promises');
  // It is not among these, and what she read before stays beside them.
  await field(page).fill('refunds');
  await expect(rows(page)).toHaveText(/Refunds fail/);
  await expect(title(page)).toHaveText('Night shift');
  await field(page).fill('promises');
  await expect(rows(page)).toHaveText(/Promises/);
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('Promises');
  await field(page).focus();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/');
  await expect(title(page)).toHaveText('Night shift');
});

test('she types on, and what she opened stays as long as it is found', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Promises', 2);
  store(support, 'Night shift', 3);
  await page.goto('/');
  await expect(title(page)).toHaveText('Night shift');
  await field(page).fill('promise');
  await expect(rows(page)).toHaveText(/Promises/);
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('Promises');
  const titles = await titlesFromNow(page);
  await field(page).focus();
  await page.keyboard.press('End');
  await page.keyboard.type('s');
  await expect(page).toHaveURL('/?words=promises');
  await expect(rows(page)).toHaveText(/Promises/);
  await rest(page);
  expect(await titles()).toEqual(['Promises']);
});

test('what is found while she answers takes no post from under her hand', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Promises', 2);
  store(support, 'Night shift', 3);
  await page.goto('/');
  await expect(title(page)).toHaveText('Night shift');
  await field(page).fill('promises');
  await expect(rows(page)).toHaveText(/Promises/);
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('Promises');
  const [late, first] = [holdSearch(platform), holdSearch(support)];
  await field(page).fill('refunds');
  await expect.poll(() => late.isAsked() && first.isAsked()).toBe(true);
  const reply = page.getByRole('region', { name: 'Open post' }).getByRole('textbox');
  await reply.click();
  await page.keyboard.type('Yes, ');
  // It says that what is open is not among them.
  first.letGo();
  await expect(async () => {
    await waitOnce(page);
    await expect(rows(page)).toHaveCount(0, { timeout: 100 });
  }).toPass();
  late.letGo();
  await expect(rows(page)).toHaveText(/Refunds fail/);
  await page.keyboard.type('nine days');
  await expect(title(page)).toHaveText('Promises');
  await expect(reply).toHaveValue('Yes, nine days');
});

test('an address with a search opens the first that is found', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Night shift', 2);
  await page.goto('/?words=refunds');
  await expect(title(page)).toHaveText('Refunds fail');
  await page.goto('/?words=invoice');
  await expect(title(page)).toHaveText('Night shift');
});

test('she presses what is found while one still owes the names: no row goes away for it', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Promises', 2);
  await page.goto('/');
  await expect(rows(page)).toHaveCount(2);
  support.onCall = (call) => call.type !== 'names' || new Promise(() => {});
  const answered = Promise.withResolvers();
  platform.onCall = ({ type }) => {
    // Once the answer is on its way.
    if (type === 'names') setTimeout(answered.resolve);
    return true;
  };
  await field(page).fill('refunds');
  await answered.promise;
  // What is asked of the page now is behind it. From then on the names of support have their time.
  await page.evaluate(() => {});
  await page.clock.runFor(1_500);
  await expect(rows(page)).toHaveText(/Refunds fail/);
  const counts = await page.evaluateHandle(() => {
    const counts = new Set<number>();
    const look = () => counts.add(document.querySelectorAll('section.list a[data-item]').length);
    look();
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true });
    return counts;
  });
  await rows(page).click();
  await expect(page).toHaveURL('/?words=refunds&in=platform&item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  await page.clock.runFor(1_500);
  expect(await counts.evaluate((counts) => [...counts])).toEqual([1]);
});

test('nowhere is not said of a word that is still being typed', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  await page.goto('/');
  await expect(rows(page)).toHaveCount(1);
  await field(page).fill('invo');
  await expect(head(page)).toHaveText('invo');
  await expect.poll(() => support.calls.some(({ type }) => type === 'names')).toBe(true);
  await expect(list(page).getByRole('status', { name: 'Loading' })).toHaveCount(0);
  await expect(said(page)).toHaveCount(0);
  await rest(page);
  await expect(said(page)).toHaveText('In no post and no comment');
});

test('a member who is found: the warning stands there, and the way back is to the results', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  const promises = support.store('magpie', null, 'Promises', ['talk'], T + 2);
  promises.rating = { good: 0, bad: 4, badly: true };
  support.members = ['magpie'];
  await page.goto('/');
  await expect(rows(page)).toHaveCount(2);
  await field(page).fill('magpie');
  await rest(page);
  const near = list(page).locator('a[data-near]');
  await expect(near).toContainText('Badly rated');
  await page.setViewportSize({ width: 390, height: 800 });
  await near.click();
  await expect(page).toHaveURL('/by/magpie?in=support');
  await page.getByRole('button', { name: 'Results' }).click();
  await expect(page).toHaveURL('/?words=magpie');
});

test('loaded on the phone, and one lets her in late: whoever is called so stands there from both', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.members = ['heron'];
  support.members = ['heron'];
  const { promise, resolve } = Promise.withResolvers<boolean>();
  support.onHello = () => promise;
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/?words=heron');
  await expect.poll(() => platform.calls.some(({ type }) => type === 'feed')).toBe(true);
  for (let seconds = 0; seconds < 4; seconds += 1) await waitOnce(page);
  resolve(true);
  await expect(list(page).locator('a[data-near]')).toHaveText([/platform/, /support/]);
  await expect(said(page)).toHaveText('In no post and no comment');
});

test('all were away, and one is back after the other: whoever is called so stands there from both', async ({
  page,
  swarms: { platform, support },
}) => {
  const near = list(page).locator('a[data-near]');
  platform.members = ['heron'];
  support.members = ['heron'];
  for (const server of [platform, support]) server.onHello = () => false;
  await page.goto('/?words=heron');
  await expect(list(page).getByText('The search starts when the connection is back')).toBeVisible();
  for (const [server, here] of [
    [support, [/support/]],
    [platform, [/platform/, /support/]],
  ] as const) {
    server.onHello = () => true;
    await expect(async () => {
      await waitOnce(page);
      await expect(near).toHaveText([...here], { timeout: 100 });
    }).toPass();
  }
});

test('one never says who is called so, and another lets her in late: the others stand there all the same', async ({
  page,
  swarms: { platform, support },
}) => {
  const office = new Server('office');
  await office.open(page);
  await page.addInitScript(() => localStorage.setItem('name/office', 'dana'));
  for (const server of [office, platform]) server.members = ['heron'];
  support.onCall = ({ type }) => type !== 'names' || new Promise(() => {});
  office.onHello = () => false;
  await page.goto('/?words=heron');
  const near = list(page).locator('a[data-near]');
  // Each time the names of support have their second, and not only the first time.
  for (const here of [[/platform/], [/office/, /platform/]]) {
    await expect(async () => {
      await waitOnce(page);
      await expect(near).toHaveText(here, { timeout: 100 });
    }).toPass();
    office.onHello = () => true;
  }
});

test('nowhere is said only when all have answered, however long one takes', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Promises', 2);
  await page.goto('/');
  await expect(rows(page)).toHaveCount(2);
  const held = holdSearch(support);
  await field(page).fill('promises');
  await expect.poll(held.isAsked).toBe(true);
  await rest(page);
  for (let seconds = 0; seconds < 3; seconds += 1) await waitOnce(page);
  await expect(head(page)).toHaveText('Searching');
  await expect(said(page)).toHaveCount(0);
  held.letGo();
  await expect(rows(page)).toHaveCount(1);
  await expect(head(page)).toHaveText('Results');
  await field(page).fill('invoice');
  await rest(page);
  await expect(said(page)).toHaveText('In no post and no comment');
  await expect(head(page)).toHaveText('invoice');
});

test('one was not searched: said above what is found, and behind that nothing is', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Promises', 2);
  await page.goto('/');
  await expect(rows(page)).toHaveCount(2);
  support.turnOut({ code: 'key_changed' });
  await field(page).fill('refunds');
  await expect(rows(page)).toHaveCount(1);
  await expect(said(page)).toHaveText("support wasn't searched");
  await field(page).fill('promises');
  await rest(page);
  await expect(said(page)).toHaveText("In no post and no comment, but support wasn't searched");
  await field(page).fill('refunds promises');
  await rest(page);
  await expect(said(page)).toHaveText("In no post and no comment, but support wasn't searched");
  await expect(head(page)).toHaveText('promises');
  await expect(rows(page)).toHaveCount(1);
});

test('two that were not searched are named, and three are counted', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  const others = ['office', 'sales'].map((swarm) => new Server(swarm));
  for (const server of [...others, support]) server.refusal = { code: 'key_changed' };
  for (const server of others) await server.open(page);
  await page.addInitScript(() => localStorage.setItem('name/office', 'dana'));
  await page.goto('/?words=refunds');
  await expect(said(page)).toHaveText("office and support weren't searched");
  await page.evaluate(() => localStorage.setItem('name/sales', 'dana'));
  await page.reload();
  await expect(said(page)).toHaveText("three swarms weren't searched");
  await expect(rows(page)).toHaveCount(1);
});

test('one that owes its answer falls silent: the line comes, and no row moves for it', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Refunds take nine days', 2);
  await page.goto('/');
  await expect(rows(page)).toHaveCount(2);
  const held = holdSearch(support);
  await field(page).fill('refunds');
  await expect.poll(held.isAsked).toBe(true);
  await expect(async () => {
    await waitOnce(page);
    await expect(rows(page)).toHaveCount(1, { timeout: 100 });
  }).toPass();
  const before = await top(page);
  await expect(list(page).getByText("wasn't searched")).toHaveCount(0);
  support.onHello = () => false;
  await support.cut();
  await expect(said(page)).toHaveText("support wasn't searched");
  expect(await top(page)).toBe(before);
  // It comes back, and what it has waits.
  support.onCall = () => true;
  support.onHello = () => true;
  await expect(async () => {
    await waitOnce(page);
    await expect(page.getByRole('button', { name: '1 new' })).toBeVisible({ timeout: 100 });
  }).toPass();
  expect(await top(page)).toBe(before);
  await page.getByRole('button', { name: '1 new' }).click();
  await expect(rows(page)).toHaveCount(2);
  await expect(said(page)).toHaveCount(0);
});

test('one that has answered was searched, also if its line drops then', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Refunds take nine days', 2);
  await page.goto('/?words=refunds');
  await expect(rows(page)).toHaveCount(2);
  const before = await top(page);
  support.onHello = () => false;
  await support.cut();
  for (let seconds = 0; seconds < 3; seconds += 1) await waitOnce(page);
  await expect(rows(page)).toHaveCount(2);
  await expect(said(page)).toHaveCount(0);
  expect(await top(page)).toBe(before);
});

test('a name in two swarms is two rows, each with its swarm, and three at most stand above the posts', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.members = ['heron', 'heron-ops'];
  support.members = ['heron', 'heron-care'];
  await page.goto('/?words=heron');
  await rest(page);
  const near = list(page).locator('a[data-near]');
  await expect(near).toHaveCount(4);
  await expect(near.nth(0)).toHaveAttribute('href', '/by/heron?in=platform');
  await expect(near.nth(2)).toHaveAttribute('href', '/by/heron?in=support');
  await expect(near.nth(2)).toContainText('support');
  await expect(said(page)).toHaveText('In no post and no comment');
  store(platform, 'heron, look', 1);
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await expect(near).toHaveCount(3);
  await expect(near.nth(1)).toHaveAttribute('href', '/by/heron?in=support');
});

test('nobody can be reached: the search waits for the connection', async ({
  page,
  swarms: { platform, support },
}) => {
  for (const server of [platform, support]) server.onHello = () => false;
  await page.goto('/?words=refunds');
  await expect(list(page).getByText('The search starts when the connection is back')).toBeVisible();
  await expect(list(page).getByText(/^No connection since/)).toBeVisible();
  await expect(head(page)).toHaveText('refunds');
});

test('a page that is too old does not say that it searches', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  await page.goto('/');
  await expect(rows(page)).toHaveCount(1);
  for (const server of [platform, support]) {
    server.refusal = { code: 'version', server: 99 };
    await server.cut();
  }
  await expect(async () => {
    await waitOnce(page);
    const said = page.getByText('Qualm was updated.').filter({ visible: true });
    await expect(said).toHaveCount(1, { timeout: 100 });
  }).toPass();
  await field(page).fill('refunds');
  await expect(head(page)).toHaveText('refunds');
  await rest(page);
  await expect(head(page)).toHaveText('refunds');
  await expect(list(page).getByText('The search starts')).toHaveCount(0);
});

for (const width of [390, 1024])
  test(`at ${width} she searches where the field stands there, and it keeps the caret`, async ({
    page,
    swarms: { platform, support },
  }) => {
    await page.setViewportSize({ width, height: 800 });
    store(platform, 'Refunds fail', 1);
    store(support, 'Refunds take nine days', 2);
    await page.goto('/');
    await expect(rows(page)).toHaveCount(2);
    if (width === 390) await page.goto('/?words=re');
    else await page.keyboard.press('/');
    await field(page).focus();
    await page.keyboard.press('End');
    await page.keyboard.type(width === 390 ? 'funds' : 'refunds');
    await expect(field(page)).toHaveValue('refunds');
    await expect(page).toHaveURL('/?words=refunds');
    await expect(rows(page)).toHaveCount(2);
  });

for (const width of [1024, 1440])
  test(`at ${width} New post out of a search knows what is open in it, and Close leads back to it`, async ({
    page,
    swarms: { platform, support },
  }) => {
    await page.setViewportSize({ width, height: 800 });
    store(platform, 'Refunds fail', 1);
    store(support, 'Promises', 2);
    await page.goto('/?words=refunds');
    await expect(title(page)).toHaveText('Refunds fail');
    await page.getByRole('link', { name: 'New post' }).click();
    await expect(page).toHaveURL('/new?in=platform&item=1');
    await page.getByRole('textbox', { name: 'Title' }).fill('I call them');
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page).toHaveURL('/?words=refunds');
    await expect(rows(page)).toHaveText(/Refunds fail/);
    // A search begun beside a new post is one through all of them.
    await page.goForward();
    await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('I call them');
    await (width === 1024 ? page.getByRole('button', { name: 'Search' }) : field(page)).click();
    await field(page).fill('promises');
    await expect(page).toHaveURL('/?words=promises');
    await expect(rows(page)).toHaveText(/Promises/);
  });

const several = (page: Page) => page.getByRole('link', { name: 'Search all swarms' });
const inOne = (page: Page) => page.getByText('Only in platform', { exact: true });
for (const width of [1440, 820, 390])
  test(`${width} wide, from the search in platform one press leads to that in all swarms, and she types on`, async ({
    page,
    swarms: { platform, support },
  }) => {
    store(platform, 'Refunds fail', 1);
    store(support, 'Refunds take nine days', 2);
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/s/platform/');
    await expect(rows(page)).toHaveCount(1);
    await expect(several(page)).toHaveCount(0);
    if (width === 390) await page.goto('/s/platform/?words=ref');
    else {
      if (width === 820) await page.keyboard.press('/');
      else await field(page).focus();
      await page.keyboard.type('r');
      await expect(several(page)).toBeVisible();
      const before = await several(page).boundingBox();
      await page.keyboard.type('ef');
      await expect(rows(page)).toHaveCount(1);
      expect(await several(page).boundingBox()).toEqual(before);
      await page.keyboard.type('x');
      await expect(rows(page)).toHaveCount(0);
      expect(await several(page).boundingBox()).toEqual(before);
      await page.keyboard.press('Backspace');
    }
    await expect(rows(page)).toHaveCount(1);
    await expect(inOne(page)).toBeVisible();
    await several(page).click();
    // What she reads goes along. On the phone it would lie over the list.
    await expect(page).toHaveURL(width === 390 ? '/?words=ref' : '/?words=ref&in=platform&item=1');
    await expect(rows(page)).toHaveCount(2);
    await expect(several(page)).toHaveCount(0);
    await expect(field(page)).toBeFocused();
    await page.keyboard.type('unds t');
    await expect(rows(page)).toHaveCount(1);
    await page.goBack();
    await expect(page).toHaveURL('/s/platform/?words=ref');
    await expect(rows(page)).toHaveCount(1);
    await expect(several(page)).toBeVisible();
  });

const fresh = (page: Page) => page.getByRole('button', { name: '1 new' });
const edge = async (one: Locator) => {
  const box = await one.boundingBox();
  return box && box.x + box.width;
};
/** At the right end of the line below the field, or on the phone of the one above it. */
async function expectAtItsPlace(page: Page, width: number): Promise<void> {
  await expect(fresh(page)).toBeInViewport({ ratio: 1 });
  const isPhone = width === 390;
  const beside = isPhone
    ? page.locator('search')
    : list(page).getByRole('link', { name: 'New post' });
  expect(await edge(fresh(page))).toBe(await edge(beside));
  const [own, other] = [await fresh(page).boundingBox(), await field(page).boundingBox()];
  if (!own || !other) throw new Error('both are there');
  expect(own.height).toBe(isPhone ? 34 : 26);
  if (isPhone) expect(own.y + own.height).toBeLessThanOrEqual(other.y);
  else expect(own.y).toBeGreaterThanOrEqual(other.y + other.height);
}
for (const width of [820, 390])
  for (const isOne of [false, true])
    test(`${width} wide, ${isOne ? 'one swarm' : 'a late swarm'} has more of what she searches: the number says so, and no row moves before she lets it in`, async ({
      page,
      swarms: { platform, support },
    }) => {
      await page.setViewportSize({ width, height: 700 });
      for (let at = 0; at < 20; at += 1) store(platform, `Refunds ${at}`, at);
      const held = holdSearch(support);
      if (isOne) await page.addInitScript(() => localStorage.removeItem('name/support'));
      else store(support, 'Refunds take nine days', 30);
      await page.goto(isOne ? '/s/platform/?words=refunds' : '/?words=refunds');
      await expect(async () => {
        await waitOnce(page);
        await expect(rows(page)).toHaveCount(20, { timeout: 100 });
      }).toPass();
      const before = await top(page);
      if (isOne) store(platform, 'Refunds take nine days', 30);
      else held.letGo();
      await expect(fresh(page)).toBeVisible();
      await expectAtItsPlace(page, width);
      expect(await top(page)).toBe(before);
      await scrollTo(list(page).locator('.rows'), 300);
      await expectAtItsPlace(page, width);
      await fresh(page).click();
      await expect(rows(page).first()).toContainText('Refunds take nine days');
      await expect(fresh(page)).toHaveCount(0);
      // On the phone the line goes that was kept for whoever owed.
      if (width === 820 || isOne) expect(await top(page)).toBe(before);
    });

test('820 wide, in the search of one of several swarms the number takes the place of its name, and the way to all stays where it is', async ({
  page,
  swarms: { platform },
}) => {
  await page.setViewportSize({ width: 820, height: 700 });
  store(platform, 'Refunds fail', 1);
  await page.goto('/s/platform/?words=refunds');
  await expect(rows(page)).toHaveCount(1);
  const [before, way] = [await top(page), await several(page).boundingBox()];
  const name = await inOne(page).boundingBox();
  store(platform, 'Refunds take nine days', 2);
  await expect(fresh(page)).toBeInViewport({ ratio: 1 });
  await expect(inOne(page)).toBeHidden();
  expect(await several(page).boundingBox()).toEqual(way);
  expect((await fresh(page).boundingBox())?.x).toBe(name?.x);
  expect(await top(page)).toBe(before);
  await fresh(page).click();
  await expect(rows(page)).toHaveCount(2);
  await expect(inOne(page)).toBeVisible();
});

for (const width of [1440, 390])
  test(`${width} wide, in the search of one of several swarms the number stands at its own place, once, and the name stays`, async ({
    page,
    swarms: { platform },
  }) => {
    await page.setViewportSize({ width, height: 700 });
    store(platform, 'Refunds fail', 1);
    await page.goto('/s/platform/?words=refunds');
    await expect(rows(page)).toHaveCount(1);
    store(platform, 'Refunds take nine days', 2);
    await expect(fresh(page)).toBeInViewport({ ratio: 1 });
    await expect(inOne(page)).toBeVisible();
  });

// The longer one takes two lines.
for (const name of ['support', 'customer-support-north-america-1'])
  test(`820 wide, that ${name} wasn't searched stays in its line with the number while she scrolls, and \`k\` leaves no row behind it`, async ({
    page,
    swarms: { platform, support },
  }) => {
    await page.setViewportSize({ width: 820, height: 700 });
    for (let at = 0; at < 20; at += 1) store(platform, `Refunds ${at}`, at);
    const out = name === 'support' ? support : new Server(name);
    if (out !== support) await out.open(page);
    out.onHello = () => false;
    await page.addInitScript((name) => localStorage.setItem(`name/${name}`, 'dana'), name);
    await page.goto('/?words=refunds');
    const sentence = said(page).filter({ hasText: `${name} wasn't searched` });
    await expect(async () => {
      await waitOnce(page);
      await expect(sentence).toBeVisible({ timeout: 100 });
    }).toPass();
    const before = await sentence.boundingBox();
    const end = (before?.y ?? NaN) + (before?.height ?? NaN);
    await rows(page).nth(12).click();
    await scrollTo(list(page).locator('.rows'), 700);
    store(platform, 'Refunds take nine days', 30);
    await expectAtItsPlace(page, 820);
    expect(await sentence.boundingBox()).toEqual(before);
    for (let at = 11; at > 5; at -= 1) {
      await page.keyboard.press('k');
      await expect(rows(page).nth(at)).toHaveAttribute('aria-current', 'true');
      expect((await rows(page).nth(at).boundingBox())?.y).toBeGreaterThanOrEqual(end);
    }
  });

test('820 wide, a heading over some of what is found stands below the line of the number, and goes with its rows', async ({
  page,
  swarms: { platform },
}) => {
  await page.setViewportSize({ width: 820, height: 700 });
  await page.addInitScript(() => localStorage.removeItem('name/support'));
  for (let at = 0; at < 20; at += 1) store(platform, `Refunds ${at}`, at);
  await page.goto('/s/platform/?words=refunds%20zebra');
  const heading = list(page).getByRole('heading', { level: 2, name: 'zebra' });
  await expect(async () => {
    await waitOnce(page);
    await expect(heading).toBeVisible({ timeout: 100 });
  }).toPass();
  const [head, box] = [
    await heading.boundingBox(),
    await list(page).locator('.rows').boundingBox(),
  ];
  expect(head?.y).toBe((box?.y ?? NaN) + 33);
  await scrollTo(list(page).locator('.rows'), 100);
  expect((await heading.boundingBox())?.y).toBe((head?.y ?? NaN) - 100);
});

for (const isOne of [false, true])
  test(`820 wide, nothing is found in ${isOne ? 'one swarm' : 'two'}: that is said in one line, and what comes then comes in by itself`, async ({
    page,
    swarms: { platform, support },
  }) => {
    await page.setViewportSize({ width: 820, height: 700 });
    if (isOne) await page.addInitScript(() => localStorage.removeItem('name/support'));
    store(platform, 'Night shift', 1);
    await page.goto(isOne ? '/s/platform/?words=refunds' : '/?words=refunds');
    const nowhere = said(page).filter({ hasText: 'In no post and no comment' });
    await expect(async () => {
      await waitOnce(page);
      await expect(nowhere).toBeVisible({ timeout: 100 });
    }).toPass();
    expect((await nowhere.boundingBox())?.height).toBeLessThan(30);
    const counts = await page.evaluateHandle(() => {
      const counts = new Set<number>();
      const look = () => counts.add(document.querySelectorAll('section.list .fresh').length);
      look();
      new MutationObserver(look).observe(document.body, { childList: true, subtree: true });
      return counts;
    });
    store(isOne ? platform : support, 'Refunds take nine days', 30);
    await expect(rows(page)).toHaveText(/Refunds take nine days/);
    expect(await counts.evaluate((counts) => [...counts])).toEqual([0]);
    // There the next one waits, and has its place.
    const before = await top(page);
    store(platform, 'Refunds fail', 31);
    await expectAtItsPlace(page, 820);
    expect(await top(page)).toBe(before);
  });

test('with one swarm nothing leads to others', async ({ page, swarms: { platform } }) => {
  store(platform, 'Refunds fail', 1);
  await page.addInitScript(() => localStorage.removeItem('name/support'));
  await page.goto('/s/platform/?words=refunds');
  await expect(rows(page)).toHaveCount(1);
  await expect(several(page)).toHaveCount(0);
});

test('all swarms searched in another tab: this one goes on hearing single keys', async ({
  page,
  swarms: { platform },
}) => {
  store(platform, 'Refunds fail', 1);
  await page.goto('/s/platform/?words=refunds');
  await expect(rows(page)).toHaveCount(1);
  const opened = page.context().waitForEvent('page');
  await several(page).click({ modifiers: ['ControlOrMeta'] });
  await expect(await opened).toHaveURL('/?words=refunds&in=platform&item=1');
  await page.keyboard.type('?');
  await expect(page.getByText('These keys')).toBeVisible();
});

for (const [what, width, words, isCut, isFound] of [
  ['both answer', 1440, 'refunds', false, true],
  ['support is out of reach', 820, 'refunds', true, true],
  ['nothing is found', 1440, 'invoicing', false, false],
] as const)
  test(`all swarms searched from one, and ${what}: what she reads stays, with her begun reply`, async ({
    page,
    swarms: { platform, support },
  }) => {
    for (const [at, name] of ['Third refunds', 'Second refunds', 'First refunds'].entries())
      store(platform, name, at);
    store(support, 'Refunds elsewhere', 8);
    store(support, 'Release 4.2 is out', 9);
    if (isCut) support.onHello = () => false;
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/s/platform/?words=refunds');
    await rows(page).filter({ hasText: 'Third' }).click();
    await expect(title(page)).toHaveText('Third refunds');
    if (!isFound) await page.goto(`/s/platform/?words=${words}&item=1`);
    const reply = page.getByRole('textbox', { name: /^Reply/ });
    await reply.fill('Same here');
    await several(page).click();
    await expect(page).toHaveURL(`/?words=${words}&in=platform&item=1`);
    await expect(title(page)).toHaveText('Third refunds');
    await expect(reply).toHaveValue('Same here');
    await expect(field(page)).toBeFocused();
    const lit = list(page).locator('a[data-item][aria-current]');
    if (isFound) await expect(lit).toContainText('Third refunds');
    await page.goBack();
    await expect(page).toHaveURL(`/s/platform/?words=${words}&item=1`);
    await expect(title(page)).toHaveText('Third refunds');
    await expect(reply).toHaveValue('Same here');
  });
