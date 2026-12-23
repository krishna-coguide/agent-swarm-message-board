// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test as base } from '@playwright/test';
import { NOTHING } from '../../src/feeds/parts';
import type { Follows } from '../../src/wire';
import { Server } from '../board/server';

const about = (...topics: string[]): Follows => ({ ...NOTHING, topics });
const KEY = 'of/atlas/dana/sentence';

async function open(page: Page): Promise<void> {
  await page.goto('/feeds/');
  await expect.poll(() => page.evaluate(() => window.session.board?.me)).toBe('dana');
  await page.evaluate(() => void (window.sentence = window.beginSentence()));
}

const test = base.extend<{ second: Page }>({
  page: async ({ page }, use) => {
    await new Server().open(page);
    await open(page);
    await use(page);
  },
  /** Another tab of the same browser. */
  second: async ({ context }, use) => {
    const second = await context.newPage();
    await new Server().open(second);
    await open(second);
    await use(second);
  },
});

const change = (page: Page, change: { wants?: Follows; called?: string }) =>
  page.evaluate((change) => window.sentence.change(change), change);
const became = (page: Page, feed: { wants: Follows; called: string }) =>
  page.evaluate((feed) => window.sentence.became(feed), feed);
const seen = (page: Page) =>
  page.evaluate(() => {
    const { wants, called, isUnkept } = window.sentence;
    return { topics: wants.topics, called, isUnkept };
  });
const kept = (page: Page) => page.evaluate((key) => localStorage.getItem(key), KEY);

test('it stands there again when the page is loaded anew', async ({ page }) => {
  await change(page, { wants: about('releases') });
  await change(page, { called: 'morn' });
  await open(page);
  expect(await seen(page)).toEqual({ topics: ['releases'], called: 'morn', isUnkept: false });
});

test('without any word there is none', async ({ page }) => {
  await change(page, { wants: about('releases'), called: 'morn' });
  await change(page, { wants: NOTHING });
  expect(await seen(page)).toEqual({ topics: [], called: '', isUnkept: false });
  expect(await kept(page)).toBe(null);
});

test('what she did last stands in both tabs, and what has become a feed in neither', async ({
  page,
  second,
}) => {
  await change(page, { wants: about('releases') });
  await expect.poll(async () => (await seen(second)).topics).toEqual(['releases']);
  await change(second, { called: 'morning' });
  await expect.poll(async () => (await seen(page)).called).toBe('morning');
  await became(second, { wants: about('releases'), called: 'morning' });
  await expect.poll(async () => (await seen(page)).topics).toEqual([]);
});

for (const { what, later, told } of [
  { what: 'another word', later: { wants: about('releases', 'pricing') }, told: 'pricing' },
  { what: 'another name', later: { called: 'evening' }, told: 'evening' },
])
  test(`it becomes a feed when she has gone on with ${what} in another tab: hers stays`, async ({
    page,
    second,
  }) => {
    const feed = { wants: about('releases'), called: 'morning' };
    await change(page, feed);
    await expect.poll(async () => (await seen(second)).called).toBe('morning');
    await change(second, later);
    // What another tab writes reaches this one a moment later. Until then it reads the earlier
    // sentence.
    await expect.poll(() => kept(page)).toContain(told);
    await became(page, feed);
    const { wants, called } = { ...feed, ...later };
    const stays = { topics: wants.topics, called, isUnkept: false };
    expect(await seen(page)).toEqual(stays);
    expect(await seen(second)).toEqual(stays);
  });

test('it becomes a feed before this tab has heard of the later one: that one stands there', async ({
  page,
}) => {
  const feed = { wants: about('releases'), called: 'morning' };
  await change(page, feed);
  await page.evaluate(
    ([key, feed, wants]) => {
      localStorage.setItem(key, JSON.stringify({ ...feed, wants, from: wants }));
      window.sentence.became(feed);
    },
    [KEY, feed, about('pricing')] as const,
  );
  expect(await seen(page)).toMatchObject({ topics: ['pricing'], called: 'morning' });
});

test('a tab that comes back without the focus shows what the browser holds', async ({ page }) => {
  await page.evaluate(
    ([key, wants]) => {
      localStorage.setItem(key, JSON.stringify({ wants, called: '', from: wants }));
      document.dispatchEvent(new Event('visibilitychange'));
    },
    [KEY, about('releases')] as const,
  );
  expect(await seen(page)).toMatchObject({ topics: ['releases'] });
});

test('a tab that has heard nothing writes nothing over the later one', async ({ page }) => {
  await page.evaluate(
    ([key, wants]) => {
      window.sentence.change({ wants });
      // Written behind its back: a tab hears nothing of what it writes itself.
      const later = { wants: { ...wants, topics: ['pricing'] }, called: '', from: wants };
      localStorage.setItem(key, JSON.stringify(later));
      window.sentence.change({ called: 'morning' });
    },
    [KEY, about('releases')] as const,
  );
  expect(await seen(page)).toMatchObject({ topics: ['pricing'], called: 'morning' });
});

test('no room in the browser: it stands in this tab, and what another one keeps stays there', async ({
  page,
  second,
}) => {
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new Error('full');
    };
  });
  const feed = { wants: about('releases'), called: 'morning' };
  await change(page, feed);
  await change(second, { wants: about('pricing') });
  await expect.poll(() => kept(page)).toContain('pricing');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  expect(await seen(page)).toEqual({ topics: ['releases'], called: 'morning', isUnkept: true });
  await became(page, feed);
  expect(await seen(second)).toMatchObject({ topics: ['pricing'] });
  expect(await kept(page)).toContain('pricing');
});

test('her words are the same object until they are others', async ({ page }) => {
  await change(page, { wants: about('releases') });
  const areSame = await page.evaluate(() => {
    const { sentence } = window;
    const { wants } = sentence;
    sentence.change({ called: 'm' });
    sentence.change({ called: 'mo' });
    window.dispatchEvent(new Event('focus'));
    return sentence.wants === wants;
  });
  expect(areSame).toBe(true);
});

test('after signing out nothing is left behind', async ({ page }) => {
  await change(page, { wants: about('releases') });
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) localStorage.removeItem(key);
    window.sentence.change({ called: 'morning' });
  });
  expect(await kept(page)).toBe(null);
});

const startFrom = (page: Page, ...topics: string[]) =>
  page.evaluate((wants) => window.sentence.startFrom(() => wants), about(...topics));

test('at what she follows it is begun once it says something else, and no longer once it says the same', async ({
  page,
}) => {
  await startFrom(page, 'releases', 'pricing');
  expect(await seen(page)).toMatchObject({ topics: ['releases', 'pricing'] });
  expect(await kept(page)).toBe(null);
  await change(page, { wants: about('releases') });
  expect(await kept(page)).toContain('releases');
  // In another order it is the same.
  await change(page, { wants: about('pricing', 'releases') });
  expect(await kept(page)).toBe(null);
  // Each in its old place.
  expect(await seen(page)).toMatchObject({ topics: ['releases', 'pricing'] });
});

const from = (page: Page) => page.evaluate(() => window.sentence.from.topics);

test('it keeps what it began with, whatever she follows since', async ({ page }) => {
  await startFrom(page, 'releases', 'pricing');
  await change(page, { wants: about('releases') });
  await open(page);
  await startFrom(page, 'releases', 'pricing', 'refunds');
  expect(await seen(page)).toMatchObject({ topics: ['releases'] });
  expect(await from(page)).toEqual(['releases', 'pricing']);
  // All that she did is undone, so there is none.
  await change(page, { wants: about('releases', 'pricing') });
  expect(await kept(page)).toBe(null);
  expect(await seen(page)).toMatchObject({ topics: ['releases', 'pricing', 'refunds'] });
});

test('emptied, it still knows what it began with', async ({ page }) => {
  await startFrom(page, 'releases', 'pricing');
  await change(page, { wants: NOTHING });
  await change(page, { wants: about('refunds') });
  expect(await from(page)).toEqual(['releases', 'pricing']);
});

test('put together again where a new one would begin with nothing, it stays', async ({ page }) => {
  await startFrom(page, 'releases', 'pricing');
  await change(page, { wants: about('releases') });
  await startFrom(page);
  await change(page, { wants: about('releases', 'pricing') });
  expect(await seen(page)).toMatchObject({ topics: ['releases', 'pricing'] });
});

test('with a name typed it is begun, though it says the same', async ({ page }) => {
  await startFrom(page, 'releases');
  await change(page, { called: 'morn' });
  expect(await kept(page)).toContain('morn');
  await change(page, { called: '' });
  expect(await kept(page)).toBe(null);
});

test('without the last word it is empty, and does not say again what she follows', async ({
  page,
}) => {
  await startFrom(page, 'releases');
  await change(page, { wants: NOTHING });
  expect(await seen(page)).toMatchObject({ topics: [] });
});

test('what she has begun stands there again, whatever she follows by now', async ({ page }) => {
  await change(page, { wants: about('refunds') });
  await open(page);
  await startFrom(page, 'releases');
  expect(await seen(page)).toMatchObject({ topics: ['refunds'] });
  // She follows by now just what she had begun.
  await startFrom(page, 'refunds');
  expect(await kept(page)).toBe(null);
});

test('made or turned back in another tab: here it says again what she follows', async ({
  page,
  second,
}) => {
  await startFrom(page, 'releases');
  await startFrom(second, 'releases');
  await change(page, { wants: about('releases', 'pricing') });
  await expect.poll(async () => (await seen(second)).topics).toEqual(['releases', 'pricing']);
  await change(page, { wants: about('releases') });
  await expect.poll(async () => (await seen(second)).topics).toEqual(['releases']);
});
