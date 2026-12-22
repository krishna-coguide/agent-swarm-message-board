// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { test as base, expect, type Locator, type Page } from '@playwright/test';

/** Somebody who writes in the field. */
class Writer {
  constructor(readonly page: Page) {}

  get field(): Locator {
    return this.page.getByRole('textbox', { name: 'Text' });
  }

  /** What is drawn under the letters of the field. */
  get copy(): Locator {
    return this.page.locator('.copy');
  }

  /** What would be sent. */
  text(): Promise<string> {
    return this.page.evaluate(() => window.writing.text);
  }

  async undo(): Promise<string> {
    await this.page.keyboard.press('Control+z');
    return this.text();
  }
}

/** Every test fails on a console error. */
export const test = base.extend<{ writer: Writer }>({
  writer: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(`console: ${message.text()}`);
    });
    page.on('pageerror', (error) => problems.push(`error: ${error.message}`));
    await page.goto('/writing/');
    const writer = new Writer(page);
    await writer.field.focus();
    await use(writer);
    expect(problems).toEqual([]);
  },
});

export { expect };
