// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Locator, type Page } from '@playwright/test';
import examples from '../../../crates/wire/examples.json' with { type: 'json' };
import { Server, settled } from '../board/server';
import { scrollTo, T, test, titlesFromNow, waitOnce } from '../board/swarms';
import { later } from '../press';

const store = (server: Server, title: string, at: number, author = 'heron') =>
  server.store(author, null, title, ['talk'], T + at).item;
const list = (page: Page) => page.locator('section.list');
const field = (page: Page) => page.getByRole('combobox', { name: 'Search' });
const head = (page: Page) => list(page).getByRole('heading', { level: 1 });
const rows = (page: Page) => list(page).locator('a[data-item]');
const title = (page: Page) =>
  page.getByRole('region', { name: 'Open post' }).getByRole('heading', { level: 1 });
/** Its line is there all through a search, also with nothing in it. */
const said = (page: Page) => list(page).getByRole('status').filter({ hasText: /[a-z]/ });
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
  await field(page).fill('refunds');
  await expect.poll(() => searchedIn(platform)).toContain('names refunds');
  // From then on the names of support have their time.
  await settled(page, platform);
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

test('one that never answers is waited for once, and not for the names again', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Promises', 2);
  platform.members = ['refunds-bot'];
  await page.goto('/');
  await expect(rows(page)).toHaveCount(2);
  support.members = ['refunds-desk'];
  const { promise, resolve } = Promise.withResolvers<boolean>();
  support.onCall = (call) =>
    !(call.type === 'names' || (call.type === 'feed' && call.words)) || promise;
  const begun = await page.evaluate(() => Date.now());
  await field(page).fill('refunds');
  await expect.poll(() => searchedIn(platform)).toContain('names refunds');
  await settled(page, platform);
  await expect(async () => {
    await page.clock.runFor(100);
    await expect(rows(page)).toHaveText(/Refunds fail/, { timeout: 50 });
  }).toPass({ intervals: [10] });
  await expect(list(page).locator('a[data-near]')).toHaveText(/refunds-bot/);
  expect(await page.evaluate((since) => Date.now() - since, begun)).toBeLessThan(1_300);
  // Nobody was sure of the names, so for the same word they are asked for anew.
  resolve(true);
  await expect(async () => {
    await field(page).fill('refund');
    await field(page).fill('refunds');
    await expect(list(page).locator('a[data-near]')).toHaveCount(2, { timeout: 500 });
  }).toPass();
  // Now they are known, also to whoever comes Back from one of them.
  const asked = () => support.calls.filter(({ type }) => type === 'names').length;
  const before = asked();
  await field(page).fill('refund');
  await field(page).fill('refunds');
  await expect(rows(page)).toHaveText(/Refunds fail/);
  await list(page).locator('a[data-near]').first().click();
  await expect(page).toHaveURL('/by/refunds-bot?in=platform');
  await page.goBack();
  await expect(rows(page)).toHaveText(/Refunds fail/);
  await expect(list(page).locator('a[data-near]')).toHaveCount(2);
  expect(asked()).toBe(before);
});

for (const [where, address] of [
  ['one swarm', '/s/platform/'],
  ['all of them', '/'],
] as const)
  test(`in ${where} the line drops while each word is asked for by itself: the search waits for it`, async ({
    page,
    swarms: { platform, support },
  }) => {
    store(platform, 'Refunds fail', 1);
    await page.goto(address);
    await expect(rows(page)).toHaveCount(1);
    for (const server of [platform, support])
      server.onCall = (call) => {
        if (call.type !== 'feed' || !call.words || call.words.includes(' ')) return true;
        server.onHello = () => false;
        return false;
      };
    await field(page).fill('invoice harbour');
    await expect(async () => {
      await waitOnce(page);
      const waits = list(page).getByText('The search starts when the connection is back');
      await expect(waits).toBeVisible({ timeout: 100 });
    }).toPass();
    await expect(head(page)).toHaveText('invoice harbour');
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

for (const [title, count] of [
  ['Refunds fail', 1],
  ['Promises', 0],
] as const)
  test(`one that has said its posts and not yet whom it has is still searched: ${count} found`, async ({
    page,
    swarms: { platform, support },
  }) => {
    store(platform, title, 1);
    support.members = ['refunds-desk'];
    const { promise, resolve } = Promise.withResolvers<boolean>();
    let isAsked = false;
    support.onCall = ({ type }) => {
      if (type !== 'names') return true;
      isAsked = true;
      return promise;
    };
    await page.goto('/');
    await field(page).fill('refunds');
    await expect.poll(() => isAsked).toBe(true);
    await expect(async () => {
      await waitOnce(page);
      await expect(said(page)).toHaveText('Still searching support', { timeout: 100 });
    }).toPass({ intervals: [10] });
    await expect(rows(page)).toHaveCount(count);
    for (let seconds = 0; seconds < 3; seconds += 1) await waitOnce(page);
    await expect(said(page)).toHaveText('Still searching support');
    resolve(true);
    await expect(said(page).filter({ hasText: 'Still searching' })).toHaveCount(0);
    if (count) await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();
    else await expect(list(page).getByRole('option', { name: /^refunds-desk/ })).toBeVisible();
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
    [platform, [/support/, /platform/]],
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
  await expect.poll(() => searchedIn(platform)).toContain('promises');
  await settled(page, platform);
  await rest(page);
  for (let seconds = 0; seconds < 3; seconds += 1) await waitOnce(page);
  await expect(head(page)).toHaveText('Searching');
  await expect(said(page)).toHaveText('Still searching support');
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
  await expect(said(page)).toHaveText("Three swarms weren't searched");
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
  await expect(said(page)).toHaveText('Still searching support');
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
  await expect(said(page)).toHaveCount(0);
  expect(await top(page)).toBe(before);
  await page.getByRole('button', { name: '1 new' }).click();
  await expect(rows(page)).toHaveCount(2);
});

const LONG = ['customer-support-north-america-1', 'customer-support-north-america-2'];
/** Remembered besides the two. */
async function openMore(page: Page, names: readonly string[]): Promise<Server[]> {
  const servers = names.map((name) => new Server(name));
  for (const server of servers) await server.open(page);
  await page.addInitScript((names) => {
    for (const name of names) localStorage.setItem(`name/${name}`, 'dana');
  }, names);
  return servers;
}
async function searchUntilRows(page: Page, count: number): Promise<void> {
  await field(page).fill('refunds');
  await expect(async () => {
    await page.clock.runFor(200);
    await expect(rows(page)).toHaveCount(count, { timeout: 50 });
    await expect(rows(page).first()).toContainText('Refunds', { timeout: 50 });
  }).toPass({ intervals: [10] });
}

for (const [width, address] of [
  [1440, '/'],
  [820, '/'],
  [390, '/'],
  [1440, '/s/platform/search'],
  [820, '/s/platform/search'],
] as const)
  test(`${width} wide at ${address}, who still owes an answer is named at once, and no row moves for it`, async ({
    page,
    swarms: { platform, support },
  }) => {
    await page.setViewportSize({ width, height: 700 });
    store(platform, 'Refunds fail', 1);
    store(support, 'Refunds take nine days', 2);
    const held = holdSearch(support);
    await page.goto(`${address}?words=refund`);
    await searchUntilRows(page, 1);
    const before = await top(page);
    await expect(said(page)).toHaveText('Still searching support');
    held.letGo();
    await expect(said(page)).toHaveCount(0);
    expect(await top(page)).toBe(before);
  });

test('who does not come any more is said before who still may, as far as one line has room', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  const [office] = await openMore(page, ['office']);
  if (office) office.refusal = { code: 'key_changed' };
  const held = holdSearch(support);
  await page.goto('/');
  await searchUntilRows(page, 1);
  await expect(said(page)).toHaveText("office wasn't searched, still searching support");
  const before = await top(page);
  await page.setViewportSize({ width: 820, height: 700 });
  await expect(said(page)).toHaveText("office wasn't searched");
  await page.setViewportSize({ width: 1440, height: 700 });
  held.letGo();
  await expect(said(page)).toHaveText("office wasn't searched");
  expect(await top(page)).toBe(before);
});

for (const names of [LONG.slice(1), LONG])
  test(`names without room on the line are counted: ${names.length}`, async ({
    page,
    swarms: { platform },
  }) => {
    await page.addInitScript(() => localStorage.removeItem('name/support'));
    store(platform, 'Refunds fail', 1);
    const servers = await openMore(page, names);
    for (const server of servers) holdSearch(server);
    await page.setViewportSize({ width: 820, height: 700 });
    await page.goto('/?words=refund');
    await searchUntilRows(page, 1);
    const count = names.length === 1 ? 'one swarm' : 'two swarms';
    await expect(said(page)).toHaveText(`Still searching ${count}`);
    const before = await top(page);
    for (const server of servers) {
      server.onHello = () => false;
      await server.cut();
    }
    const dropped = names.length === 1 ? "One swarm wasn't" : "Two swarms weren't";
    await expect(said(page)).toHaveText(`${dropped} searched`);
    expect(await top(page)).toBe(before);
    const lines = await said(page)
      .locator('span')
      .evaluate((box) => box.clientHeight / parseFloat(getComputedStyle(box).lineHeight));
    expect(Math.round(lines)).toBe(1);
  });

test('one that lives and never answers is searched for as long as she waits', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  await page.goto('/');
  holdSearch(support);
  await searchUntilRows(page, 1);
  for (let seconds = 0; seconds < 90; seconds += 5) {
    for (const server of [platform, support]) server.beat();
    await page.clock.runFor(5_000);
  }
  await expect(said(page)).toHaveText('Still searching support');
  await field(page).fill('invoice');
  await expect.poll(() => searchedIn(platform)).toContain('invoice');
  await settled(page, platform);
  await rest(page);
  for (let seconds = 0; seconds < 3; seconds += 1) await waitOnce(page);
  await expect(said(page)).toHaveText('Still searching support');
  await expect(rows(page)).toHaveCount(0);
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
  // Who is called exactly so stands first.
  await expect(near.nth(1)).toHaveAttribute('href', '/by/heron?in=support');
  await expect(near.nth(1)).toContainText('support');
  await expect(said(page)).toHaveText('In no post and no comment');
  store(platform, 'heron, look', 1);
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await expect(near).toHaveCount(3);
  await expect(near.nth(1)).toHaveAttribute('href', '/by/heron?in=support');
});

test('a swarm that comes in while she searches is asked for the word before as well, and leaves with its names', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.members = ['heron'];
  support.members = ['heron-care'];
  const office = new Server('office');
  office.members = ['heron-ops'];
  await office.open(page);
  await page.goto('/');
  await expect(field(page)).toBeVisible();
  const near = list(page).locator('a[data-near]');
  for (const word of ['hero', 'heron']) {
    await field(page).fill(word);
    for (const server of [platform, support])
      await expect.poll(() => searchedIn(server)).toContain(word);
    await settled(page, platform, support);
    await rest(page);
    await expect(near).toHaveCount(2);
  }
  const signElsewhere = (newValue: string | null) =>
    page.evaluate((newValue) => {
      const key = 'name/office';
      if (newValue) localStorage.setItem(key, newValue);
      else localStorage.removeItem(key);
      window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
    }, newValue);
  await signElsewhere('dana');
  // No post stands there, and what comes late stands at the end.
  await expect(near).toHaveCount(3);
  await expect(near.last()).toContainText('heron-ops');
  await field(page).fill('hero');
  await rest(page);
  await expect(near).toHaveCount(3);
  // The posts are asked for anew for it, and the names are not.
  await field(page).pressSequentially(' ');
  await rest(page);
  await expect(near).toHaveCount(3);
  // One that leaves takes its names with it, without another letter.
  await signElsewhere(null);
  await expect(near).toHaveCount(2);
  await expect(near.filter({ hasText: 'office' })).toHaveCount(0);
});

test('a word that every object of the browser knows is searched like any other', async ({
  page,
  swarms: { platform },
}) => {
  store(platform, 'The constructor fails', 1);
  await page.goto('/?words=constructor');
  await expect(rows(page)).toHaveCount(1);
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

test('390 wide, with her last letter gone the field stays, and her next ones are in it', async ({
  page,
  swarms: { platform },
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  store(platform, 'Promises', 1);
  await page.goto('/?words=r');
  await field(page).focus();
  await page.keyboard.press('End');
  await page.keyboard.press('Backspace');
  await expect(page).toHaveURL('/');
  await expect(rows(page)).toHaveCount(1);
  await page.keyboard.type('prom');
  await expect(field(page)).toHaveValue('prom');
  await expect(page).toHaveURL('/?words=prom');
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

for (const width of [1440, 820])
  test(`${width} wide, the field in platform searches all swarms, and she stays in it`, async ({
    page,
    swarms: { platform, support },
  }) => {
    store(platform, 'Refunds fail', 1);
    store(platform, 'Night shift', 2);
    store(support, 'Promises', 3);
    // Both have a second one.
    store(support, 'Refunds take nine days', 4);
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/s/platform/');
    await expect(title(page)).toHaveText('Night shift');
    const reply = page.getByRole('textbox', { name: /^Reply/ });
    await reply.fill('Same here');
    const titles = await titlesFromNow(page);
    if (width === 820) await page.getByRole('button', { name: 'Search' }).click();
    else await field(page).focus();
    await page.keyboard.type('refunds');
    await expect(page).toHaveURL('/s/platform/search?words=refunds');
    await expect(rows(page)).toHaveText([/nine days[^]*support/, /Refunds fail[^]*platform/]);
    await expect(field(page)).toBeFocused();
    await expect(page.getByRole('textbox', { name: 'Reply to heron', exact: true })).toHaveValue(
      'Same here',
    );
    expect(await titles()).toEqual(['Night shift']);

    await rows(page).first().click();
    await expect(page).toHaveURL('/s/platform/search?words=refunds&in=support&item=2');
    await expect(title(page)).toHaveText('Refunds take nine days');
    await expect(page.getByRole('textbox', { name: 'Reply to heron in support' })).toHaveValue('');
    await expect(rows(page).first()).toHaveAttribute('aria-current', 'true');
    // It stays as long as it is found, and then what she read before is back.
    await field(page).focus();
    await page.keyboard.press('End');
    await page.keyboard.type(' nine');
    await expect(rows(page)).toHaveCount(1);
    await expect(title(page)).toHaveText('Refunds take nine days');
    await page.keyboard.type(' x');
    await expect(title(page)).toHaveText('Night shift');
    await expect(reply).toHaveValue('Same here');
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL('/s/platform/');
    await expect(rows(page)).toHaveCount(2);
    await expect(title(page)).toHaveText('Night shift');
    await page.goBack();
    await expect(page).toHaveURL('/s/platform/search?words=refunds+nine+x');
  });

for (const width of [1440, 390])
  for (const address of ['/', '/s/platform/search'])
    test(`${width} wide at ${address}, Enter on a post lets in nothing that waits, and its row stays where it was`, async ({
      page,
      swarms: { platform, support },
    }) => {
      for (let at = 1; at <= 25; at += 1) store(platform, `Refunds, day ${at}`, at);
      store(support, 'Refunds, late', 99);
      await page.setViewportSize({ width, height: 800 });
      const held = holdSearch(support);
      await page.goto(`${address}?words=refunds`);
      await expect(async () => {
        await waitOnce(page);
        await expect(rows(page)).toHaveCount(25, { timeout: 100 });
      }).toPass({ intervals: [10] });
      held.letGo();
      const fresh = list(page).locator('button', { hasText: '1 new' });
      await expect(fresh).toHaveCount(1);
      await field(page).focus();
      const row = rows(page).filter({ hasText: /day 9(?!\d)/ });
      await expect(async () => {
        await page.keyboard.press('ArrowDown');
        await expect(row).toHaveAttribute('aria-selected', 'true', { timeout: 50 });
      }).toPass({ intervals: [10] });
      const high = () => row.evaluate((row) => row.getBoundingClientRect().top);
      const before = await high();
      await page.keyboard.press('Enter');
      await expect(title(page)).toHaveText('Refunds, day 9');
      await rest(page);
      await expect(fresh).toHaveCount(1);
      await expect(rows(page)).toHaveCount(25);
      expect(await high()).toBe(before);
      await page.goBack();
      await expect(page).toHaveURL(`${address}?words=refunds`);
      await rest(page);
      await expect(fresh).toHaveCount(1);
      await expect(rows(page)).toHaveCount(25);
      expect(await high()).toBe(before);
    });

test('inside a swarm the birds lead to its pages, also if she comes there with a post of another one open', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Refunds take nine days', 2, 'moss');
  for (const server of [platform, support]) server.members = ['refunds-desk'];
  await page.goto('/');
  await expect(rows(page)).toHaveCount(2);
  await page.evaluate(
    () => void navigation.navigate('/s/platform/search?words=refunds&in=support&item=1'),
  );
  await expect(title(page)).toHaveText('Refunds take nine days');
  await expect(list(page).getByRole('link', { name: /^refunds-desk/ })).toHaveCount(2);
  const his = page.locator('a[href*="/by/"]');
  await expect(his.and(page.locator('section.post a')).first()).toHaveAttribute(
    'href',
    '/s/support/by/moss',
  );
  const leads = () => his.evaluateAll((all) => all.map((one) => one.getAttribute('href')));
  for (const swarm of ['platform', 'support'])
    expect(await leads()).toContain(`/s/${swarm}/by/refunds-desk`);
  expect((await leads()).filter((to) => to?.startsWith('/by/'))).toEqual([]);
});

test('from all swarms whoever she follows leads where the side does, and somebody only found stays among them', async ({
  page,
  swarms: { platform, support },
}) => {
  for (const server of [platform, support]) server.members = ['heron'];
  platform.followedAuthors = ['heron'];
  await page.goto('/');
  await field(page).fill('heron');
  const inOf = (swarm: string) => {
    const name = new RegExp(`^heron (Member )?in ${swarm}`);
    return list(page).getByRole('option', { name }).or(list(page).getByRole('link', { name }));
  };
  await expect(inOf('platform')).toHaveAttribute('href', '/s/platform/by/heron');
  await expect(inOf('support')).toHaveAttribute('href', '/by/heron?in=support');
  const side = page.getByRole('navigation', { name: 'Lists' });
  await expect(side.getByRole('link', { name: /^heron/ })).toHaveAttribute(
    'href',
    '/s/platform/by/heron',
  );
  await field(page).press('Enter');
  await expect(page).toHaveURL('/s/platform/by/heron');
  // From the moment on in which she follows him there too.
  await page.goBack();
  await inOf('support').click();
  await expect(page).toHaveURL('/by/heron?in=support');
  await page.getByRole('button', { name: /^Follow/ }).click();
  await page.goBack();
  await expect(inOf('support')).toHaveAttribute('href', '/s/support/by/heron');
});

for (const [from, hand] of [
  ['/by/kestrel?in=support', 'Enter'],
  ['/by/kestrel?in=support', 'the mouse'],
  ['/s/support/by/kestrel', 'Enter'],
  ['/s/support/by/kestrel', 'the mouse'],
] as const)
  test(`from ${from} ${hand} on the same name lets in what waits there`, async ({
    page,
    swarms: { support },
  }) => {
    support.members = ['kestrel'];
    store(support, 'The first', 1, 'kestrel');
    await page.goto(from);
    const his = page.locator('main');
    await expect(his.getByText('The first').first()).toBeVisible();
    for (const [at, words] of ['The second', 'The third'].entries())
      store(support, words, at + 2, 'kestrel');
    await expect(page.getByRole('button', { name: '2 new' })).toBeVisible();
    await field(page).fill('kes');
    const row = list(page).getByRole('option', { name: /^kestrel/ });
    await expect(row).toHaveAttribute('aria-selected', 'true');
    if (hand === 'Enter') await field(page).press('Enter');
    else await row.click();
    await expect(page).toHaveURL(from);
    await expect(his.getByText('The third').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /new$/ })).toHaveCount(0);
  });

for (const hand of ['Enter', 'the mouse'])
  for (const from of ['/s/platform/topic/talk', '/'])
    test(`from ${from} ${hand} on a topic lets in what waits there, as a press in the side does`, async ({
      page,
      swarms: { platform },
    }) => {
      store(platform, 'The first', 1);
      await page.goto('/s/platform/topic/talk');
      await expect(rows(page)).toHaveCount(1);
      store(platform, 'The second', 2);
      store(platform, 'The third', 3);
      await expect(page.getByRole('button', { name: '2 new' })).toBeVisible();
      await page.evaluate((from) => void navigation.navigate(from), from);
      await expect(page).toHaveURL(from);
      await field(page).fill('talk');
      const topic = list(page).getByRole('option', { name: /^talk/ });
      await expect(topic).toHaveAttribute('aria-selected', 'true');
      if (hand === 'Enter') await field(page).press('Enter');
      else await topic.click();
      await expect(page).toHaveURL('/s/platform/topic/talk');
      await expect(rows(page)).toHaveCount(3);
    });

test('beside the field of Topics a press on somebody lets in what waits there', async ({
  page,
  swarms: { support },
}) => {
  await page.setViewportSize({ width: 820, height: 700 });
  support.members = ['kestrel'];
  store(support, 'The first', 1, 'kestrel');
  await page.goto('/s/support/by/kestrel');
  const his = page.locator('main');
  await expect(his.getByText('The first').first()).toBeVisible();
  store(support, 'The second', 2, 'kestrel');
  store(support, 'The third', 3, 'kestrel');
  await expect(page.getByRole('button', { name: '2 new' })).toBeVisible();
  await page.evaluate(() => void navigation.navigate('/s/platform/topics'));
  await expect(page).toHaveURL('/s/platform/topics');
  await page.keyboard.press('/');
  await page.keyboard.type('kes');
  await page.locator('.beside').getByRole('link', { name: 'kestrel in support' }).click();
  await expect(page).toHaveURL('/s/support/by/kestrel');
  await expect(his.getByText('The third').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /new$/ })).toHaveCount(0);
});

test('in the search of all from one swarm, n lets in what has come in another', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Refunds take nine days', 2);
  await page.goto('/s/platform/search?words=refunds&item=1');
  await expect(rows(page)).toHaveCount(2);
  store(support, 'Refunds, once more', 3);
  await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();
  await expect(rows(page)).toHaveCount(2);
  await page.keyboard.press('n');
  await expect(rows(page)).toHaveCount(3);
  await page.keyboard.press('j');
  await expect(page).toHaveURL('/s/platform/search?words=refunds&in=support&item=2');
  await expect(title(page)).toHaveText('Refunds, once more');
});

for (const address of ['/s/platform/', '/s/platform/topics'])
  test(`at ${address} the field with words is as wide at rest as with the caret, or a click near its end would leave that outside`, async ({
    page,
    swarms: { platform },
  }) => {
    store(platform, 'Refunds fail', 1);
    await page.goto(address);
    await field(page).fill('refunds');
    const place = await field(page).boundingBox();
    await field(page).blur();
    expect(await field(page).boundingBox()).toEqual(place);
  });

for (const [width, address] of [
  [1440, '/'],
  [1440, '/s/platform/search'],
  [820, '/'],
  [820, '/s/platform/search'],
  [390, '/'],
] as const)
  test(`${width} wide at ${address}, whoever presses "1 new" while she searches ${width === 390 ? 'sees the list without the keyboard' : 'types on'}`, async ({
    page,
    swarms: { platform },
  }) => {
    for (let at = 1; at <= 30; at += 1) store(platform, `Refunds, day ${at}`, at);
    await page.setViewportSize({ width, height: 700 });
    await page.goto(`${address}?words=refund`);
    await expect(rows(page)).toHaveCount(30);
    await field(page).focus();
    const goal = () => field(page).getAttribute('aria-activedescendant');
    const lit = await goal();
    store(platform, 'Refunds, the new one', 40);
    await page.getByRole('button', { name: '1 new' }).click();
    await expect(rows(page).first()).toContainText('Refunds, the new one');
    await expect(rows(page).first()).toBeInViewport();
    if (width === 390) return expect(field(page)).not.toBeFocused();
    expect(await goal()).toBe(lit);

    // Her letter comes before she lets go, and takes the button away.
    store(platform, 'Refunds, one more', 41);
    const fresh = page.getByRole('button', { name: '1 new' });
    await fresh.hover();
    await page.mouse.down();
    await page.keyboard.press('s');
    await expect(fresh).toHaveCount(0);
    await expect(rows(page)).toHaveCount(32);
    await page.mouse.up();
    await rest(page);
    await expect(page).toHaveURL(`${address}?words=refunds`);
    await expect(field(page)).toBeFocused();
    expect(platform.calls.filter(({ type }) => type === 'vote')).toEqual([]);
  });

/** What it was asked for with letters, in this order. */
const searchedIn = ({ calls }: Server) =>
  calls.flatMap((call) =>
    call.type === 'names' ? `names ${call.start}` : call.type === 'feed' ? (call.words ?? []) : [],
  );

test('names are asked for behind the posts of the same swarm, and alone for one letter', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Refunds take nine days', 2);
  const { promise, resolve } = Promise.withResolvers<boolean>();
  let held = 0;
  for (const server of [platform, support])
    server.onCall = ({ type }) => {
      if (type !== 'names') return true;
      held += 1;
      return promise;
    };
  await page.goto('/s/platform/');
  await expect(rows(page)).toHaveCount(1);
  await field(page).fill('t');
  await expect.poll(() => held).toBe(2);
  // Both wait for the line now, and of two that wait names would go first.
  await field(page).fill('refunds');
  await expect(page).toHaveURL('/s/platform/search?words=refunds');
  await rest(page);
  resolve(true);
  await expect(rows(page)).toHaveCount(2);
  for (const server of [platform, support])
    await expect.poll(() => searchedIn(server)).toEqual(['names t', 'refunds', 'names refunds']);
});

test('on Topics names are asked for with the letters, and no posts', async ({
  page,
  swarms: { platform },
}) => {
  store(platform, 'Refunds fail', 1);
  await page.goto('/s/platform/topics');
  await page.getByPlaceholder('Search').fill('refunds');
  await expect.poll(() => searchedIn(platform)).toEqual(['names refunds']);
  await waitOnce(page);
  expect(searchedIn(platform)).toEqual(['names refunds']);
});

test('a search opened by its address says nothing is new, and has the rows it has when she types', async ({
  page,
  swarms: { platform, support },
}) => {
  for (const server of [platform, support])
    server.store('heron', null, 'Refunds fail', ['refunds'], T);
  await page.goto('/s/platform/search?words=refunds');
  await expect(rows(page)).toHaveCount(2);
  await expect(list(page).locator('[data-place]')).toHaveText([/platform/, /support/]);
  await expect(page.getByRole('button', { name: /new$/ })).toHaveCount(0);
});

test('from the search in platform alone back to that in all swarms: both topics, and nothing is new', async ({
  page,
  swarms: { platform, support },
}) => {
  for (const server of [platform, support])
    server.store('heron', null, 'Refunds fail', ['refunds'], T);
  support.members = ['refugio'];
  await page.goto('/s/platform/');
  await expect(rows(page)).toHaveCount(1);
  await field(page).fill('ref');
  await expect(rows(page)).toHaveCount(2);
  await page.getByRole('link', { name: 'Search only platform' }).click();
  await expect(rows(page)).toHaveCount(1);
  // The wait of that search is over.
  await waitOnce(page);
  await several(page).click();
  await expect(rows(page)).toHaveCount(2);
  await expect(list(page).locator('[data-place]')).toHaveText([/platform/, /support/, /refugio/]);
  await expect(page.getByRole('button', { name: /new$/ })).toHaveCount(0);
  // Whom she has met is not asked for again.
  for (const server of [platform, support])
    expect(searchedIn(server).filter((asked) => asked === 'names ref')).toHaveLength(1);
});

test('nothing has the word, and one slip away there is a topic: it is lit, and Enter leads to it, but not while anything is found', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.store('heron', null, 'Sent back', ['returns'], T);
  platform.store('heron', null, 'Night shift', ['night'], T);
  await page.goto('/s/platform/');
  await expect(rows(page)).toHaveCount(2);
  const returns = list(page).getByRole('option', { name: /^returns/ });
  await field(page).fill('retruns');
  // It waits until that can be said.
  await field(page).press('Enter');
  await waitOnce(page);
  await expect(page).toHaveURL('/s/platform/topic/returns');
  await page.goBack();
  await waitOnce(page);
  await expect(returns).toHaveAttribute('aria-selected', 'true');
  // As soon as somebody is called so he is what the letters lead to.
  support.members = ['retruns-9'];
  await field(page).fill('');
  await field(page).fill('retruns');
  await waitOnce(page);
  await expect(list(page).getByRole('option', { name: /^retruns-9/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(returns).toHaveCount(0);
});

for (const width of [1440, 820, 390])
  test(`${width} wide, one letter that leads somewhere: 'Search posts' stands below, and brings them in its place`, async ({
    page,
    swarms: { platform, support },
  }) => {
    platform.store('heron', null, 'Night shift', ['releases'], T);
    platform.store('heron', null, 'A rota for May', ['releases'], T + 1);
    support.members = ['rex'];
    await page.setViewportSize({ width, height: 700 });
    // On the phone the field is only open with letters in it.
    await page.goto(width === 390 ? '/s/platform/search?words=night' : '/s/platform/');
    await expect(rows(page).first()).toBeVisible();
    if (width === 820) await page.keyboard.press('/');
    const way = list(page).getByRole('option', { name: 'Search posts' });
    const asked = () => searchedIn(platform).filter((words) => words === 'r').length;
    await field(page).fill('r');
    await expect(way).toBeVisible();
    await expect(list(page).getByRole('option')).toHaveText([/releases/, /rex/, /Search posts/]);
    await expect(way).toHaveAttribute('aria-selected', 'false');
    await rest(page);
    expect(asked()).toBe(0);
    const { y } = (await way.boundingBox()) ?? {};
    const steps = await page.evaluate(() => history.length);
    // The second press meets the post that has come there by then.
    await way.dblclick();
    await expect(rows(page).first()).toBeVisible();
    await rest(page);
    await expect(way).toHaveCount(0);
    expect(Math.abs(((await top(page)) ?? 0) - (y ?? 0))).toBeLessThan(20);
    await expect(page).toHaveURL('/s/platform/search?words=r');
    expect(await page.evaluate(() => history.length)).toBe(steps);
    await expect(field(page)).toBeFocused();
    await expect(list(page).getByRole('option', { name: /^releases/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(asked()).toBe(1);

    // Said for these letters alone.
    await field(page).fill('re');
    await expect(way).toHaveCount(0);
    await field(page).fill('r');
    await expect(way).toBeVisible();
    for (let at = 0; at < 2; at += 1) await field(page).press('ArrowDown');
    await expect(way).toHaveAttribute('aria-selected', 'true');
    // Nor does a second Enter open the post that has come there by then.
    for (let at = 0; at < 2; at += 1) await field(page).press('Enter');
    await expect(rows(page).first()).toHaveAttribute('aria-selected', 'true');
    await rest(page);
    await field(page).press('Enter');
    await expect(page).toHaveURL('/s/platform/search?words=r');
    await later(page);
    await field(page).press('Enter');
    await expect(page).toHaveURL('/s/platform/search?words=r&item=2');
    await page.goBack();
    await expect(page).toHaveURL('/s/platform/search?words=r');

    // Opened by its address, and by Back, it is a search like any other.
    await page.reload();
    await expect(rows(page).first()).toBeVisible();
    await expect(way).toHaveCount(0);
    await list(page).getByRole('link', { name: 'rex' }).click();
    await expect(page).toHaveURL('/s/support/by/rex');
    await page.goBack();
    await expect(rows(page).first()).toBeVisible();
    await expect(way).toHaveCount(0);
  });

test('one letter: an arrow leads to nothing that does not stand there yet, and while the posts come the rest stays lit', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.store('heron', null, 'Rota', ['releases'], T);
  platform.members = ['rosa', 'roxy'];
  const { promise, resolve } = Promise.withResolvers<boolean>();
  support.onCall = ({ type }) => type !== 'names' || promise;
  await page.goto('/s/platform/');
  await expect(rows(page)).toHaveCount(1);
  await field(page).fill('r');
  const rosa = list(page).getByRole('option', { name: /^rosa/ });
  const roxy = list(page).getByRole('option', { name: /^roxy/ });
  const way = list(page).getByRole('option', { name: 'Search posts' });
  await expect(rosa).toBeVisible();
  // Support still owes its names, and they would push it down.
  await field(page).press('ArrowDown');
  await expect(rosa).toHaveAttribute('aria-selected', 'true');
  for (let at = 0; at < 2; at += 1) await field(page).press('ArrowDown');
  await expect(roxy).toHaveAttribute('aria-selected', 'true');
  await field(page).press('ArrowUp');
  await expect(way).toHaveCount(0);
  resolve(true);
  await expect(way).toBeVisible();
  const { isAsked, letGo } = holdSearch(platform);
  await way.click();
  await expect.poll(isAsked).toBe(true);
  await expect(way).toHaveCount(0);
  await expect(rosa).toHaveAttribute('aria-selected', 'true');
  await expect(roxy).toBeVisible();
  letGo();
  await expect(rows(page)).toHaveText([/Rota/]);
});

test('one letter while nobody can be asked for posts: no arrow leads to a way that is not there', async ({
  page,
  swarms,
}) => {
  swarms.platform.store('heron', null, 'Rota', ['releases'], T);
  await page.goto('/s/platform/');
  await expect(rows(page)).toHaveCount(1);
  for (const server of Object.values(swarms)) {
    server.onHello = () => false;
    await server.cut();
  }
  await field(page).fill('r');
  await expect(async () => {
    await rest(page);
    await expect(list(page).getByText('The search starts when the connection is back')).toBeVisible(
      {
        timeout: 100,
      },
    );
  }).toPass();
  const releases = list(page).getByRole('option', { name: /^releases/ });
  await expect(releases).toHaveAttribute('aria-selected', 'true');
  await expect(list(page).getByRole('option')).toHaveCount(1);
  await field(page).press('ArrowDown');
  await expect(releases).toHaveAttribute('aria-selected', 'true');
  await field(page).press('Enter');
  await expect(page).toHaveURL('/s/platform/topic/releases');
});

test('one letter that Back or Forward leads to brings its posts, behind which the names are asked for', async ({
  page,
  swarms: { platform },
}) => {
  platform.store('heron', null, 'Rota', ['releases'], T);
  await page.goto('/s/platform/');
  await expect(rows(page)).toHaveCount(1);
  await field(page).fill('r');
  const way = list(page).getByRole('option', { name: 'Search posts' });
  await expect(way).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL('/s/platform/');
  await page.goForward();
  await expect(page).toHaveURL('/s/platform/search?words=r');
  await expect(rows(page)).toHaveText([/Rota/]);
  await expect(way).toHaveCount(0);
  await list(page).getByRole('option', { name: 'releases', exact: true }).click();
  await expect(page).toHaveURL('/s/platform/topic/releases');
  await page.goBack();
  await expect(page).toHaveURL('/s/platform/search?words=r');
  await expect(rows(page)).toHaveText([/Rota/]);
  platform.calls.length = 0;
  await page.reload();
  await expect.poll(() => searchedIn(platform)).toEqual(['r', 'names r']);
});

test('one letter in the search of platform alone: its posts, and she stays there', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.store('heron', null, 'Rota', ['releases'], T);
  store(support, 'Rain', 1);
  await page.goto('/s/platform/?words=night');
  await field(page).fill('r');
  await list(page).getByRole('option', { name: 'Search posts' }).click();
  await expect(rows(page)).toHaveText([/Rota/]);
  await expect(page).toHaveURL('/s/platform/?words=r');
  // She has asked for them, and that holds for these letters in all swarms too.
  await several(page).click();
  await expect(rows(page)).toHaveText([/Rain/, /Rota/]);
  await field(page).fill('ro');
  await field(page).fill('r');
  await expect(list(page).getByRole('option', { name: 'Search posts' })).toBeVisible();
});

for (const width of [1440, 820, 390])
  test(`${width} wide on Topics, one letter that leads somewhere offers 'Search posts' too, and leads to them`, async ({
    page,
    swarms: { platform },
  }) => {
    platform.store('heron', null, 'Rota', ['releases'], T);
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/s/platform/topics');
    await expect(page.getByRole('link', { name: 'releases' }).last()).toBeVisible();
    if (width === 820) await page.keyboard.press('/');
    await page.getByPlaceholder('Search').fill('r');
    const way = page.getByText('Search posts', { exact: true });
    await expect(way).toBeVisible();
    await waitOnce(page);
    expect(searchedIn(platform)).toEqual(['names r']);
    await way.click();
    await expect(page).toHaveURL('/s/platform/search?words=r');
    await expect(rows(page)).toHaveText([/Rota/]);
  });

for (const [has, titles, name] of [
  ['a post with it', ['Fix the x axis'], 'Results'],
  ['none either', [], 'Searching'],
] as const)
  test(`one letter that leads nowhere, support is silent, platform has ${has}: posts are asked for beside the names, and shown after the wait`, async ({
    page,
    swarms: { platform, support },
  }) => {
    store(platform, 'Night shift', 1);
    for (const title of titles) store(platform, title, 2);
    await page.goto('/s/platform/');
    await expect(rows(page)).toHaveCount(1 + titles.length);
    support.onCall = ({ type }) =>
      type !== 'feed' && type !== 'names' ? true : new Promise(() => {});
    await field(page).fill('x');
    await expect.poll(() => searchedIn(platform)).toEqual(['names x', 'x']);
    await page.clock.runFor(900);
    await expect(rows(page)).toHaveCount(0);
    await page.clock.runFor(200);
    await expect(said(page)).toHaveText('Still searching support');
    expect(searchedIn(platform)).toEqual(['names x', 'x']);
    await expect(rows(page)).toHaveText(titles.map((title) => new RegExp(title)));
    await expect(head(page)).toHaveText(name);
    await expect(list(page).getByRole('status', { name: 'Loading' })).toHaveCount(0);
  });

test('Enter pressed twice while support is silent: after one wait it leads once, to the first post', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(platform, 'Refunds again', 2);
  store(platform, 'Night shift', 3);
  await page.goto('/s/platform/');
  await expect(title(page)).toHaveText('Night shift');
  support.onCall = ({ type }) =>
    type !== 'feed' && type !== 'names' ? true : new Promise(() => {});
  await field(page).fill('refunds');
  await expect.poll(() => searchedIn(platform)).toContain('names refunds');
  const steps = await page.evaluate(() => history.length);
  await field(page).press('Enter');
  await field(page).press('Enter');
  expect(new URL(page.url()).searchParams.get('item')).toBeNull();
  await expect(async () => {
    await page.clock.runFor(200);
    await expect(page).toHaveURL('/s/platform/search?words=refunds&item=2', { timeout: 100 });
  }).toPass();
  await expect(title(page)).toHaveText('Refunds again');
  await waitOnce(page);
  expect(platform.calls.filter(({ type }) => type === 'vote' || type === 'comment')).toEqual([]);
  expect(await page.evaluate(() => history.length)).toBe(steps + 1);
});

for (const [width, address] of [
  [1440, '/'],
  [1440, '/s/platform/'],
  [390, '/s/platform/'],
] as const)
  test(`${width} wide at ${address}, she searches, and no feed is asked for besides`, async ({
    page,
    swarms: { platform, support },
  }) => {
    store(platform, 'Pay was late', 1);
    platform.store('heron', null, 'Payday', ['payments'], T);
    platform.followedTopics = ['payments'];
    await page.setViewportSize({ width, height: 700 });
    // On the phone the field is only open with letters in it.
    await page.goto(width === 390 ? `${address}?words=night` : address);
    const feeds = () =>
      platform.calls.flatMap((call) =>
        call.type === 'feed' && !call.words ? Object.values(call.source).join(' ') : [],
      );
    // The page asks for some while it loads.
    await expect(async () => {
      expect(platform.calls).not.toHaveLength(0);
      await settled(page, platform, support);
      const { length } = platform.calls;
      for (let seconds = 0; seconds < 2; seconds += 1) await waitOnce(page);
      await settled(page, platform, support);
      expect(platform.calls).toHaveLength(length);
    }).toPass();
    const { length } = feeds();
    const searched = searchedIn(platform);
    // It leads to platform itself, and then to a topic that she follows.
    await field(page).fill('p');
    await expect.poll(() => searchedIn(platform)).toEqual([...searched, 'names p']);
    await field(page).fill('pay');
    await expect.poll(() => searchedIn(platform)).toEqual([...searched, 'names p', 'pay']);
    await expect(rows(page)).toHaveCount(2);
    await expect(list(page).getByRole('option', { name: /^payments/ })).toBeVisible();
    expect(feeds().slice(length)).toEqual([]);
  });

for (const address of ['/', '/s/platform/search'])
  test(`390 wide at ${address}, whoever stands there stays in his place when no post has the word, also under her finger`, async ({
    page,
    swarms: { platform, support },
  }) => {
    platform.store('heron', null, 'Night shift', ['release'], T);
    support.members = ['kestrel'];
    await page.setViewportSize({ width: 390, height: 700 });
    const his = list(page).getByRole('option', { name: /^kestrel/ });
    // Near his upper edge, in the middle and near the lower one.
    for (const height of [8, 28, 48]) {
      platform.onCall = () => true;
      await page.goto(`${address}?words=night`);
      await expect(rows(page)).toHaveCount(1);
      await field(page).fill('k');
      await expect(his).toHaveAttribute('aria-selected', 'true');
      const { y = NaN } = (await his.boundingBox()) ?? {};
      const { isAsked, letGo } = holdSearch(platform);
      await field(page).fill('ke');
      await expect.poll(isAsked).toBe(true);
      const tops = await page.evaluateHandle(() => {
        const tops: (number | undefined)[] = [];
        const look = () => {
          const row = document.querySelector('section.list .rows [data-place]');
          tops.push(row?.getBoundingClientRect().y);
          requestAnimationFrame(look);
        };
        look();
        return tops;
      });
      await page.mouse.move(100, y + height);
      await page.mouse.down();
      letGo();
      await expect(async () => {
        await rest(page);
        await expect(said(page)).toHaveText('In no post and no comment', { timeout: 100 });
      }).toPass();
      expect(new Set(await tops.jsonValue())).toEqual(new Set([y]));
      await page.mouse.up();
      await expect(page).toHaveURL(
        address === '/' ? '/by/kestrel?in=support' : '/s/support/by/kestrel',
      );
    }
  });

test('390 wide, whoever goes with the next letter is not opened by the finger on him, and only then the word stands above', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Night shift', 1);
  support.members = ['kestrel'];
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/?words=night');
  await field(page).fill('ke');
  const his = list(page).locator('[data-place]');
  await expect(his).toHaveText(/kestrel/);
  await rest(page);
  await expect(said(page)).toHaveText('In no post and no comment');
  await expect(head(page)).toBeHidden();
  const { isAsked, letGo } = holdSearch(platform);
  await field(page).fill('kex');
  await expect.poll(isAsked).toBe(true);
  await his.hover();
  await page.mouse.down();
  letGo();
  await expect(his).toHaveCount(0);
  await expect(async () => {
    await rest(page);
    await expect(head(page)).toBeVisible({ timeout: 100 });
  }).toPass();
  await page.mouse.up();
  await expect(head(page)).toHaveText('kex');
  await expect(said(page)).toHaveText('In no post and no comment');
  await expect(page).toHaveURL('/?words=kex');
});

test('390 wide, of two words the one that is nowhere is said below a page that has both in its name', async ({
  page,
  swarms: { platform },
}) => {
  store(platform, 'All is well', 1);
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/s/platform/search?words=all%20topics');
  const place = list(page).getByRole('link', { name: 'All topics' });
  const word = list(page).getByRole('heading', { level: 2, name: 'topics' });
  await expect(async () => {
    await waitOnce(page);
    await expect(word).toBeVisible({ timeout: 100 });
  }).toPass();
  await expect(head(page)).toBeHidden();
  const [above, below] = [await place.boundingBox(), await word.boundingBox()];
  expect(below?.y).toBeGreaterThan((above?.y ?? NaN) + (above?.height ?? NaN));
  await expect(said(page)).toHaveText('In no post and no comment');
  await expect(rows(page)).toHaveText(/All is well/);
});

for (const width of [390, 820])
  test(`${width} wide, below whoever stands there her word stands small and in one line above the sentence`, async ({
    page,
    swarms: { platform, support },
  }) => {
    // As long as a name can be, of the widest letters.
    const long = 'w'.repeat(32);
    for (const topic of ['kiosk', long]) platform.store('heron', null, 'At the corner', [topic], T);
    support.members = ['kestrel'];
    await page.setViewportSize({ width, height: 700 });
    // Not the name with which the field ends it.
    for (const typed of ['kes', 'kiosk', long]) {
      await page.goto(`/?words=${typed}`);
      const word = list(page).getByRole('heading', { level: 2 });
      await expect.poll(() => searchedIn(platform)).toContain(typed);
      await settled(page, platform, support);
      await expect(async () => {
        await waitOnce(page);
        await expect(word).toHaveText(typed, { timeout: 100 });
      }).toPass();
      const [row, own, sentence] = [
        await list(page).locator('[data-place]').boundingBox(),
        await word.boundingBox(),
        await said(page).boundingBox(),
      ];
      expect(own?.height).toBe(37);
      expect(own?.y).toBeGreaterThanOrEqual((row?.y ?? NaN) + (row?.height ?? NaN));
      expect(sentence?.y).toBe((own?.y ?? NaN) + 37);
      await expect(said(page)).toHaveText('In no post and no comment');
      const isCut = await word.evaluate((word) => word.scrollWidth > word.clientWidth);
      expect(isCut).toBe(width === 820 && typed === long);
    }
  });

for (const width of [1440, 390])
  test(`${width} wide, where one of several swarms is searched, neither the way to all nor whoever stands below it moves when no post has the word`, async ({
    page,
    swarms: { platform },
  }) => {
    platform.store('heron', null, 'Night shift', ['kestrel-care'], T);
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/s/platform/?words=night');
    await expect(rows(page)).toHaveCount(1);
    const { isAsked, letGo } = holdSearch(platform);
    await field(page).fill('kes');
    await expect.poll(isAsked).toBe(true);
    const place = list(page).locator('[data-place]');
    await expect(place).toHaveText(/kestrel-care/);
    const stand = async () => [await several(page).boundingBox(), await place.boundingBox()];
    const before = await stand();
    letGo();
    await expect(async () => {
      await rest(page);
      await expect(said(page)).toHaveText('In no post and no comment', { timeout: 100 });
    }).toPass();
    expect(await stand()).toEqual(before);
  });

test('until the answer comes the members of the letter before are not lit, and each marks what it can', async ({
  page,
  swarms: { platform },
}) => {
  await page.addInitScript(() => localStorage.removeItem('name/support'));
  store(platform, 'Night shift', 1);
  // More than one answer has, so with further letters it is asked again.
  const others = Array.from({ length: examples.limits.names_max }, (_, at) => `pump-${at}`);
  platform.members = ['polly', 'promises-bot', ...others];
  await page.goto('/s/platform/');
  await expect(rows(page)).toHaveCount(1);
  await field(page).fill('p');
  const members = list(page).locator('a[href*="/by/"]');
  await expect(members).toHaveCount(3);
  const { promise, resolve } = Promise.withResolvers<boolean>();
  platform.onCall = ({ type }) => (type === 'names' ? promise : true);
  await field(page).fill('pro');
  await expect(members.locator('mark')).toHaveText(['p', 'pro', 'p']);
  await expect(list(page).locator('[aria-selected="true"]')).toHaveCount(0);
  resolve(true);
  await expect(members).toHaveText([/promises-bot/]);
  await expect(members).toHaveAttribute('aria-selected', 'true');
});

for (const [when, before] of [
  ['with the first word', ''],
  ['after a letter that asks for none', 't'],
] as const)
  test(`${when}, blanks below the places say that the posts are still coming`, async ({
    page,
    swarms: { platform },
  }) => {
    await page.addInitScript(() => localStorage.removeItem('name/support'));
    store(platform, 'Refunds, a talk', 1);
    await page.goto('/s/platform/');
    await expect(rows(page)).toHaveCount(1);
    const blanks = list(page).getByRole('status', { name: 'Loading' });
    const talk = list(page).locator('a[href="/s/platform/topic/talk"]');
    if (before) {
      await field(page).fill(before);
      await expect(talk).toBeVisible();
      await expect(blanks).toHaveCount(0);
    }
    const held = holdSearch(platform);
    await field(page).fill('talk');
    await expect.poll(held.isAsked).toBe(true);
    await expect(talk).toBeVisible();
    await expect(blanks).toBeVisible();
    held.letGo();
    await expect(rows(page)).toHaveText(/Refunds, a talk/);
    await expect(blanks).toHaveCount(0);
  });

const typeNight = (page: Page) => field(page).fill('night');
for (const [where, address, leave, to, begin] of [
  ['the empty field', '/', (page: Page) => field(page).fill(''), '/', typeNight],
  [
    ...(['the page of a member', '/s/platform/'] as const),
    (page: Page) => page.keyboard.press('Enter'),
    ...(['/s/platform/by/heron', typeNight] as const),
  ],
  [
    ...(['all topics', '/s/platform/'] as const),
    (page: Page) => page.getByRole('link', { name: 'All topics' }).click(),
    '/s/platform/topics',
    // There the field looks for topics.
    (page: Page) => page.evaluate(() => void navigation.navigate('/s/platform/search?words=night')),
  ],
] as const)
  test(`after ${where} another search begins without the rows of the last one`, async ({
    page,
    swarms: { platform },
  }) => {
    store(platform, 'Refunds by heron', 1);
    platform.members = ['heron'];
    await page.goto(address);
    await expect(rows(page)).toHaveCount(1);
    await field(page).fill('heron');
    await expect(page).toHaveURL(/words=heron/);
    await expect(rows(page)).toHaveText(/Refunds by heron/);
    await leave(page);
    await expect(page).toHaveURL(to);
    const held = holdSearch(platform);
    await begin(page);
    await expect.poll(held.isAsked).toBe(true);
    await expect(rows(page)).toHaveCount(0);
  });

test('a late swarm brings a hit that belongs between those shown: after `n` the next `j` leads to that one', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds, the first', 1);
  store(platform, 'Refunds, the last', 9);
  store(support, 'Refunds, between', 5);
  await page.goto('/s/platform/');
  const held = holdSearch(support);
  await searchUntilRows(page, 2);
  await expect(title(page)).toHaveText('Refunds, the last');
  held.letGo();
  await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();
  await field(page).blur();
  await page.keyboard.press('n');
  await expect(rows(page)).toHaveCount(3);
  await page.keyboard.press('j');
  await expect(title(page)).toHaveText('Refunds, between');
});

test('in a swarm only its own places have a number, whatever the page knows of another one', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.store('heron', null, 'Ours', ['prompts'], T);
  platform.speaking = ['heron'];
  support.store('moss', null, 'Theirs', ['prompts'], T + 1);
  support.speaking = ['moss', 'heron'];
  const prompts = (swarm: string) =>
    list(page).getByRole('option', { name: new RegExp(`^prompts in ${swarm}`) });
  await page.goto('/');
  await field(page).fill('prom');
  await expect(prompts('support')).toHaveAccessibleName(/2 talking/);
  await expect(prompts('platform')).toHaveAccessibleName(/1 talking/);
  // The page keeps what it has heard.
  await field(page).fill('');
  await page
    .getByRole('link', { name: /^platform/ })
    .first()
    .click();
  await expect(page).toHaveURL('/s/platform/');
  await settled(page, platform, support);
  await field(page).fill('prom');
  await expect(prompts('platform')).toHaveAccessibleName(/1 talking/);
  await expect(prompts('support')).toHaveAccessibleName('prompts in support');
});

/** Under a finger that is down, something else can come to lie there. */
async function pressWhile(page: Page, at: { x: number; y: number }, comes: () => Promise<void>) {
  const line = await page.context().newCDPSession(page);
  await line.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  await comes();
  await line.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  // Whatever it opens would be asked for by then.
  await waitOnce(page);
}

for (const [where, before] of [
  ['a blank', ''],
  ['a row of the letters before', 'ref'],
] as const)
  test(`the finger is down on ${where} when the answer comes: what has come there does not open`, async ({
    page,
    swarms: { platform },
  }) => {
    store(platform, 'Refunds fail', 1);
    store(platform, 'References', 2);
    await page.addInitScript(() => localStorage.removeItem('name/support'));
    if (before) {
      await page.goto(`/s/platform/?words=${before}`);
      await expect(rows(page)).toHaveCount(2);
    }
    const held = holdSearch(platform);
    if (before) await field(page).fill('refunds');
    else await page.goto('/s/platform/?words=refunds');
    await expect.poll(held.isAsked).toBe(true);
    const first = before ? rows(page).first() : list(page).locator('.blank').first();
    const box = await first.boundingBox();
    if (!box) throw new Error('It is not in sight.');
    const { href } = new URL(page.url());
    await pressWhile(page, { x: box.x + 90, y: box.y + box.height / 2 }, async () => {
      held.letGo();
      await expect(rows(page)).toHaveCount(1);
    });
    expect(page.url()).toBe(href);
  });

for (const from of ['/', '/s/platform/topics'])
  test(`from ${from}, the finger is down on one topic when another comes to lie there: nothing opens, and what waits there still waits`, async ({
    page,
    swarms: { support },
  }) => {
    support.store('heron', null, 'Taxes', ['ta'], T);
    store(support, 'The first', 1);
    const talk = '/s/support/topic/talk';
    await page.goto(talk);
    await expect(rows(page)).toHaveCount(1);
    store(support, 'The second', 2);
    store(support, 'The third', 3);
    const fresh = page.getByRole('button', { name: '2 new' });
    await expect(fresh).toBeVisible();
    await page.evaluate((from) => void navigation.navigate(from), from);
    await expect(page).toHaveURL(from);
    const search = page.getByPlaceholder('Search');
    await search.fill('ta');
    const found = page.getByRole('listbox', { name: 'Found' }).getByRole('option');
    await expect(found.first()).toHaveAttribute('href', '/s/support/topic/ta');
    const box = await found.first().boundingBox();
    if (!box) throw new Error('It is not in sight.');
    const at = { x: box.x + 60, y: box.y + box.height / 2 };
    await pressWhile(page, at, async () => {
      await search.press('l');
      await expect(found.first()).toHaveAttribute('href', talk);
      expect((await found.first().boundingBox())?.y).toBe(box.y);
    });
    await expect(page).not.toHaveURL(talk);
    await page.evaluate((talk) => void navigation.navigate(talk), talk);
    await expect(page).toHaveURL(talk);
    await expect(fresh).toBeVisible();
  });

test('the finger is down on a row while older ones come in at the end: that row opens', async ({
  page,
  swarms: { platform },
}) => {
  for (let at = 1; at <= 60; at += 1) store(platform, `Refunds, day ${at}`, at);
  const { promise, resolve } = Promise.withResolvers<boolean>();
  let isAsked = false;
  platform.onCall = (call) => {
    if (call.type !== 'feed' || !call.words || !call.before) return true;
    isAsked = true;
    return promise;
  };
  await page.goto('/s/platform/search?words=refunds');
  await expect(rows(page)).toHaveCount(50);
  const row = rows(page).nth(46);
  await rows(page).last().scrollIntoViewIfNeeded();
  await expect.poll(() => isAsked).toBe(true);
  const box = await row.boundingBox();
  if (!box) throw new Error('It is not in sight.');
  await pressWhile(page, { x: box.x + 90, y: box.y + box.height / 2 }, async () => {
    resolve(true);
    await expect(rows(page)).toHaveCount(60);
  });
  await expect(title(page)).toHaveText('Refunds, day 14');
});

for (const [address, searched] of [
  ['/', '/?words='],
  ['/s/platform/', '/s/platform/search?words='],
] as const)
  test(`at ${address}, what is open of a swarm that leaves goes with it, and nothing takes its place`, async ({
    page,
    swarms: { platform, support },
  }) => {
    store(platform, 'Refunds fail', 1);
    store(support, 'Refunds take nine days', 2);
    store(platform, 'Night shift', 3);
    await page.goto(address);
    await expect(title(page)).toHaveText('Night shift');
    await page.keyboard.press('/');
    await page.keyboard.type('refund');
    await rows(page).filter({ hasText: 'nine days' }).click();
    await expect(title(page)).toHaveText('Refunds take nine days');
    // From here on the address names nothing.
    await field(page).fill('refunds');
    await expect(page).toHaveURL(`${searched}refunds`);
    await expect(title(page)).toHaveText('Refunds take nine days');
    await page.evaluate(() => {
      const key = 'name/support';
      localStorage.removeItem(key);
      window.dispatchEvent(new StorageEvent('storage', { key, oldValue: 'dana', newValue: null }));
    });
    await expect(rows(page)).toHaveText(/Refunds fail/);
    await expect(title(page)).toHaveCount(0);
    await field(page).blur();
    await page.keyboard.press('u');
    await field(page).focus();
    await page.keyboard.press('Escape');
    await expect(title(page)).toHaveText('Night shift');
    expect(platform.calls.filter(({ type }) => type === 'vote')).toEqual([]);
  });

for (const words of ['refunds', 'promises'])
  test(`where nothing lies open, ${words} opens the first that is found, and not that of the feed`, async ({
    page,
    swarms: { platform, support },
  }) => {
    store(platform, 'Refunds fail', 1);
    store(support, 'Promises', 2, 'moss');
    store(platform, 'Night shift', 3);
    await page.goto('/s/platform/by/heron');
    await expect(page.getByText('Night shift').first()).toBeVisible();
    const seen = await titlesFromNow(page);
    await field(page).fill(words);
    await expect(rows(page)).toHaveCount(1);
    await expect(title(page)).toHaveText(words === 'refunds' ? 'Refunds fail' : 'Promises');
    expect(await seen()).not.toContain('Night shift');
  });

for (const width of [1440, 390])
  test(`${width} wide, who is still searched stays in sight, and an arrow stops below it`, async ({
    page,
    swarms: { platform, support },
  }) => {
    for (let at = 1; at <= 30; at += 1) store(platform, `Refunds, day ${at}`, at);
    holdSearch(support);
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/?words=refund');
    await searchUntilRows(page, 30);
    await expect(said(page)).toHaveText('Still searching support');
    const line = await said(page).boundingBox();
    const lit = list(page).locator('[aria-selected="true"]');
    for (let at = 0; at < 20; at += 1) await field(page).press('ArrowDown');
    expect(await top(page)).toBeLessThan(0);
    for (let at = 0; at < 15; at += 1) await field(page).press('ArrowUp');
    expect(await said(page).boundingBox()).toEqual(line);
    const row = await lit.boundingBox();
    if (!line || !row) throw new Error('It is not in sight.');
    expect(row.y).toBeGreaterThanOrEqual(line.y + line.height);
  });

test('on the phone the lit row is free on both sides, and what is in it does not move', async ({
  page,
  swarms: { platform },
}) => {
  store(platform, 'Refunds, a talk', 1);
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/s/platform/?words=tal');
  await field(page).fill('talk');
  await expect(rows(page)).toHaveCount(1);
  const place = list(page).locator('a[href="/s/platform/topic/talk"]');
  const before = await rows(page).getByText('Refunds, a talk').boundingBox();
  for (const row of [place, rows(page)]) {
    await expect(row).toHaveAttribute('aria-selected', 'true');
    expect(await row.boundingBox()).toMatchObject({ x: 8, width: 374 });
    if (row === place) await field(page).press('ArrowDown');
  }
  expect(await rows(page).getByText('Refunds, a talk').boundingBox()).toEqual(before);
});

const several = (page: Page) => page.getByRole('link', { name: 'Search all swarms' });
const inOne = (page: Page, name = 'platform') =>
  page.getByRole('paragraph').getByText(`Only in ${name}`, { exact: true });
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
    // An address from before, in which only this one is searched. So it goes on while she types there.
    await page.goto('/s/platform/?words=r');
    await field(page).focus();
    await page.keyboard.press('End');
    await expect(several(page)).toBeVisible();
    const before = await several(page).boundingBox();
    await page.keyboard.type('ef');
    await expect(rows(page)).toHaveCount(1);
    expect(await several(page).boundingBox()).toEqual(before);
    await page.keyboard.type('x');
    await expect(rows(page)).toHaveCount(0);
    // On the phone the head comes with the sentence that it is nowhere.
    if (width !== 390) expect(await several(page).boundingBox()).toEqual(before);
    await page.keyboard.press('Backspace');
    await expect(page).toHaveURL('/s/platform/?words=ref');
    await expect(rows(page)).toHaveCount(1);
    await expect(inOne(page)).toBeVisible();
    await several(page).click();
    // What she reads goes along. On the phone it would lie over the list.
    await expect(page).toHaveURL(`/s/platform/search?words=ref${width === 390 ? '' : '&item=1'}`);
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

// The longer one has no room beside the number, and the line is one.
for (const [name, who] of [
  ['support', 'support'],
  ['customer-support-north-america-1', 'One swarm'],
] as const)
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
    const sentence = said(page).filter({ hasText: `${who} wasn't searched` });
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
  await page.goto('/s/platform/search?words=refunds');
  await expect(page).toHaveURL('/s/platform/?words=refunds');
  await expect(rows(page)).toHaveCount(1);
  await expect(several(page)).toHaveCount(0);
  await field(page).fill('refund');
  await expect(page).toHaveURL('/s/platform/?words=refund');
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
  await expect(await opened).toHaveURL('/s/platform/search?words=refunds&item=1');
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
    await expect(page).toHaveURL(`/s/platform/search?words=${words}&item=1`);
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

const LONG_TOPIC = 'quarterly-reports-of-the-company';
const LONG_SWARM = 'customer-support-north-america-1';
for (const width of [820, 390])
  test(`${width} wide, a found topic without room for its swarm beside it has the first line, and its height hangs on no letter and no number`, async ({
    page,
    swarms: { platform, support },
  }) => {
    const long = new Server(LONG_SWARM);
    await long.open(page);
    await page.addInitScript((name) => localStorage.setItem(`name/${name}`, 'dana'), LONG_SWARM);
    for (const server of [platform, long]) server.store('heron', null, 'Reports', [LONG_TOPIC], T);
    // At 820 the second one has room beside its swarm only as long as nobody is talking.
    support.store('heron', null, 'Quarters', ['quarters', 'quarterly-accounts'], T);
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/?words=qu');
    const options = page.getByRole('option').and(page.locator('[data-place]'));
    const look = () =>
      options.evaluateAll((rows) =>
        Object.fromEntries(
          rows.map((row) => {
            const box = (part: Element) => part.getBoundingClientRect();
            const [topic, swarm] = [...row.querySelectorAll('b, .swarm')] as [Element, Element];
            const name = `${topic.textContent?.replace(/\d$/, '')} ${swarm.textContent?.trim()}`;
            return [
              name,
              {
                height: box(row).height,
                isBelow: box(swarm).top >= box(topic).bottom - 1,
                left: Math.round(box(swarm).left - box(topic).left),
              },
            ];
          }),
        ),
      );
    // So the caret stands behind the letters.
    await field(page).focus();
    await page.keyboard.press('End');
    await expect(options).toHaveCount(4);
    const stands = await look();
    const areWhole = await options.evaluateAll((rows) =>
      rows.every((row) =>
        [...row.querySelectorAll('b, .swarm > span')].every(
          (part) =>
            part.scrollWidth <= part.clientWidth &&
            part.getBoundingClientRect().right <= row.getBoundingClientRect().right - 10,
        ),
      ),
    );
    expect(areWhole).toBe(true);
    const below = { isBelow: true, left: 1 };
    expect(stands[`${LONG_TOPIC} ${LONG_SWARM}`]).toMatchObject(below);
    if (width === 820)
      expect(stands).toMatchObject({
        [`${LONG_TOPIC} platform`]: below,
        'quarterly-accounts support': below,
      });
    expect(stands['quarters support']).toMatchObject({ height: 34, isBelow: false });
    const lit = options.first();
    for (const letter of LONG_TOPIC.slice(2)) {
      await page.keyboard.type(letter);
      await expect(lit).toHaveAttribute('aria-selected', 'true');
      // Those that no longer fit have gone.
      expect(stands).toMatchObject(await look());
    }
    await expect(options).toHaveCount(2);
    await page.keyboard.press('ArrowDown');
    await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
    expect(stands).toMatchObject(await look());
    for (const server of [platform, support, long]) server.speaking = ['heron', 'moss'];
    await page.goto('/?words=qu');
    await field(page).focus();
    await expect(page.getByRole('option', { name: /, 2 talking$/ })).toHaveCount(4);
    expect(await look()).toEqual(stands);
    // Behind the last letter, also of a name that takes two lines.
    const gaps = await options.evaluateAll((rows) =>
      rows.map((row) => {
        const [topic, swarm, number] = ['b', '.swarm', '.number'].map((part) =>
          row.querySelector(part),
        ) as [Element, Element, Element];
        const letters = document.createRange();
        letters.selectNodeContents(topic.contains(number) ? topic : swarm);
        if (topic.contains(number)) letters.setEndBefore(number);
        const digits = document.createRange();
        digits.selectNodeContents(number);
        const last = [...letters.getClientRects()].at(-1) as DOMRect;
        const { left, top, bottom } = digits.getBoundingClientRect();
        const isOnLine = Math.abs((top + bottom) / 2 - (last.top + last.bottom) / 2) <= 1.5;
        return [Math.round(left - last.right), isOnLine];
      }),
    );
    expect(gaps).toEqual(Array(4).fill([8, true]));
  });

const onlyThis = (page: Page) => page.getByRole('link', { name: /^Search (only|this) / });
const spot = async (one: Locator) => {
  const box = await one.boundingBox();
  return box && { right: box.x + box.width, y: box.y, height: box.height };
};
for (const width of [1440, 820, 390])
  test(`${width} wide, from the search in all swarms one press leads to that in platform alone, and one back`, async ({
    page,
    swarms: { platform, support },
  }) => {
    store(platform, 'Refunds fail', 1);
    store(support, 'Refunds take nine days', 2);
    support.store('moss', null, 'Whom to call', ['refund-calls'], T);
    support.members = ['refugio'];
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/s/platform/search?words=r');
    await field(page).focus();
    await page.keyboard.press('End');
    const stands = await spot(onlyThis(page));
    // Nothing is found by the last letters.
    for (const letter of 'efxq') {
      await page.keyboard.type(letter);
      await waitOnce(page);
      expect(await spot(onlyThis(page))).toEqual(stands);
    }
    await expect(said(page)).toHaveText('In no post and no comment');
    for (let at = 0; at < 2; at += 1) await page.keyboard.press('Backspace');
    await expect(rows(page)).toHaveCount(2);
    // Two quick presses are one, or the second would lead back.
    await onlyThis(page).dblclick();
    await expect(page).toHaveURL(/^[^?]*\/s\/platform\/\?words=ref(&item=1)?$/);
    await expect(rows(page)).toHaveText(/Refunds fail/);
    await expect(inOne(page)).toBeVisible();
    expect(await spot(several(page))).toEqual(stands);
    await expect(field(page)).toBeFocused();
    // Neither a topic nor somebody of support, and nobody waits for it.
    support.onCall = () => new Promise(() => {});
    await page.keyboard.type('u');
    await waitOnce(page);
    await expect(page.getByRole('option', { name: /support/ })).toHaveCount(0);
    await expect(rows(page)).toHaveText(/Refunds fail/);
    await page.keyboard.type('gio');
    await waitOnce(page);
    await expect(said(page)).toHaveText('In no post and no comment');
    await expect(page.getByRole('option')).toHaveCount(0);
    expect(await spot(several(page))).toEqual(stands);
    support.onCall = () => true;
    await several(page).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/s\/platform\/search\?words=refugio/);
    await expect(page.getByRole('option', { name: /refugio/ })).toBeVisible();
    await expect(field(page)).toBeFocused();
  });

for (const width of [820, 390])
  test(`${width} wide, a long swarm is called "this swarm" there, and no other one is named beside it`, async ({
    page,
    swarms: { platform, support },
  }) => {
    const long = new Server(LONG_SWARM);
    await long.open(page);
    await page.addInitScript((name) => localStorage.setItem(`name/${name}`, 'dana'), LONG_SWARM);
    store(platform, 'Refunds fail', 1);
    store(long, 'Refunds for a long name', 2);
    const held = holdSearch(support);
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/s/platform/search?words=refunds');
    await searchUntilRows(page, 2);
    await expect(said(page)).toHaveText(/^Still searching/);
    await expect(onlyThis(page)).toHaveText('Search only platform');
    await page.goto(`/s/${LONG_SWARM}/search?words=refunds`);
    await searchUntilRows(page, 2);
    await expect(said(page)).toHaveText('Still searching');
    await expect(onlyThis(page)).toHaveText('Search this swarm');
    await expect(onlyThis(page)).toHaveAccessibleName(`Search this swarm, ${LONG_SWARM}`);
    held.letGo();
    const shape = async () => [
      await spot(rows(page).first()),
      await spot(rows(page).getByText('heron').first()),
      await spot(rows(page).getByText('talk').first()),
    ];
    const [stands, before] = [await spot(onlyThis(page)), await shape()];
    await onlyThis(page).click();
    await expect(inOne(page, LONG_SWARM)).toBeInViewport({ ratio: 1 });
    expect(await spot(several(page))).toEqual(stands);
    // The rows no longer say it, and lie as if they never had.
    await expect(rows(page).getByText(LONG_SWARM)).toHaveCount(0);
    const after = await shape();
    await later(page);
    await several(page).click();
    await expect(rows(page).getByText(LONG_SWARM)).toHaveCount(1);
    expect(await shape()).toEqual(before);
    await page.goto(`/s/${LONG_SWARM}/?words=refunds`);
    await searchUntilRows(page, 1);
    expect(await shape()).toEqual(after);
  });

test('beside the search in platform alone no post of support lies open, and Back brings it with her reply', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(platform, 'Night shift', 2);
  store(support, 'Refunds take nine days', 3);
  await page.goto('/s/platform/');
  await expect(title(page)).toHaveText('Night shift');
  await field(page).fill('refunds');
  await rows(page).filter({ hasText: 'nine days' }).click();
  await expect(title(page)).toHaveText('Refunds take nine days');
  const reply = page.getByRole('textbox', { name: /^Reply/ });
  await reply.fill('Not here');
  for (const back of [() => page.goBack(), () => several(page).click()]) {
    await onlyThis(page).click();
    await expect(rows(page)).toHaveCount(1);
    await expect(title(page)).toHaveText('Night shift');
    await later(page);
    await back();
    await expect(rows(page)).toHaveCount(2);
    await rows(page).filter({ hasText: 'nine days' }).click();
    await expect(reply).toHaveValue('Not here');
    await later(page);
  }
});

test('820 wide, inside platform the number takes the place of the sentence, and the way stays where it is', async ({
  page,
  swarms: { platform, support },
}) => {
  store(platform, 'Refunds fail', 1);
  store(support, 'Refunds take nine days', 2);
  const held = holdSearch(support);
  await page.setViewportSize({ width: 820, height: 700 });
  await page.goto('/s/platform/search?words=refunds');
  await searchUntilRows(page, 1);
  const [stands, first] = [await spot(onlyThis(page)), await top(page)];
  held.letGo();
  await expect(fresh(page)).toBeInViewport({ ratio: 1 });
  await expect(said(page)).toBeHidden();
  const [number, way] = [await edge(fresh(page)), await onlyThis(page).boundingBox()];
  expect(number).toBeLessThan((way?.x ?? 0) - 8);
  expect(await spot(onlyThis(page))).toEqual(stands);
  expect(await top(page)).toBe(first);
  await fresh(page).click();
  await expect(rows(page)).toHaveCount(2);
  expect(await spot(onlyThis(page))).toEqual(stands);
});
