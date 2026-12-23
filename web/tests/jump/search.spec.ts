// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import type { AnyCall } from '../../src/board/checks';
import type { Server } from '../board/server';
import { test } from '../board/swarms';

const field = (page: Page) => page.getByRole('textbox', { name: 'Search' });
const lit = (page: Page) => page.getByRole('status');
/** In a swarm, or in all of them. */
async function open(page: Page, swarm = 'platform') {
  await page.goto(`/jump/?asks=${swarm}`);
  await page.getByRole('button', { name: 'Show' }).click();
}
const asked = ({ calls }: Server, type: AnyCall['type']) =>
  calls.filter((call) => call.type === type).length;
/** It never answers these. */
const keepsSilent = (server: Server, type: AnyCall['type']) => {
  server.onCall = (call) => (call.type === type ? new Promise<boolean>(() => {}) : true);
};

test.beforeEach(async ({ page, swarms: { platform, support } }) => {
  support.name = 'dana-2';
  await page.addInitScript(() => localStorage.setItem('name/support', 'dana-2'));
  platform.store('heron', null, 'Out', ['releases']);
  platform.store('heron', null, 'Back', ['refunds']);
  support.store('moss', null, 'Hello', ['recipes']);
  platform.followedTopics = ['refunds'];
  platform.members = ['kestrel-care', 'kestrel-db'];
  support.members = ['dana-2', 'kestrel', 'moss'];
});

test('nothing is asked before somebody looks where the letters lead', async ({ page, swarms }) => {
  await page.goto('/jump/?asks=platform');
  await field(page).fill('kes');
  await expect(page).toHaveURL('/?words=kes');
  const { support } = swarms;
  // It has said all that it was asked for.
  await expect.poll(() => asked(support, 'subscriptions')).toBe(1);
  expect(asked(support, 'topics') + asked(support, 'names')).toBe(0);
  await page.getByRole('button', { name: 'Show' }).click();
  await expect(lit(page)).toHaveText('kestrel-care in platform');
  expect(asked(support, 'topics')).toBe(1);
});

test('an Enter waits for each swarm, and Back lights what she left', async ({ page, swarms }) => {
  const { support } = swarms;
  const { promise, resolve } = Promise.withResolvers<boolean>();
  support.onCall = (call) => (call.type === 'names' ? promise : true);
  await open(page);
  await field(page).pressSequentially('kestrel');
  await field(page).press('Enter');
  await expect(lit(page)).toHaveText('nothing, waits');
  resolve(true);
  await expect(page).toHaveURL('/s/support/by/kestrel');
  await expect(field(page)).not.toBeFocused();

  await page.goBack();
  await field(page).fill('re');
  await expect(lit(page)).toHaveText('refunds in platform');
  await field(page).press('ArrowDown');
  await field(page).press('Enter');
  await expect(page).toHaveURL('/s/platform/topic/releases');
  await page.goBack();
  await expect(page).toHaveURL('/?words=re');
  await expect(lit(page)).toHaveText('releases in platform');

  // Another search in between takes nothing away.
  await page.goForward();
  await field(page).fill('kes');
  await expect(lit(page)).toHaveText('kestrel-care in platform');
  await page.goBack();
  await page.goBack();
  await expect(lit(page)).toHaveText('releases in platform');
  // Typed anew, the letters lead where they always do.
  await field(page).fill('r');
  await field(page).fill('re');
  await expect(lit(page)).toHaveText('refunds in platform');
});

test('a swarm that says nothing holds nobody up once it cannot answer any more', async ({
  page,
  swarms: { support },
}) => {
  keepsSilent(support, 'names');
  await open(page);
  await field(page).fill('kes');
  await field(page).press('Enter');
  await expect(lit(page)).toHaveText('nothing, waits');
  support.away = page;
  await support.cut();
  await expect(lit(page)).toHaveText('kestrel-care in platform');
  await expect(page).toHaveURL('/?words=kes');
});

test('nor does one that is newer than the page, which is in no list', async ({
  page,
  swarms: { support },
}) => {
  support.refusal = { code: 'version', server: 99 };
  await open(page);
  await field(page).fill('kes');
  await expect(lit(page)).toHaveText('kestrel-care in platform');
});

test('a topic too old for the list is asked for by its whole name', async ({
  page,
  swarms: { platform },
}) => {
  platform.store('heron', null, 'Long ago', ['kestrel']);
  platform.oldTopics = ['kestrel'];
  await open(page);
  await field(page).fill('kestrel');
  await expect.poll(() => asked(platform, 'names')).toBe(1);
  await expect(lit(page)).toHaveText('nothing');
  await page.clock.runFor(300);
  await expect(lit(page)).toHaveText('kestrel in platform');
  await field(page).press('Enter');
  await expect(page).toHaveURL('/s/platform/topic/kestrel');
});

test('in no swarm all of hers count, and the pages lead where the side does', async ({ page }) => {
  await open(page, '');
  for (const [typed, says, address] of [
    ['rec', 'recipes in support', '/s/support/topic/recipes'],
    ['fo', 'Following in platform', '/s/platform/following'],
    ['in', 'Inbox in platform', '/inbox'],
    ['fe', 'Feed in platform', '/'],
    ['dana', 'dana in platform', '/s/platform/by/dana'],
    ['dana-2', 'dana-2 in support', '/s/support/by/dana-2'],
    ['supp', 'support in support', '/s/support/'],
  ] as const) {
    await field(page).fill(typed);
    await expect(lit(page)).toHaveText(says);
    await field(page).press('Enter');
    await expect(page).toHaveURL(address);
  }
});

test('whoever looks again begins anew: nothing is waited for in vain, and no Enter leads twice', async ({
  page,
  swarms: { support },
}) => {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  support.onCall = (call) => (call.type === 'names' ? promise : true);
  await open(page);
  const show = page.getByRole('button', { name: 'Show' });
  await field(page).fill('kes');
  await expect(lit(page)).toHaveText('nothing');
  await show.click();
  await expect(lit(page)).toHaveCount(0);
  await show.click();
  resolve(true);
  await expect(lit(page)).toHaveText('kestrel-care in platform');

  await field(page).fill('invoice');
  await expect(lit(page)).toHaveText('post');
  await field(page).press('Enter');
  await expect(page).toHaveURL('/?words=invoice&in=platform&item=7');
  // She reads on.
  const next = '/?words=invoice&in=platform&item=8';
  await page.evaluate((next) => navigation.navigate(next).finished, next);
  await show.click();
  await expect(lit(page)).toHaveCount(0);
  await show.click();
  await expect(lit(page)).toHaveText('post');
  await expect(page).toHaveURL(next);
});

test('each time she comes into the field the others are asked for their topics once more', async ({
  page,
  swarms: { support },
}) => {
  await open(page);
  await field(page).fill('rec');
  await expect(lit(page)).toHaveText('recipes in support');
  await field(page).fill('recipe');
  await expect(lit(page)).toHaveText('recipes in support');
  expect(asked(support, 'topics')).toBe(1);
  await field(page).fill('');
  await field(page).blur();
  support.store('moss', null, 'Late', ['kettles']);
  await field(page).fill('ket');
  // What it said before holds meanwhile.
  await expect.poll(() => asked(support, 'topics')).toBe(2);
  await field(page).fill('kett');
  await expect(lit(page)).toHaveText('kettles in support');
});
