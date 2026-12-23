// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Locator, type Page, test as base } from '@playwright/test';
import { layAnywhere } from './laid';
import { Server } from './server';

export const T = 1_797_000_000;

type Swarms = { platform: Server; support: Server };

export const test = base.extend<{ swarms: Swarms }>({
  swarms: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      // What Svelte warns of stands still or is made twice, and nobody sees it at once.
      page.on('console', (message) => {
        if (message.text().includes('svelte.dev/e/')) problems.push(message.text());
      });
      const swarms = { platform: new Server('platform'), support: new Server('support') };
      for (const server of Object.values(swarms)) await server.open(page);
      await layAnywhere(page);
      // Nobody is late because the machine is slow: time goes on only where a test lets it.
      await page.clock.install({ time: '2026-12-22T14:00:00Z' });
      await page.clock.pauseAt('2026-12-22T14:00:01Z');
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

/** A swarm gives out its own numbers, but the time is the same in all. */
export const post = (server: Server, author: string, title: string, at: number) =>
  server.store(author, null, title, undefined, at);

export const rows = (page: Page) => page.getByRole('list', { name: 'Posts' }).getByRole('listitem');
export const silent = (page: Page) =>
  page.getByRole('list', { name: 'Silent' }).getByRole('listitem');
export const posts = (page: Page) => rows(page).getByTestId('text');
export const feeds = ({ calls }: Server) => calls.filter(({ type }) => type === 'feed').length;
/** The page has noticed it, and is in again only after `letIn`. */
export async function cutOff(page: Page, server: Server): Promise<void> {
  await server.stayCut();
  await expect(silent(page)).toHaveText(/: unreached/);
}
/** A line that has broken, or a swarm that does not answer: the page has waited long enough. For
 * longer, step by step: a server has ten of these seconds to greet, and here they are over at once. */
export const waitOnce = (page: Page) => page.clock.runFor(1_000);
/** After `stayCut`. Time goes on until she is there: each try in vain has made the next pause longer. */
export async function letIn(page: Page, server: Server): Promise<void> {
  server.onHello = () => true;
  await expect(async () => {
    await waitOnce(page);
    await expect.poll(() => server.visitors, { timeout: 100 }).toBe(1);
  }).toPass();
}
export const press = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).click();

/** Every title that stood in the open post, also for a moment. */
export async function titlesFromNow(page: Page): Promise<() => Promise<string[]>> {
  const seen = await page.evaluateHandle(() => {
    const seen: (string | undefined)[] = [];
    const look = () => {
      const now = document.querySelector('section.post h1')?.textContent?.trim();
      if (seen.at(-1) !== now) seen.push(now);
    };
    look();
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true });
    return seen;
  });
  return () => seen.evaluate((titles) => titles.map((title) => title ?? 'nothing'));
}

/** Done once the page has heard of it, which is a little later. */
export const scrollTo = (box: Locator, top: number) =>
  box.evaluate(
    (box, top) =>
      new Promise((done) => {
        box.addEventListener('scroll', done, { once: true });
        box.scrollTo(0, top);
      }),
    top,
  );
