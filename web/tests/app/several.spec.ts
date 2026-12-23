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

for (const how of ['begun', 'sent, and the swarm is full'])
  test(`another tab has something ${how} since she was asked: the press names it, and the next one signs out`, async ({
    page,
    swarms: { platform, support },
    context,
  }) => {
    await page.route('**/s/support/sign-out', (route) => route.fulfill({ status: 204 }));
    await page.goto('/s/support/');
    await expect(title(page)).toHaveText('Two in support');
    const other = await context.newPage();
    for (const server of [platform, support]) await server.open(other);
    await other.goto('/s/support/?item=1');
    await expect(title(other)).toHaveText('One in support');
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Sign out of support' }).click();
    const cleared = page.getByText('Signing out clears what you have not posted.');
    await expect(page.getByRole('button', { name: 'Stay' })).toBeFocused();
    await expect(cleared).toHaveCount(0);

    support.takesNothing = { code: 'over_limit', limit: 'swarm_items', seconds: 840 };
    await reply(other).fill('I can call them');
    if (how !== 'begun') {
      await reply(other).press('Control+Enter');
      await expect(other.getByText(/^support is very busy/)).toBeVisible();
    }
    const kept = () =>
      page.evaluate(() => Object.values(localStorage).join().includes('I can call them'));
    await expect.poll(kept).toBe(true);
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(cleared).toBeVisible();
    expect(await kept()).toBe(true);
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect.poll(kept).toBe(false);
  });

/** The first one is asked, and answers only when it is let go. Gives back which were asked. */
async function holdFirst(page: Page) {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  const outs: string[] = [];
  await page.route('**/sign-out', async (route) => {
    outs.push(new URL(route.request().url()).pathname);
    const status = (await promise) ? 204 : 502;
    await route.fulfill({ status });
  });
  return { outs, answer: resolve };
}
const answer = (page: Page) => page.getByRole('button', { name: 'Sign out', exact: true });
const BOTH = 'Signing out clears what you have not posted, and words that may not have arrived.';
const keeps = (page: Page) =>
  page.evaluate(() => Object.values(localStorage).join().includes('I can call them'));

async function signOutOfBoth(page: Page, outs: string[]): Promise<void> {
  await page.goto('/s/support/?item=1');
  await reply(page).fill('I can call them');
  await goTo(page, '/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out of both' }).click();
  await answer(page).click();
  await expect.poll(() => outs).toEqual(['/s/platform/sign-out']);
}

const closes = {
  Stay: (page: Page) => page.getByRole('button', { name: 'Stay' }).click(),
  Escape: (page: Page) => page.keyboard.press('Escape'),
  'the menu closed': (page: Page) => page.getByRole('button', { name: 'Settings' }).click(),
};
for (const [how, close] of Object.entries(closes))
  test(`${how} while the first swarm answers: the second one stays, with what she has begun there`, async ({
    page,
  }) => {
    const first = await holdFirst(page);
    await signOutOfBoth(page, first.outs);
    await close(page);
    await expect(answer(page)).toBeHidden();
    first.answer(true);
    await expect(lists(page).getByRole('link', { name: 'platform' })).toHaveCount(0);
    expect(await keeps(page)).toBe(true);
    // Whatever had gone on would have asked by now, and this goes last.
    await page
      .getByRole('link', { name: /in support/ })
      .first()
      .click();
    await expect(title(page)).toHaveText(/in support$/);
    expect(first.outs).toHaveLength(1);
  });

test('Stay, and the first swarm does not answer: nothing opens again', async ({ page }) => {
  const first = await holdFirst(page);
  await signOutOfBoth(page, first.outs);
  await page.getByRole('button', { name: 'Stay' }).click();
  const response = page.waitForResponse('**/sign-out');
  first.answer(false);
  await (await response).finished();
  // The page has heard it by then.
  await page.evaluate(() => {});
  await expect(page.getByRole('button', { name: 'Sign out of both' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('Stay, and asked anew while the first swarm answers: only her next press signs out', async ({
  page,
}) => {
  const first = await holdFirst(page);
  await signOutOfBoth(page, first.outs);
  await page.getByRole('button', { name: 'Stay' }).click();
  await page.getByRole('button', { name: 'Sign out of both' }).click();
  await expect(answer(page)).toBeVisible();
  first.answer(true);
  await expect(page.getByText('You need your password to return as dana.')).toBeVisible();
  expect(first.outs).toHaveLength(1);
  expect(await keeps(page)).toBe(true);
  await answer(page).click();
  await expect.poll(() => keeps(page)).toBe(false);
  expect(first.outs).toEqual(['/s/platform/sign-out', '/s/support/sign-out']);
});

test('another tab begins something in the second swarm while the first answers: the second stays, and says so', async ({
  page,
  swarms: { platform, support },
  context,
}) => {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  const outs: string[] = [];
  await page.route('**/sign-out', async (route) => {
    outs.push(new URL(route.request().url()).pathname);
    await promise;
    await route.fulfill({ status: 204 });
  });
  await page.goto('/');
  await expect(title(page)).toBeVisible();
  const other = await context.newPage();
  for (const server of [platform, support]) await server.open(other);
  await other.goto('/s/support/?item=1');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out of both' }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect.poll(() => outs).toEqual(['/s/platform/sign-out']);
  await reply(other).fill('I can call them');
  const kept = () =>
    page.evaluate(() => Object.values(localStorage).join().includes('I can call them'));
  await expect.poll(kept).toBe(true);
  resolve(true);
  await expect(page.getByText('Signing out clears what you have not posted.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stay' })).toBeFocused();
  expect(outs).toHaveLength(1);
  expect(await kept()).toBe(true);
  await page.getByRole('button', { name: 'Sign out of support' }).click();
  await expect.poll(kept).toBe(false);
});

test('Stay, asked anew and pressed while the first swarm answers: nobody is asked twice, and her press counts', async ({
  page,
}) => {
  const first = await holdFirst(page);
  await signOutOfBoth(page, first.outs);
  await page.getByRole('button', { name: 'Stay' }).click();
  await page.getByRole('button', { name: 'Sign out of both' }).click();
  await answer(page).click();
  first.answer(true);
  await expect.poll(() => keeps(page)).toBe(false);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(first.outs).toEqual(['/s/platform/sign-out', '/s/support/sign-out']);
});

test('and more has come since: her press asks once more, and the one before it does not go on', async ({
  page,
}) => {
  const first = await holdFirst(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out of both' }).click();
  await answer(page).click();
  await expect.poll(() => first.outs).toHaveLength(1);
  await page.getByRole('button', { name: 'Stay' }).click();
  await page.getByRole('button', { name: 'Sign out of both' }).click();
  await answer(page).click();
  await page.evaluate(() => {
    const text = { title: 'I can call them', body: '', topics: [], new_topics: [], changedAt: 1 };
    localStorage.setItem('of/support/dana/draft/new', JSON.stringify(text));
  });
  first.answer(true);
  await expect(page.getByText('Signing out clears what you have not posted.')).toBeVisible();
  expect(first.outs).toEqual(['/s/platform/sign-out']);
  expect(await keeps(page)).toBe(true);
  await page.getByRole('button', { name: 'Sign out of support' }).click();
  await expect.poll(() => keeps(page)).toBe(false);
});

test('the first swarm does not answer, and she had pressed again: it is said once, and the next press asks anew', async ({
  page,
}) => {
  const first = await holdFirst(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out of both' }).click();
  await answer(page).click();
  await expect.poll(() => first.outs).toHaveLength(1);
  // Closed and opened, the menu asks with another question.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out of both' }).click();
  await answer(page).click();
  first.answer(false);
  await expect(page.getByRole('alert')).toHaveText(
    'You are still in platform and support. The connection dropped.',
  );
  const platform = '/s/platform/sign-out';
  expect(first.outs).toEqual([platform]);
  await page.route('**/sign-out', (route) => {
    first.outs.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 204 });
  });
  await page.getByRole('button', { name: 'Sign out of both' }).click();
  await expect.poll(() => first.outs).toEqual([platform, platform, '/s/support/sign-out']);
});

test('in one a post may not have arrived, in the other one is begun: one sentence says both, and one press signs out', async ({
  page,
  swarms: { platform },
}) => {
  const outs: string[] = [];
  await page.route('**/sign-out', (route) => {
    outs.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 204 });
  });
  platform.onCall = ({ type }) => type !== 'comment' || new Promise(() => {});
  await page.goto('/s/platform/?item=1');
  await reply(page).fill('Sent');
  await page.keyboard.press('Control+Enter');
  await expect.poll(() => reply(page).inputValue()).toBe('');
  await goTo(page, '/s/support/?item=1');
  await reply(page).fill('Begun');
  await goTo(page, '/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out of both' }).click();
  await expect(page.getByText(BOTH)).toBeVisible();
  await expect(answer(page)).toHaveCSS('pointer-events', 'auto');
  await answer(page).click();
  await expect.poll(() => outs).toEqual(['/s/platform/sign-out', '/s/support/sign-out']);
});

const follows = { topics: ['talk'], authors: ['heron'], posts: [], everything: false };
/** A sentence of her own, which has no name yet. */
async function beginFeed(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Tell me about/ }).click();
  await page.locator('[data-word]').filter({ hasText: 'heron' }).hover();
  await page.getByRole('button', { name: 'Take heron out' }).click();
  await expect.poll(() => hasFeed(page)).toBe(true);
}
const hasFeed = (page: Page) =>
  page.evaluate(() => localStorage.getItem('of/support/dana/sentence') !== null);

test('another tab begins a feed in the second swarm while the first answers: the second stays, and says so', async ({
  page,
  swarms: { platform, support },
  context,
}) => {
  support.feeds.set('following', follows);
  const first = await holdFirst(page);
  await page.goto('/');
  await expect(title(page)).toBeVisible();
  const other = await context.newPage();
  for (const server of [platform, support]) await server.open(other);
  await other.goto('/s/support/following');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out of both' }).click();
  await answer(page).click();
  await expect.poll(() => first.outs).toEqual(['/s/platform/sign-out']);
  await beginFeed(other);
  first.answer(true);
  await expect(page.getByRole('alert')).toHaveText(
    /^You are still in support\.\s*Signing out clears the feed you have begun\.$/,
  );
  await expect(page.getByRole('button', { name: 'Stay' })).toBeFocused();
  expect(first.outs).toHaveLength(1);
  expect(await hasFeed(page)).toBe(true);
  await page.getByRole('button', { name: 'Sign out of support' }).click();
  await expect.poll(() => hasFeed(page)).toBe(false);
});

test('words in one and a feed in the other are named together: one press signs out of both', async ({
  page,
  swarms: { support },
}) => {
  support.feeds.set('following', follows);
  const first = await holdFirst(page);
  first.answer(true);
  await page.goto('/s/support/following');
  await beginFeed(page);
  await goTo(page, '/s/platform/?item=1');
  await reply(page).fill('Begun');
  await goTo(page, '/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out of both' }).click();
  await expect(
    page.getByText('Signing out clears what you have not posted, and the feed you have begun.'),
  ).toBeVisible();
  await answer(page).click();
  await expect.poll(() => first.outs).toEqual(['/s/platform/sign-out', '/s/support/sign-out']);
});

test('one was sent and may not have arrived, and she begins another beside it: both are said', async ({
  page,
  swarms: { support },
}) => {
  await page.route('**/sign-out', (route) => route.fulfill({ status: 204 }));
  support.onCall = ({ type }) => type !== 'comment' || new Promise(() => {});
  await page.goto('/s/support/?item=1');
  await reply(page).fill('Sent');
  await page.keyboard.press('Control+Enter');
  await expect.poll(() => reply(page).inputValue()).toBe('');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out of support' }).click();
  await expect(page.getByText('Signing out clears words that may not have arrived.')).toBeVisible();
  await page.getByRole('button', { name: 'Stay' }).click();
  await page.keyboard.press('Escape');
  await reply(page).fill('I can call them');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out of support' }).click();
  await expect(page.getByText(BOTH)).toBeVisible();
  await expect(answer(page)).toHaveCSS('pointer-events', 'auto');
  await answer(page).click();
  await expect.poll(() => keeps(page)).toBe(false);
});

/** In a tab of its own, at the door. */
async function signInAgain(other: Page, support: Server): Promise<void> {
  support.refusal = { code: 'bad_credential' };
  await other.goto('/s/support/?item=1');
  await other.route('**/s/support/sign-in', (route) => {
    support.refusal = null;
    const json = { type: 'welcome', swarm: 'support', name: 'dana', takes_files: true };
    return route.fulfill({ json });
  });
  await other.getByRole('textbox', { name: 'Name', exact: true }).fill('dana');
  await other.getByLabel('Your password').fill('a password of hers');
  await other.getByRole('button', { name: 'Sign in' }).click();
  await expect(reply(other)).toBeVisible();
}

test('signed out, and in again in another tab before the answer comes: what she has begun there since stays', async ({
  page,
  context,
  swarms,
}) => {
  const first = await holdFirst(page);
  const other = await context.newPage();
  for (const server of Object.values(swarms)) await server.open(other);
  await page.goto('/s/support/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out of support' }).click();
  await answer(page).click();
  await expect.poll(() => first.outs).toHaveLength(1);
  await signInAgain(other, swarms.support);
  await reply(other).fill('I can call them');
  await expect.poll(() => keeps(other)).toBe(true);
  first.answer(true);
  await expect(page).toHaveURL(/\/s\/support\/enter/);
  expect(await keeps(other)).toBe(true);
  await expect(reply(other)).toHaveValue('I can call them');
});

for (const since of ['in since this page', 'in since an older page'] as const)
  test(`her post may have arrived, and she signs out there in another tab: she reads it, keeps her words, and it never goes out again, ${since}`, async ({
    page,
    context,
    swarms,
  }) => {
    const { support } = swarms;
    support.store('heron', null, 'Three in support', ['promises']);
    let posts = 0;
    support.onCall = ({ type }) => {
      if (type !== 'post') return true;
      posts += 1;
      return new Promise(() => {});
    };
    await context.route('**/sign-out', (route) => route.fulfill({ status: 204 }));
    const other = await context.newPage();
    for (const server of Object.values(swarms)) await server.open(other);
    if (since === 'in since an older page')
      await context.addInitScript(() => {
        if (localStorage.getItem('of/support/dana/in') === null)
          localStorage.setItem('of/support/dana/in', '');
      });
    // Before she posts: a tab that is opened later finds her post kept, and sends it too.
    await other.goto('/s/support/');
    await expect(title(other)).toBeVisible();
    await page.goto('/new');
    await page.getByRole('textbox', { name: 'Title' }).fill('Two schools wait');
    await page.getByRole('textbox', { name: 'Text' }).fill('I can call them');
    await page.getByRole('button', { name: 'Topic', exact: true }).click();
    await page.keyboard.type('promises');
    await page.getByRole('button', { name: 'promises in support' }).click();
    const send = page.getByRole('button', { name: 'Post to support' });
    await expect(send).toHaveCSS('pointer-events', 'auto');
    await send.click();
    await expect.poll(() => posts).toBe(1);
    await other.getByRole('button', { name: 'Settings' }).click();
    await other.getByRole('button', { name: 'Sign out of support' }).click();
    await answer(other).click();
    const foot = page.locator('footer[data-part=leaves]');
    const says =
      /Not confirmed\. You signed out of support in another tab\.\s+It may be there already\. Leaving clears your words here\./;
    await expect(foot).toHaveText(says);
    const row = lists(page).getByRole('link', { name: 'support' });
    await expect(row).toHaveCount(0);
    await other.evaluate(() => {
      localStorage.setItem('of/support/dana/in', 'again');
      localStorage.setItem('name/support', 'dana');
    });
    await expect(row).toBeVisible();
    await expect(foot).toHaveText(says);
    await expect(page.getByRole('textbox', { name: 'Text' })).toHaveValue('I can call them');
    await expect(foot.getByRole('button', { name: 'Retry' })).toHaveCount(0);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.bringToFront();
    await foot.getByRole('button', { name: 'Copy your words' }).click();
    await expect(foot.getByText('Copied')).toBeVisible();
    expect(posts).toBe(1);
    // The page has the only copy, and only as long as she has not left it.
    const asks = () =>
      page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
    expect(await asks()).toBe(true);
    await lists(page).getByRole('link', { name: 'Feed' }).click();
    await expect(foot).toHaveCount(0);
    expect(await asks()).toBe(false);
    await page.getByRole('link', { name: 'New post' }).first().click();
    await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('');
  });

for (const [who, wakes] of [
  ['moss', 'hears it all on waking'],
  ['moss', 'never hears of it'],
  ['dana', 'hears it all on waking'],
  ['dana', 'never hears of it'],
] as const)
  test(`a page sleeps while she signs out of both and ${who} comes in, and ${wakes}: her post stands there only for her, until she leaves it`, async ({
    page,
    context,
    swarms,
  }) => {
    const { support } = swarms;
    support.store('heron', null, 'Three in support', ['promises']);
    let posts = 0;
    support.onCall = ({ type }) => {
      if (type !== 'post') return true;
      posts += 1;
      return new Promise(() => {});
    };
    await page.addInitScript(() => {
      const missed: StorageEvent[] = [];
      let sleeps = false;
      window.addEventListener('storage', (event) => {
        if (!sleeps) return;
        event.stopImmediatePropagation();
        missed.push(event);
      });
      window.addEventListener('freeze', () => (sleeps = true));
      window.addEventListener('resume', () => {
        sleeps = false;
        for (const event of missed)
          setTimeout(() => window.dispatchEvent(new StorageEvent('storage', event)));
      });
    });
    await page.goto('/new');
    await page.getByRole('textbox', { name: 'Title' }).fill('Two schools wait');
    await page.getByRole('textbox', { name: 'Text' }).fill('I can call them');
    await page.getByRole('button', { name: 'Topic', exact: true }).click();
    await page.keyboard.type('promises');
    await page.getByRole('button', { name: 'promises in support' }).click();
    const send = page.getByRole('button', { name: 'Post to support' });
    await expect(send).toHaveCSS('pointer-events', 'auto');
    await send.click();
    await expect.poll(() => posts).toBe(1);
    for (const server of Object.values(swarms)) server.name = who;
    const other = await context.newPage();
    await other.goto('/index.html');
    await page.evaluate(() => window.dispatchEvent(new Event('freeze')));
    await other.evaluate((who) => {
      const marks = ['of/platform/dana/in', 'of/support/dana/in'];
      for (const key of [...marks, ...Object.keys(localStorage)]) localStorage.removeItem(key);
      for (const swarm of ['platform', 'support']) {
        localStorage.setItem(`of/${swarm}/${who}/in`, 'since then');
        localStorage.setItem(`name/${swarm}`, who);
      }
    }, who);
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('of/support/dana/in')))
      .toBe(who === 'dana' ? 'since then' : null);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('name/support'))).toBe(who);
    const heading = page.getByRole('textbox', { name: 'Title' });
    await expect(heading).toHaveValue('Two schools wait');
    await page.evaluate(
      (event) => window.dispatchEvent(new Event(event)),
      wakes === 'hears it all on waking' ? 'resume' : 'focus',
    );
    if (who === 'dana') {
      await expect(page.getByText('You signed out of support in another tab.')).toBeVisible();
      await expect(heading).toHaveValue('Two schools wait');
      await lists(page).getByRole('link', { name: 'Feed' }).click();
      await expect(heading).toHaveCount(0);
      await page.getByRole('link', { name: 'New post' }).first().click();
    }
    await expect(heading).toHaveValue('');
    await expect(page.getByRole('textbox', { name: 'Text' })).toHaveValue('');
    expect(posts).toBe(1);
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
