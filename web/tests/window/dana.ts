// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { test as base, expect, type Locator, type Page } from '@playwright/test';
import data from './data.json' with { type: 'json' };

/** The number of the item whose title or text begins with these words. */
export function numberOf(beginning: string): number {
  const found = data.items.find(({ kind, body }) => (kind.title ?? body).startsWith(beginning));
  if (!found) throw new Error(`Nothing in data.json begins with "${beginning}".`);
  return found.item;
}

/** Somebody who has the window open. */
class Dana {
  constructor(readonly page: Page) {}

  /** `address` is what stands behind /window/. */
  async open(address = ''): Promise<void> {
    await this.page.goto(`/window/${address}`);
    await expect(this.list.getByRole('heading', { level: 1 })).toBeVisible();
  }

  /** From the open list. Drawing the page for the first time takes seconds on a slow machine, and
   * whoever asks for a whole conversation does not ask for that. */
  async goTo(item: number): Promise<void> {
    await this.page.evaluate((item) => void navigation.navigate(`/s/platform/?item=${item}`), item);
  }

  get list(): Locator {
    return this.page.locator('section.list');
  }

  get post(): Locator {
    return this.page.getByRole('region', { name: 'Open post' });
  }

  get title(): Locator {
    return this.post.getByRole('heading', { level: 1 });
  }

  /** The rows from top to bottom, each by its author. */
  authors(): Promise<string[]> {
    return this.list.locator('a[data-item] b').allTextContents();
  }

  link(name: RegExp): Locator {
    return this.page.getByRole('navigation', { name: 'Lists' }).getByRole('link', { name });
  }
}

/** Every test fails on a console error. */
export const test = base.extend<{ dana: Dana }>({
  dana: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(`console: ${message.text()}`);
    });
    page.on('pageerror', (error) => problems.push(`error: ${error.message}`));
    await page.clock.setFixedTime(data.now * 1000);
    // Whether a conversation is read in time is up to the test, not to the machine. This stops every
    // timer of 1,000 ms. Post has one, and that of Moving matters only with several swarms.
    await page.addInitScript((patience) => {
      const { setTimeout } = window;
      window.setTimeout = ((then: () => void, ms?: number) =>
        ms === patience && !window.isLate ? 0 : setTimeout(then, ms)) as typeof setTimeout;
    }, 1_000);
    await use(new Dana(page));
    expect(problems).toEqual([]);
  },
});

export { expect };
