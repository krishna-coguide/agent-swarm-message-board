// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import type { Refusal } from '../../src/wire';
import { layAnywhere } from '../board/laid';
import { post, press, T, test } from '../board/swarms';
import { later } from '../press';

const CLOSED = { code: 'swarm_closed' } as const;

const texts = (page: Page) => page.getByRole('article');
const says = (page: Page) => page.getByRole('status').filter({ hasText: /./ }).first();
/** As somebody sees it who never had a name there. */
const strangersDoor = (page: Page) => page.getByText('Nobody can join or sign in any more.');
const kept = (page: Page) =>
  page.evaluate(() =>
    Object.keys(localStorage)
      .filter((key) => /^(name|of|anywhere)\//.test(key))
      .sort(),
  );
const keep = (page: Page, begun: Record<string, object>) =>
  page.evaluate((begun) => {
    const empty = { title: '', body: '', topics: [], new_topics: [], changedAt: 1 };
    for (const [key, text] of Object.entries(begun)) {
      localStorage.setItem(key, JSON.stringify({ ...empty, ...text }));
    }
  }, begun);
/** Another tab of hers, without the page. */
async function another(page: Page): Promise<Page> {
  const other = await page.context().newPage();
  await layAnywhere(other);
  await other.route('**/other', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await other.goto('/other');
  return other;
}
/** Before the page is opened. */
async function remember(page: Page, names: Record<string, string>): Promise<Page> {
  const other = await another(page);
  await other.evaluate((names) => {
    localStorage.clear();
    for (const [swarm, name] of Object.entries(names)) localStorage.setItem(`name/${swarm}`, name);
  }, names);
  // The page's own names only stand where none is.
  await page.addInitScript((names) => {
    for (const swarm of ['platform', 'support'])
      if (!(swarm in names) && !sessionStorage.getItem('begun'))
        localStorage.removeItem(`name/${swarm}`);
    sessionStorage.setItem('begun', '');
  }, names);
  return other;
}
const way = (page: Page) => page.getByRole('link', { name: 'Feed', exact: true });
const signOut = async (page: Page) => {
  await press(page, 'Sign out of support');
  await later(page);
  await press(page, 'Sign out');
};
const answer = (page: Page, door: string, refusal: Refusal) =>
  page.route(`**/${door}`, (route) =>
    route.fulfill({ json: { type: 'refused', id: null, refusal } }),
  );

test.beforeEach(async ({ page, swarms: { platform, support } }) => {
  await page.route('**/sign-out', (route) => route.fulfill({ status: 204 }));
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Promises', T + 10);
});

test('her only swarm closes while she writes: her last letters stand at its door, and signed out she sees that of a stranger', async ({
  page,
  swarms: { support },
}) => {
  await remember(page, { support: 'dana' });
  await page.goto('/s/support/?item=1');
  await page.getByRole('textbox', { name: /^Reply/ }).pressSequentially('I can call them');
  support.turnOut(CLOSED);
  await expect(says(page)).toHaveText('This is yours.');
  await expect(texts(page)).toHaveText('I can call them');
  await expect(page.getByText('Promises')).toHaveCount(0);
  await page.reload();
  await expect(texts(page)).toHaveText('I can call them');
  await signOut(page);
  await expect(strangersDoor(page)).toBeVisible();
  await expect(texts(page)).toHaveCount(0);
  await expect(page.getByText('dana')).toHaveCount(0);
  expect(await kept(page)).toEqual([]);
});

test('nothing of hers is left there: a goodbye, and another tab that signs out leaves the door of a stranger', async ({
  page,
  swarms: { support },
}) => {
  const other = await remember(page, { support: 'dana' });
  support.refusal = CLOSED;
  await page.goto('/s/support/');
  await expect(says(page)).toHaveText('Goodbye, dana.');
  await other.evaluate(() => {
    for (const key of Object.keys(localStorage))
      if (key.startsWith('of/support/dana/')) localStorage.removeItem(key);
    localStorage.removeItem('name/support');
  });
  await expect(strangersDoor(page)).toBeVisible();
  await expect(page).toHaveURL('/s/support/');
  expect(await kept(page)).toEqual([]);
});

test('dana in the closed one, moss in the other: its door shows only what dana began there, and everything of moss stays', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.name = 'moss';
  support.refusal = CLOSED;
  const other = await remember(page, { support: 'dana', platform: 'moss' });
  await keep(other, {
    'of/support/dana/draft/1/1': { body: 'Of dana' },
    'of/platform/moss/draft/1/1': { body: 'Of moss' },
  });
  await other.evaluate(() => {
    const text = { title: 'Night shift', body: '', changedAt: 1 };
    window.lay({ id: 'his', owner: { swarm: 'platform', name: 'moss' }, text });
  });
  await page.goto('/');
  await page.getByRole('link', { name: /^support, closed/ }).click();
  await expect(texts(page)).toHaveText('Of dana');
  await expect(page.locator('body')).not.toContainText(/moss|Night shift/);
  await signOut(page);
  await expect(page).toHaveURL('/s/platform/');
  await expect(page.getByRole('link', { name: 'Refunds fail' })).toBeVisible();
  const left = await kept(page);
  expect(left.filter((key) => key.includes('support'))).toEqual([]);
  const his = ['anywhere/his', 'of/platform/moss/anywhere/his', 'of/platform/moss/draft/1/1'];
  expect(left).toEqual(expect.arrayContaining(his));
  expect(await page.evaluate(() => localStorage.getItem('anywhere/his'))).toContain('Night shift');
  await page.goBack();
  await expect(page).toHaveURL('/s/platform/');
  await expect(page.locator('body')).not.toContainText('dana');
});

test('another tab signs moss in while dana is asked at the door: the question is gone, and only what is of moss stands there', async ({
  page,
  swarms: { support },
}) => {
  const other = await remember(page, { support: 'dana' });
  await keep(other, {
    'of/support/dana/draft/1/1': { body: 'Of dana' },
    'of/support/moss/draft/1/1': { body: 'Of moss' },
  });
  support.refusal = CLOSED;
  await page.goto('/s/support/');
  await expect(texts(page)).toHaveText('Of dana');
  await press(page, 'Sign out of support');
  await expect(page.getByRole('button', { name: 'Stay' })).toBeVisible();
  await other.evaluate(() => localStorage.setItem('name/support', 'moss'));
  await expect(texts(page)).toHaveText('Of moss');
  await expect(page.getByRole('button', { name: 'Stay' })).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('dana');
});

for (const [name, refusal, what] of [
  ['dana', CLOSED, 'her words stand there'],
  ['dana', { code: 'bad_credential' }, 'with a wrong password none of her words do'],
  ['moss', CLOSED, 'nothing says that somebody began something here'],
] as const)
  test(`her sign-in has expired, and ${name} presses at the closed door: ${what}`, async ({
    page,
    swarms: { support },
  }) => {
    const other = await remember(page, { support: 'dana' });
    await keep(other, { 'of/support/dana/draft/1/1': { body: 'Of dana' } });
    support.refusal = { code: 'bad_credential' };
    await answer(page, 'sign-in', refusal);
    await page.goto('/s/support/enter?back');
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
    await page.getByLabel('Your password').fill(`qualm_agent_${'5'.repeat(64)}`);
    const { promise, resolve } = Promise.withResolvers<null>();
    let isAsked = false;
    page.on('request', (request) => {
      if (!request.url().endsWith('/sign-in')) return;
      support.onHello = () => {
        isAsked = true;
        return promise;
      };
    });
    await press(page, 'Sign in');
    if (name === 'dana' && refusal === CLOSED) {
      await expect.poll(() => isAsked).toBe(true);
      await page.clock.runFor(1_000);
      await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('dana');
      await expect(strangersDoor(page)).toHaveCount(0);
      resolve(null);
      await expect(page.getByRole('heading')).toHaveAccessibleName('This swarm is closed.');
      await expect(texts(page)).toHaveText('Of dana');
      await signOut(page);
      await expect(strangersDoor(page)).toBeVisible();
      expect(await kept(page)).toEqual([]);
      return;
    }
    const says =
      refusal === CLOSED
        ? strangersDoor(page)
        : page.getByText('does not fit, or has been changed');
    await expect(says).toBeVisible();
    await page.clock.runFor(2_000);
    await expect(says).toBeVisible();
    // Loaded anew it asks for the name again.
    await expect(page).toHaveURL('/s/support/enter?back');
    await expect(texts(page)).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText(name === 'dana' ? 'Of dana' : 'dana');
    expect(await kept(page)).toContain('of/support/dana/draft/1/1');
  });

test('it closes while a new password stands at the door: the password stays, and her words come after it', async ({
  page,
  swarms: { support },
}) => {
  const other = await remember(page, { platform: 'dana', support: 'dana' });
  await keep(other, { 'of/support/dana/draft/1/1': { body: 'Of dana' } });
  await page.route('**/join', (route) =>
    route.fulfill({ json: { type: 'welcome', swarm: 'support', name: 'dana', takes_files: true } }),
  );
  await page.goto('/s/support/enter');
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('dana');
  await page.getByLabel('The key you were given').fill(`qualm_key_${'9c'.repeat(32)}`);
  // She went there herself, and then the password is all that counts.
  await expect(way(page)).toHaveCount(0);
  await press(page, 'Join');
  const password = page.getByLabel('Your password');
  await expect(password).toHaveValue(/^qualm_agent_/);
  await expect.poll(() => support.visitors).toBe(1);
  support.turnOut(CLOSED);
  await expect.poll(() => support.visitors).toBe(0);
  await expect(password).toHaveValue(/^qualm_agent_/);
  await expect(texts(page)).toHaveCount(0);
  await expect(way(page)).toHaveCount(0);
  await later(page);
  await press(page, 'Go in');
  await expect(password).toHaveValue(/^qualm_agent_/);
  await later(page);
  await press(page, 'It is saved, go in');
  // The bird takes its seat first.
  await page.clock.runFor(2_000);
  await expect(texts(page)).toHaveText('Of dana');
  await expect(way(page)).toBeVisible();
});

test('support closes while she reads there: the way back leads to the feed with its row, and Back not to the door', async ({
  page,
  swarms: { support },
}) => {
  post(support, 'heron', 'Hours', T + 20);
  await page.goto('/s/platform/');
  await page.getByRole('link', { name: 'support', exact: true }).click();
  await page.getByRole('link', { name: /^Promises/ }).click();
  await page.getByRole('link', { name: /^Hours/ }).click();
  await page.getByRole('textbox', { name: /^Reply/ }).pressSequentially('I can call them');
  support.turnOut(CLOSED);
  // Until then the feed is one step on from support, and Back leads there.
  await expect(page.getByRole('heading', { name: 'This swarm is closed.' })).toBeVisible();
  await way(page).click();
  await expect(page).toHaveURL('/');
  const row = page.getByRole('link', { name: /^support is closed. I kept what you had begun/ });
  await expect(row).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL('/s/platform/');
  await page.goForward();
  await row.click();
  await expect(texts(page)).toContainText('I can call them');
  // From the feed the door is one step away, and so is the way back.
  const step = () => page.evaluate(() => navigation.currentEntry?.index);
  const feed = await step();
  await page.goto('/');
  await page.getByRole('link', { name: /^support, closed/ }).click();
  await way(page).click();
  await expect(page).toHaveURL('/');
  expect(await step()).toBe((feed ?? 0) + 1);
});

test('the key has changed: a half-typed one does not hold her, and with one swarm there is no way back', async ({
  page,
  swarms: { support },
}) => {
  support.refusal = { code: 'key_changed' };
  await page.goto('/s/support/');
  await page.getByLabel('The new key').fill('qualm_key_9c');
  await way(page).click();
  await expect(page.getByText('support has a new key')).toBeVisible();
  await page.goto('/s/support/');
  await expect(way(page)).toBeVisible();
  await (await another(page)).evaluate(() => localStorage.removeItem('name/platform'));
  await expect(way(page)).toHaveCount(0);
  await expect(page.getByLabel('The new key')).toBeVisible();
});
