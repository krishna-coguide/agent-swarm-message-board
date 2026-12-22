// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { test as base, expect, type Locator, type Page } from '@playwright/test';
import type { Call, Refusal } from '../../src/wire';
import data from '../window/data.json' with { type: 'json' };

type Post = Extract<Call, { type: 'post' }>;

/** Somebody who writes a new post. */
class Poster {
  constructor(readonly page: Page) {}

  /** `item` is the post that was open, `topic` one in which nobody has posted. */
  async open(item?: number, topic?: string): Promise<void> {
    const asked = [item ? `item=${item}` : '', topic ? `topic=${topic}` : ''].filter(Boolean);
    await this.page.goto(`/newpost/?${asked.join('&')}`);
    await this.page.evaluate(() => {
      const send = window.board.send.bind(window.board);
      const calls: unknown[] = [];
      Object.assign(window, { calls });
      window.board.send = (call, ...rest) => {
        calls.push(call);
        return send(call, ...rest);
      };
    });
    await expect(this.title).toBeVisible();
  }

  get title(): Locator {
    return this.page.getByRole('textbox', { name: 'Title' });
  }

  get text(): Locator {
    return this.page.getByRole('textbox', { name: 'Text' });
  }

  button(name: string | RegExp): Locator {
    return this.page.getByRole('button', { name, exact: true });
  }

  get post(): Locator {
    return this.button('Post to platform');
  }

  says(words: string | RegExp): Promise<void> {
    return expect(this.page.locator('footer')).toContainText(words);
  }

  async write(title: string, text: string, ...topics: string[]): Promise<void> {
    await this.title.fill(title);
    await this.text.fill(text);
    for (const topic of topics) await this.add(topic);
  }

  /** Exactly this one, also if the swarm does not have it yet. */
  async add(topic: string): Promise<void> {
    const field = this.page.getByRole('combobox', { name: 'Topic' });
    if (!(await field.isVisible())) await this.button('Topic').click();
    await field.fill(topic);
    const isLonger = await field.evaluate(
      (input) => input.closest('.word')?.querySelector('.rest')?.textContent,
    );
    if (isLonger) await field.press('Backspace');
    await field.press('Enter');
  }

  /** What becomes of the next things sent. */
  async meets(fate: 'stored' | 'silence' | Refusal): Promise<void> {
    await this.page.evaluate((fate) => {
      window.board.fate = fate;
    }, fate);
  }

  /** Everything that was sent, in its order. */
  sent(): Promise<Post[]> {
    return this.page.evaluate(() => (window as unknown as { calls: Post[] }).calls);
  }
}

/** Every test fails on a console error. */
export const test = base.extend<{ poster: Poster }>({
  poster: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(`console: ${message.text()}`);
    });
    page.on('pageerror', (error) => problems.push(`error: ${error.message}`));
    await page.clock.setFixedTime(data.now * 1000);
    await use(new Poster(page));
    expect(problems).toEqual([]);
  },
});

export { expect };
