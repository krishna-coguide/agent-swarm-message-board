// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test as base } from '@playwright/test';
import { changePassword, NOW, Server } from '../board/server';
import { waitOnce } from '../board/swarms';

type Swarms = { platform: Server; support: Server };

/** She is signed in to both, and platform was open last. */
const test = base.extend<{ swarms: Swarms }>({
  swarms: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      const swarms = { platform: new Server('platform'), support: new Server('support') };
      for (const [name, server] of Object.entries(swarms)) {
        for (const title of ['One', 'Two']) server.store('heron', null, `${title} in ${name}`);
        await server.open(page);
      }
      await page.addInitScript(() => {
        if (localStorage.getItem('name/platform')) return;
        localStorage.setItem('last', 'platform');
        localStorage.setItem('name/platform', 'dana');
        localStorage.setItem('name/support', 'dana');
      });
      await use(swarms);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

const title = (page: Page) =>
  page.getByRole('region', { name: 'Open post' }).getByRole('heading', { level: 1 });
const lists = (page: Page) => page.getByRole('navigation', { name: 'Lists' });
/** Without loading the page anew. */
const goTo = (page: Page, address: string) =>
  page.evaluate(async (address) => void (await navigation.navigate(address).finished), address);
/** No name is remembered, and no word is kept. */
const keepNothing = (page: Page) =>
  page.addInitScript(() => {
    localStorage.clear();
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
const reply = (page: Page) => page.getByRole('textbox', { name: /^Reply/ });
const comments = ({ calls }: Server) => calls.filter(({ type }) => type === 'comment').length;

/** Sent before the page was closed, and no answer came. */
const leaveLetter = (page: Page, minutes: number) =>
  page.addInitScript(
    (at) => {
      if (localStorage.getItem('left')) return;
      localStorage.setItem('left', 'yes');
      const call = { type: 'comment', to: 1, body: 'I can call them', files: [] };
      const letter = { id: 'one', call, on: { item: 1, posted_at: 1 }, by: 'dana', at, after: 1 };
      localStorage.setItem('of/support/dana/sent/one', JSON.stringify(letter));
    },
    NOW - minutes * 60_000,
  );
const isLeft = (page: Page) =>
  page.evaluate(() => localStorage.getItem('of/support/dana/sent/one') !== null);

test('an answer without a yes goes out again in the swarm that is not open, once', async ({
  page,
  swarms: { support },
}) => {
  await leaveLetter(page, 1);
  await page.goto('/s/platform/');
  await expect(title(page)).toHaveText('Two in platform');
  await expect.poll(() => isLeft(page)).toBe(false);
  await lists(page).getByRole('link', { name: 'support' }).click();
  await expect(title(page)).toHaveText('Two in support');
  expect(comments(support)).toBe(1);
  expect(support.items.map(({ body }) => body)).toContain('I can call them');
});

test('after five minutes it waits for her, also in the swarm that is not open', async ({
  page,
  swarms: { support },
}) => {
  await leaveLetter(page, 6);
  await page.goto('/s/platform/');
  await expect(title(page)).toHaveText('Two in platform');
  await expect.poll(() => support.calls.some(({ type }) => type === 'subscriptions')).toBe(true);
  await lists(page).getByRole('link', { name: 'support' }).click();
  await expect(title(page)).toHaveText('Two in support');
  expect(comments(support)).toBe(0);
  expect(await isLeft(page)).toBe(true);
});

test('its swarm is closed when the page opens, and soon open again: an answer without a yes waits for her', async ({
  page,
  swarms: { support },
}) => {
  await leaveLetter(page, 1);
  support.refusal = { code: 'swarm_closed' };
  await page.goto('/');
  await expect(lists(page).getByText('closed')).toBeVisible();
  support.refusal = null;
  await page.goto('/s/support/?item=1');
  await expect(page.getByText('Not confirmed. Retrying is safe.')).toBeVisible();
  expect(comments(support)).toBe(0);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect.poll(() => isLeft(page)).toBe(false);
  expect(comments(support)).toBe(1);
});

test('something is on its way in another swarm: closing the page asks', async ({
  page,
  swarms: { support },
}) => {
  await leaveLetter(page, 1);
  support.onCall = ({ type }) => type !== 'comment' || new Promise(() => {});
  await page.goto('/s/platform/');
  await expect(title(page)).toHaveText('Two in platform');
  // Or the browser asks nobody.
  await title(page).click();
  const asked = page.waitForEvent('dialog');
  void page.close({ runBeforeUnload: true });
  const dialog = await asked;
  expect(dialog.type()).toBe('beforeunload');
  await dialog.accept();
});

test('somebody else comes in where a line was open under her name: from then on it is his', async ({
  page,
  swarms: { support },
}) => {
  await page.goto('/s/platform/');
  await expect(title(page)).toHaveText('Two in platform');
  await expect.poll(() => support.visitors).toBe(1);
  await goTo(page, '/enter');
  await page.route('**/join', (route) => {
    support.name = 'moss';
    const json = { type: 'welcome', swarm: 'support', name: 'moss', takes_files: true };
    return route.fulfill({ json });
  });
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('moss');
  await page.getByLabel('The key you were given').fill(`qualm_key_${'9c'.repeat(32)}`);
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await page.getByRole('button', { name: 'Come in as moss' }).click();
  await page.getByRole('button', { name: 'Go in' }).press('Enter');
  await page.getByRole('button', { name: 'It is saved, go in' }).click();
  await expect(page).toHaveURL(/\/s\/support\/$/);
  await expect(title(page)).toHaveText('Two in support');
  await reply(page).fill('From moss');
  await page.keyboard.press('Control+Enter');
  await expect.poll(() => support.items.at(-1)?.author).toBe('moss');
  expect(support.visitors).toBe(1);
});

test('she stays as she is: the line that is open stays too', async ({
  page,
  swarms: { support },
}) => {
  let knocks = 0;
  await page.goto('/s/platform/');
  await expect.poll(() => support.visitors).toBe(1);
  await goTo(page, '/s/support/enter');
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('moss');
  await page.getByLabel('The key you were given').fill(`qualm_key_${'9c'.repeat(32)}`);
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  const stay = page.getByRole('button', { name: 'Stay as dana' });
  await expect(stay).toBeVisible();
  support.onHello = () => (knocks += 1);
  await stay.click();
  await expect(title(page)).toHaveText('Two in support');
  expect(knocks).toBe(0);
});

test("somebody else's cookie answers in the swarm that is not open: nothing is asked, and no number shown", async ({
  page,
  swarms: { support },
}) => {
  let knocks = 0;
  support.onHello = () => (knocks += 1);
  support.name = 'moss';
  await page.addInitScript(() =>
    localStorage.setItem('of/support/dana/opened/swarm/', '{"item":0,"posted_at":0}'),
  );
  await page.goto('/s/platform/');
  await expect(title(page)).toHaveText('Two in platform');
  await expect.poll(() => knocks).toBe(1);
  await expect.poll(() => support.visitors).toBe(0);
  await expect(lists(page).getByRole('link', { name: 'support, signed out' })).toBeVisible();
  expect(support.calls).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('name/support'))).toBe('dana');
});

test('signed out of one swarm, the other keeps its line', async ({
  page,
  swarms: { platform, support },
}) => {
  await page.route('**/s/platform/sign-out', (route) => route.fulfill({ status: 204 }));
  await page.goto('/s/platform/');
  await expect(title(page)).toHaveText('Two in platform');
  await page.getByRole('button', { name: 'Settings' }).click();
  for (let press = 0; press < 2; press += 1)
    await page.getByRole('button', { name: /^Sign out/ }).click();
  await expect(page).toHaveURL(/\/s\/platform\/enter\?back$/);
  await expect.poll(() => [platform.visitors, support.visitors]).toEqual([0, 1]);
  const keys = await page.evaluate(() => Object.keys(localStorage));
  expect(keys.filter((key) => key.includes('platform'))).toEqual([]);
});

test('signed out and in again in another tab before this one hears of it: she stays where she is, and can answer', async ({
  page,
  swarms: { platform },
}) => {
  await page.goto('/s/platform/?item=2');
  await expect(title(page)).toHaveText('Two in platform');
  const other = await page.context().newPage();
  await other.route('**/other', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await other.goto('/other');
  await page.route('**/stopped', async (route) => {
    await other.evaluate(() => {
      for (const key of Object.keys(localStorage))
        if (key.startsWith('of/platform/')) localStorage.removeItem(key);
      localStorage.removeItem('name/platform');
      localStorage.setItem('of/platform/dana/in', '');
      localStorage.setItem('name/platform', 'dana');
    });
    await route.fulfill();
  });
  const heard = await page.evaluateHandle(() => {
    const heard: (string | null)[] = [];
    window.addEventListener('storage', ({ key, newValue }) => {
      if (key === 'name/platform') heard.push(newValue);
    });
    const request = new XMLHttpRequest();
    request.open('GET', '/stopped', false);
    request.send();
    return heard;
  });
  await expect.poll(() => heard.jsonValue()).toEqual([null, 'dana']);
  await expect(title(page)).toHaveText('Two in platform');
  await expect(page).toHaveURL('/s/platform/?item=2');
  await page.getByRole('textbox', { name: /^Reply/ }).fill('Same here');
  await page.getByRole('button', { name: 'Reply', exact: true }).click();
  await expect.poll(() => platform.calls.some(({ type }) => type === 'comment')).toBe(true);
  expect(platform.visitors).toBe(1);
});

test('no answer to a new password in one swarm: the other never hears of it', async ({
  page,
  swarms,
}) => {
  const made: string[] = [];
  for (const server of Object.values(swarms))
    server.onCall = (call) => {
      if (call.type !== 'swap') return true;
      made.push(call.credential_sha256);
      return false;
    };
  const make = async () => {
    const { length } = made;
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'New password' }).click();
    await page.getByRole('button', { name: 'Make a new one' }).click();
    await expect(page.getByText('No answer yet.')).toBeVisible();
    expect(made).toHaveLength(length + 1);
  };
  await page.goto('/s/platform/');
  await expect(title(page)).toHaveText('Two in platform');
  await make();
  await goTo(page, '/s/support/');
  await expect(title(page)).toHaveText('Two in support');
  await make();
  expect(new Set(made).size).toBe(2);
});

test('at the bare door she is asked about whichever password was not saved', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('of/support/dana/unsaved', ''));
  await page.goto('/enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Did you save your password?');
  await page.getByRole('button', { name: 'It is saved, go in' }).click();
  await expect(page).toHaveURL(/\/s\/support\/$/);
});

test('the browser keeps nothing: her words are still there when she comes back from the door', async ({
  page,
  swarms: { support },
}) => {
  await keepNothing(page);
  await page.goto('/s/support/?item=1');
  await reply(page).fill('Only here');
  await goTo(page, '/enter');
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toBeVisible();
  await goTo(page, '/s/support/?item=1');
  await expect(reply(page)).toHaveValue('Only here');
  expect(support.visitors).toBe(1);
});

test('the browser keeps nothing, and she is sent away while she is elsewhere: her words stay', async ({
  page,
  swarms: { support },
}) => {
  await page.clock.install({ time: NOW });
  await keepNothing(page);
  await page.goto('/s/support/?item=1');
  await reply(page).fill('Only here');
  await goTo(page, '/enter');
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toBeVisible();
  const change = await changePassword(page, 'support');
  support.turnOut({ code: 'bad_credential' });
  await goTo(page, '/s/support/?item=1');
  await page.clock.runFor(1_500);
  support.refusal = null;
  await change.end();
  await page.clock.runFor(1_500);
  await goTo(page, '/enter');
  await goTo(page, '/s/support/?item=1');
  await expect(reply(page)).toHaveValue('Only here');
});

test('the browser keeps nothing, and another tab holds a new password: the page says so', async ({
  page,
  swarms: { support },
}) => {
  await keepNothing(page);
  await page.goto('/s/support/');
  await expect(title(page)).toHaveText('Two in support');
  const change = await changePassword(page, 'support');
  support.turnOut({ code: 'bad_credential' });
  const rows = page.getByRole('region', { name: 'Feed' });
  await expect(rows.getByText('A new password is in another tab.')).toBeVisible();
  support.refusal = null;
  await change.end();
  await expect(title(page)).toHaveText('Two in support');
});

test('the browser keeps nothing: signing out says that what she has begun goes', async ({
  page,
}) => {
  await keepNothing(page);
  await page.goto('/s/support/?item=1');
  await reply(page).fill('Only here');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText('Signing out clears what you have not posted.')).toBeVisible();
});

test('another tab signs in as moss in the swarm that is not open here: opened here, it is his', async ({
  page,
  swarms: { support },
  context,
}) => {
  await page.goto('/s/platform/');
  await expect(title(page)).toHaveText('Two in platform');
  await expect.poll(() => support.visitors).toBe(1);
  support.name = 'moss';
  const other = await context.newPage();
  await other.goto('/index.html');
  await other.evaluate(() => localStorage.setItem('name/support', 'moss'));
  await expect.poll(() => page.evaluate(() => localStorage.getItem('name/support'))).toBe('moss');
  await lists(page)
    .getByRole('link', { name: /^support/ })
    .click();
  await expect(title(page)).toHaveText('Two in support');
  await reply(page).fill('From whom');
  await page.keyboard.press('Control+Enter');
  await expect.poll(() => support.items.at(-1)?.body).toBe('From whom');
  expect(support.items.at(-1)?.author).toBe('moss');
});

test('another tab signs in as moss in the open swarm: signing out says that what dana has begun goes', async ({
  page,
  swarms: { support },
  context,
}) => {
  await page.goto('/s/support/?item=1');
  await reply(page).fill('Of dana');
  support.name = 'moss';
  const other = await context.newPage();
  await other.goto('/index.html');
  await other.evaluate(() => localStorage.setItem('name/support', 'moss'));
  await expect.poll(() => page.evaluate(() => localStorage.getItem('name/support'))).toBe('moss');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(
    page.getByText('You need your password to return to support as dana.'),
  ).toBeVisible();
  await expect(page.getByText('Signing out clears what you have not posted.')).toBeVisible();
});

/** She goes to platform by the side, her text goes out in support, and she comes back. */
async function leaveItToWait(page: Page, support: Server): Promise<void> {
  const asksToStay = () =>
    page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
  await lists(page)
    .getByRole('link', { name: /^platform/ })
    .click();
  await expect(title(page)).toHaveText('Two in platform');
  expect(await asksToStay()).toBe(true);
  support.takesNothing = null;
  await expect(async () => {
    await waitOnce(page);
    expect(support.items.filter(({ author }) => author === 'dana')).toHaveLength(1);
  }).toPass({ intervals: [20] });
  await expect.poll(asksToStay).toBe(false);
  await lists(page)
    .getByRole('link', { name: /^support/ })
    .click();
}

test('a post that waits goes out while she is in another swarm, and the page can be closed then', async ({
  page,
  swarms: { support },
}) => {
  await page.clock.install({ time: NOW });
  await page.goto('/s/support/new?topic=release');
  await page.getByRole('textbox', { name: 'Title' }).fill('It waits');
  support.takesNothing = { code: 'over_limit', limit: 'items', seconds: 60 };
  await page.getByRole('button', { name: 'Post to support' }).click();
  await expect(page.getByText(/posts by itself|post it/).first()).toBeVisible();
  await expect(page.getByText('dana has posted 240 times in support this hour.')).toBeVisible();
  await leaveItToWait(page, support);
  await expect(page.getByRole('region', { name: 'support' }).getByText('It waits')).toHaveCount(1);
  await expect(page.getByText(/not posted yet/i)).toHaveCount(0);
});

test('an answer that waits goes out while she is in another swarm, and the page can be closed then', async ({
  page,
  swarms: { support },
}) => {
  await page.clock.install({ time: NOW });
  await page.goto('/s/support/?item=1');
  support.takesNothing = { code: 'over_limit', limit: 'items', seconds: 60 };
  await reply(page).fill('It waits');
  await reply(page).press('Control+Enter');
  await expect(page.getByText(/^Waits until/)).toBeVisible();
  await leaveItToWait(page, support);
  await expect(title(page)).toHaveText(/in support$/);
  await expect(page.getByText(/not posted yet/i)).toHaveCount(0);
  await goTo(page, '/s/support/?item=1');
  await expect(page.getByRole('article', { name: 'Comment by dana' })).toHaveText(/It waits/);
  expect(comments(support)).toBe(2);
});

// One more letter in the name, or one less, and it would be the same before and after.
for (const [width, swarm] of [
  [820, 'documentation'],
  [1024, 'performance'],
] as const)
  test(`at ${width} no row in the feed of ${swarm} moves because more are new than can be counted`, async ({
    page,
  }) => {
    const server = new Server(swarm);
    server.mostRows = 2;
    for (const title of ['One', 'Two']) server.store('heron', null, title);
    await server.open(page);
    await page.addInitScript((swarm) => localStorage.setItem(`name/${swarm}`, 'dana'), swarm);
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/s/${swarm}/`);
    const first = page.locator('section.list .rows a').first();
    await expect(first).toBeVisible();
    const before = await first.boundingBox();
    await server.cut();
    for (let nth = 0; nth < 10; nth += 1) server.store('heron', null, `Later ${nth}`);
    await expect(page.getByRole('button', { name: '200+ new' })).toBeVisible();
    expect(await first.boundingBox()).toEqual(before);
  });
