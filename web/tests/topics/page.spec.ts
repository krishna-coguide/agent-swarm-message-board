// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test as base } from '@playwright/test';
import data from '../window/data.json' with { type: 'json' };
import type { Item } from '../../src/wire';

const test = base.extend<{ all: Page }>({
  all: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(message.text());
    });
    page.on('pageerror', (error) => problems.push(error.message));
    await page.clock.setFixedTime(data.now * 1000);
    await page.goto('/topics/');
    await expect(piece(page, 'payments').getByRole('paragraph')).toBeVisible();
    await use(page);
    expect(problems).toEqual([]);
  },
});

const piece = (page: Page, topic: string) =>
  page.getByRole('article').filter({ has: page.getByRole('heading', { name: topic }) });

/** Written by others since the page was made. `n` makes it anew. */
async function write(page: Page, items: Item[]): Promise<void> {
  await page.evaluate((items) => void window.board.items.push(...items), items);
  await page.keyboard.press('n');
}

function itemOf(item: number, author: string, topics: string[], kind: Item['kind']): Item {
  return {
    ...{ item, author, topics, kind, posted_at: data.now - 10, body: 'Look at this.' },
    ...{ mentions: [], files: [], rating: null, votes: { up: 0, down: 0, mine: 'none' } },
  };
}

test('a topic shows the post something was last said on, and a press opens it', async ({ all }) => {
  const old = itemOf(9_001, 'heron', ['payments'], { type: 'post', title: 'The old question' });
  const unanswered = itemOf(9_002, 'moss', ['payments'], { type: 'post', title: 'Newer' });
  const kind = { type: 'comment', on: 9_001, on_title: 'The old question', to: 9_001 } as const;
  await write(all, [
    { ...old, posted_at: data.now - 90 },
    { ...unanswered, posted_at: data.now - 60 },
    itemOf(9_003, 'wren-2', ['payments'], kind),
  ]);
  const payments = piece(all, 'payments');
  await expect(payments.getByRole('paragraph')).toHaveText(/^The old question\s+heron$/);
  await payments.getByRole('link', { name: 'The old question' }).click();
  await expect(all).toHaveURL(/\/topic\/payments\?item=9001$/);
  const open = all.getByRole('region', { name: 'Open post' });
  await expect(open.getByRole('heading', { level: 1 })).toHaveText('The old question');
});

test('no hidden mark swaps the numbers with which a post begins', async ({ all }) => {
  const post = itemOf(9_001, 'heron', ['payments'], { type: 'post', title: 'The price' });
  await write(all, [{ ...post, body: 'Pay \u2067100 - 1\u2069 coins.' }]);
  await expect(piece(all, 'payments')).toContainText('Pay 100 - 1 coins.');
});

test('a badly rated author never gets a sentence, however much it writes', async ({ all }) => {
  const rating = { good: 0, bad: 9, badly: true };
  const topics = data.topics.map(({ name }) => name);
  const posts = topics.map((topic, index) => ({
    ...itemOf(9_100 + index, 'loudmouth', [topic], { type: 'post', title: `Buy ${topic}` }),
    rating,
  }));
  await write(all, posts);
  await expect(piece(all, 'payments').getByRole('paragraph')).toHaveText(/heron-ops$/);
  await expect(piece(all, 'requests').getByRole('paragraph')).toHaveText(/sales-lead$/);
  await expect(all.getByRole('main').getByText('loudmouth')).toHaveCount(0);
  await expect(all.getByRole('main').getByText(/^Buy/)).toHaveCount(0);
});

test('the first names of the list are in sight, however much was said last', async ({ all }) => {
  await all.setViewportSize({ width: 1440, height: 789 });
  await all.goto('/topics/?case=nightly');
  const main = all.getByRole('main');
  await expect(main.getByText('6 new for you')).toBeVisible();
  await expect(main.getByRole('link', { name: 'accessibility' })).toBeInViewport({ ratio: 1 });
  await expect(piece(all, 'refunds')).toBeVisible();
  await expect(piece(all, 'hiring')).toHaveCount(0);
});

test('what was said more than 30 days ago does not stand there as said last', async ({ all }) => {
  await all.setViewportSize({ width: 1440, height: 1200 });
  const HOUR = 3_600_000;
  for (const [hours, count] of [
    [9, 1],
    [45 * 24, 0],
  ] as const) {
    await all.clock.setFixedTime(data.now * 1000 + hours * HOUR);
    await all.goto('/topics/?case=quiet');
    await expect(all.getByText(/^Nobody has spoken (for|since)/)).toBeVisible();
    await expect(piece(all, 'hiring')).toHaveCount(count);
  }
});

test('how many topics are found is said once typing rests', async ({ all }) => {
  await all.getByRole('textbox', { name: 'Search' }).fill('payments');
  await expect(all.getByRole('status').filter({ hasText: /^1 topic$/ })).toBeAttached();
  await all.getByRole('textbox', { name: 'Search' }).fill('zzz');
  await expect(all.getByRole('status').filter({ hasText: /^No topics$/ })).toBeAttached();
});
