// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test } from '@playwright/test';
import type { Call } from '../../src/wire';
import data from '../window/data.json' with { type: 'json' };

const page = (page: Page) => page.getByRole('region', { name: 'Topics' });
const field = (page: Page) => page.getByRole('textbox', { name: 'Search' });
// Not below a role: Playwright would read it in two worlds of the page, and Firefox dies of that.
const names = (of: Page) => of.locator('article h2 a').allTextContents();

async function open(at: Page, address: string): Promise<void> {
  await at.goto(`/topics/${address}`);
  await expect(page(at).getByRole('link', { name: 'accessibility', exact: true })).toBeVisible();
}

test('typing goes to the topic that fits best, and Enter opens it', async ({ page: at }) => {
  await open(at, '');
  await at.keyboard.press('/');
  await at.keyboard.type('web');
  const webhooks = page(at).getByRole('link', { name: 'webhooks', exact: true });
  await expect(webhooks).toBeInViewport();
  await expect(webhooks.locator('mark')).toHaveText('web');
  await expect(page(at).getByText('1 of 191')).toBeVisible();
  await field(at).press('Enter');
  await expect(at).toHaveURL(/\/topic\/webhooks$/);
});

test('the arrows go through what stands under the field', async ({ page: at }) => {
  await open(at, '');
  await at.keyboard.press('/');
  await at.keyboard.type('re');
  const second = at.getByRole('search').getByRole('button').nth(2);
  const name = (await second.innerText()).trim();
  await field(at).press('ArrowDown');
  await field(at).press('Enter');
  await expect(at).toHaveURL(new RegExp(`/topic/${name}$`));
});

test('a name nobody has: Enter searches the posts, Escape brings the page back', async ({
  page: at,
}) => {
  await open(at, '');
  await at.keyboard.press('/');
  await at.keyboard.type('invoicing');
  await expect(at.getByText('No topic is called invoicing')).toBeVisible();
  await field(at).press('Escape');
  await expect(field(at)).toHaveValue('');
  await expect(page(at).getByText('191', { exact: true })).toBeVisible();
  await at.keyboard.press('/');
  await at.keyboard.type('invoicing');
  await field(at).press('Enter');
  await expect(at).toHaveURL(/\?words=invoicing$/);
});

test('an old topic comes above what is lit, Enter opens what is lit, and the next key is for the topic', async ({
  page: at,
}) => {
  await open(at, '?case=old');
  await at.keyboard.press('/');
  await at.keyboard.type('pricing');
  const ways = at.getByRole('search').locator('.below button');
  await expect(ways).toHaveText(['pricing', /^pricing-pages\s*↵$/, 'Search posts']);
  await field(at).press('Enter');
  await expect(at).toHaveURL(/\/topic\/pricing-pages$/);
  await expect(field(at)).not.toBeFocused();
});

test('nobody says that a topic is missing before it is known, and Enter waits for that', async ({
  page: at,
}) => {
  await open(at, '?case=old');
  await at.keyboard.press('/');
  await at.keyboard.type('customers');
  // Looked at once: it would be gone by itself later.
  expect(await at.getByText('No topic is called customers').isVisible()).toBe(false);
  await field(at).press('Enter');
  await expect(at).toHaveURL(/\/topic\/customers$/);
  await at.goBack();
  await field(at).fill('invoicing');
  await field(at).press('Enter');
  await field(at).press('Enter');
  await expect(at).toHaveURL(/\?words=invoicing$/);
  // Searched once, although she pressed twice.
  await at.goBack();
  await expect(at).toHaveURL(/\/topics$/);
});

type State = {
  when: string;
  address?: string;
  words?: string;
  breaks?: boolean;
  /** The answer. Without one it does not come. */
  comes?: 'answered' | 'refused';
  /** 'No topic is called ...' */
  says?: boolean;
  /** With Enter. */
  leadsTo: RegExp;
};

const STATES: State[] = [
  { when: 'the list is missing', address: '?case=old&silent', leadsTo: /\/topics$/ },
  { when: 'the answer is on its way', leadsTo: /\/topics$/ },
  { when: 'the line is gone', breaks: true, leadsTo: /\/topics$/ },
  { when: 'the server refuses', comes: 'refused', leadsTo: /\?words=customers/ },
  { when: 'there is one', comes: 'answered', leadsTo: /\/topic\/customers$/ },
  {
    ...{ when: 'there is none', words: 'invoicing', comes: 'answered', says: true },
    leadsTo: /\?words=invoicing$/,
  },
];

test('that there is no such topic is said only once somebody has answered', async ({
  page: at,
}) => {
  await at.clock.install();
  for (const { when, address = '?case=old', words = 'customers', ...state } of STATES) {
    await at.goto(`/topics/${address}`);
    if (!address.includes('silent')) await expect(page(at).locator('.register')).toBeVisible();
    await at.evaluate(
      ([breaks, comes]) => {
        const { board } = window;
        const ask = board.ask.bind(board);
        const isOld = (call: Call) => call.type === 'feed' && call.words === null;
        if (breaks) board.offlineSince = Date.now();
        const refused = { type: 'refused', refusal: { code: 'not_found' } } as const;
        const other = () => (comes ? Promise.resolve(refused) : new Promise<never>(() => {}));
        if (comes !== 'answered') board.ask = (call) => (isOld(call) ? other() : ask(call));
      },
      [state.breaks, state.comes],
    );
    await at.keyboard.press('/');
    await at.keyboard.type(words);
    await at.clock.runFor(1_000);
    const claims = at.getByText(/^(No topic is called .*|0 of \d+|No topics)$/);
    await expect(claims.filter({ visible: true }), when).toHaveCount(state.says ? 3 : 0);
    await field(at).press('Enter');
    await at.clock.runFor(1_000);
    await expect(at, when).toHaveURL(state.leadsTo);
  }
});

test('Back finds the page as it was left, also after a post on it was read', async ({
  page: at,
}) => {
  // What was said more than 30 days ago does not stand there.
  await at.clock.setFixedTime(data.now * 1000);
  await open(at, '?case=free');
  await expect(page(at).locator('article')).not.toHaveCount(0);
  const before = await names(at);
  await page(at).locator('article p a').first().click();
  await expect(at.getByRole('region', { name: 'Open post' })).toContainText(
    'the customer you asked',
  );
  await at.goBack();
  await expect(page(at).locator('article')).toHaveCount(before.length);
  expect(await names(at)).toEqual(before);
});

test('what is new falls as in the side, and all stands where it stood', async ({ page: at }) => {
  await open(at, '?case=quiet');
  const piece = (name: string) => page(at).getByRole('article').filter({ hasText: name });
  const beside = (name: string) =>
    at.getByRole('navigation', { name: 'Lists' }).getByRole('link', { name });
  await expect(page(at).getByRole('heading', { name: '6 new for you' })).toBeVisible();
  await expect(piece('customers')).toContainText('3 new');
  const before = await names(at);
  // Whoever opens the topic has seen all of it.
  await piece('customers').getByRole('link', { name: 'The bakery in Lyon' }).click();
  await expect(at.getByRole('region', { name: 'Open post' })).toContainText('The bakery in Lyon');
  await at.goBack();
  await expect(page(at).getByRole('heading', { name: '3 new for you' })).toBeVisible();
  await expect(piece('customers')).toContainText('The bakery in Lyon');
  await expect(piece('customers')).not.toContainText('new');
  await expect(beside('customers')).toHaveAccessibleName('customers');
  await expect(piece('releases')).toContainText('2 new');
  await expect(beside('releases')).toHaveAccessibleName('releases, 2 new');
  expect(await names(at)).toEqual(before);
});

test('in the strip the page has the field itself, and nothing opens over it', async ({
  page: at,
}) => {
  await at.setViewportSize({ width: 820, height: 1000 });
  await open(at, '');
  await at.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page(at).getByText('191 topics')).toBeVisible();
  await at.keyboard.type('time');
  await expect(page(at).getByText('2 of 191')).toBeVisible();
  const other = page(at).getByRole('link', { name: 'delivery-times', exact: true });
  await expect(other).not.toBeInViewport();
  await page(at).getByRole('button', { name: 'delivery-times ↑' }).click();
  await expect(other).toBeInViewport();
  await expect(field(at)).toBeFocused();
  // What she sees is what Enter opens, and the arrow goes on.
  await at.keyboard.press('ArrowDown');
  await at.keyboard.press('Enter');
  await expect(at).toHaveURL(/\/topic\/timezones$/);
  // Where another search began is no way back from here.
  await at.keyboard.press('/');
  await at.keyboard.type('lock');
  await expect(at).toHaveURL(/words=lock$/);
  await at.goBack();
  await at.goBack();
  await field(at).press('Escape');
  await expect(field(at)).toHaveCount(0);
  await expect(page(at).getByText('191', { exact: true })).toBeVisible();
});

test('on the phone what is found and out of sight is one press away', async ({ page: at }) => {
  await at.setViewportSize({ width: 390, height: 500 });
  await open(at, '');
  await at.keyboard.press('/');
  await at.keyboard.type('time');
  const other = page(at).getByRole('link', { name: 'delivery-times', exact: true });
  await expect(page(at).getByRole('link', { name: 'timezones', exact: true })).toBeInViewport();
  await expect(other).not.toBeInViewport();
  await at.getByRole('button', { name: 'delivery-times ↑' }).click();
  await expect(other).toBeInViewport();
  await expect(field(at)).toBeFocused();
});

test('what lies behind the line about the connection counts as out of sight, and the page stays where it is', async ({
  page: at,
}) => {
  await at.emulateMedia({ reducedMotion: 'reduce' });
  await at.setViewportSize({ width: 390, height: 700 });
  await open(at, '');
  const isCut = (is: boolean) =>
    at.evaluate((is) => {
      window.board.offlineSince = is ? Date.now() : null;
    }, is);
  const line = page(at).getByText(/^No connection since/);
  const lowest = () =>
    page(at)
      .locator('.register mark')
      .evaluateAll((all) => Math.max(...all.map((one) => one.getBoundingClientRect().bottom)));

  // It rests above the line if that stands there already.
  await isCut(true);
  await expect(line).toBeVisible();
  await field(at).fill('webhooks');
  await expect(page(at).locator('.register mark')).toHaveText('webhooks');
  const top = (await line.locator('..').boundingBox())?.y ?? 0;
  expect(await lowest()).toBeLessThanOrEqual(top);
  const away = at.getByRole('button', { name: 'webhooks ↓' });
  await expect(away).toHaveCount(0);

  // Without the line it rests lower. When the line comes, only what is said of it changes.
  await field(at).fill('');
  await isCut(false);
  await field(at).fill('webhooks');
  await expect.poll(lowest).toBeGreaterThan(top);
  const place = await lowest();
  await isCut(true);
  await expect(away).toBeVisible();
  expect(await lowest()).toBe(place);
  await away.click();
  await expect(away).toHaveCount(0);
  expect(await lowest()).toBeLessThanOrEqual(top);
});

test('in the strip an old topic has its name at the field, and the arrows reach it', async ({
  page: at,
}) => {
  await at.setViewportSize({ width: 1024, height: 900 });
  await open(at, '?case=old');
  await at.keyboard.press('/');
  await at.keyboard.type('pricing');
  const old = page(at).getByRole('button', { name: '#pricing' });
  await expect(old).toHaveText('#pricing');
  const newer = page(at).getByRole('link', { name: 'pricing-pages', exact: true });
  await expect(newer).toHaveClass(/best/);
  await field(at).press('ArrowUp');
  await expect(old).toHaveText(/↵/);
  await field(at).press('ArrowDown');
  await expect(newer).toHaveClass(/best/);
  await field(at).press('ArrowUp');
  await field(at).press('Enter');
  await expect(at).toHaveURL(/\/topic\/pricing$/);
});

test('on the phone an old topic is one press away, also with a newer one that fits', async ({
  page: at,
}) => {
  await at.setViewportSize({ width: 360, height: 640 });
  await open(at, '?case=old');
  await at.keyboard.press('/');
  await at.keyboard.type('pricing');
  await at.getByRole('button', { name: '#pricing' }).click();
  await expect(at).toHaveURL(/\/topic\/pricing$/);
});
