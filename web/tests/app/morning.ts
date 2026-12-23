// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test as base } from '@playwright/test';
import { NOTHING } from '../../src/feeds/parts';
import type { Follows } from '../../src/wire';
import { NOW, Server } from '../board/server';

export const about = (topics: string[], authors: string[] = []): Follows => ({
  ...NOTHING,
  topics,
  authors,
});
export const MORNING = '/s/atlas/feed/morning';
export const KEY = 'of/atlas/dana/opened/subscription/morning';

/** Yesterday she had read as far as the second one. */
export const test = base.extend<{ server: Server }>({
  server: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      const server = new Server();
      server.store('heron', null, 'Old release', ['releases']);
      server.store('kestrel', null, 'Old one of hers', ['other']);
      server.feeds.set('morning', about(['releases']));
      await page.addInitScript(
        (mark) => {
          const key = 'of/atlas/dana/opened/subscription/morning';
          if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(mark));
        },
        {
          item: 2,
          posted_at: server.items[1]?.posted_at,
          looked: NOW - 24 * 3_600_000,
        },
      );
      server.store('heron', null, 'New release', ['releases']);
      server.store('kestrel', null, 'New one of hers', ['other']);
      await server.open(page);
      await use(server);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

export const place = (page: Page) => page.getByRole('region', { name: 'morning', exact: true });
export const rows = (page: Page) => place(page).locator('.rows a');
export const heading = (page: Page) => page.getByRole('heading', { name: 'morning', exact: true });
export const sentence = (page: Page) => page.getByRole('button', { name: /^Tell me about/ });

/** She comes back to the tab, and the page has heard what has become of her feeds. */
export async function hearFeeds(page: Page, server: Server): Promise<void> {
  const asked = () => server.calls.filter(({ type }) => type === 'subscriptions').length;
  const before = asked();
  const isHeard = () => asked() > before + 1;
  const comeBack = async () => {
    // One time more would leave a question on its way.
    if (!isHeard())
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    return isHeard();
  };
  // As long as one question is on its way the page asks no second one: with that it has the answer.
  await expect.poll(comeBack).toBe(true);
}
