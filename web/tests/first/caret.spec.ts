// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { later } from '../press';

// In all three browsers: where they put the caret of a field that gets the focus differs in them.
test('what she types in the topic takes the place of the hello', async ({ page }) => {
  const line = page.getByRole('textbox', { name: 'Say the first thing' });
  const topic = page.getByRole('textbox', { name: 'Topic' });
  await page.goto('/first/');
  for (const [way, typed, posted] of [
    ['Tab', 'shop', 'shop'],
    ['press', 'shop', 'shop'],
    ['Enter', '', 'hello'],
  ] as const) {
    await expect(line).toBeFocused();
    await page.keyboard.type('Good morning');
    // Held as by a hand: WebKit puts its caret when the button is let go.
    if (way === 'press') await topic.click({ delay: 100 });
    else await page.keyboard.press(way);
    await expect(topic).toBeFocused();
    await page.keyboard.type(typed);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Say more')).toBeVisible();
    expect(await page.evaluate(() => window.board.items.at(-1)?.topics)).toEqual([posted]);
    await page.reload();
  }
});

test('the first press into the topic marks it, and the next one puts the caret there', async ({
  page,
}) => {
  const line = page.getByRole('textbox', { name: 'Say the first thing' });
  const topic = page.getByRole('textbox', { name: 'Topic' });
  const marked = () =>
    topic.evaluate((field: HTMLTextAreaElement) => field.selectionEnd - field.selectionStart);
  await page.goto('/first/');
  await expect(line).toBeFocused();
  await page.keyboard.type('Good morning');
  await topic.click({ delay: 100 });
  await expect.poll(marked).toBe('hello'.length);
  await topic.click();
  await expect.poll(marked).toBe(0);
});

test('a double press on the button that sends leaves her in the line', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    window.start = { busy: { type: 'swarm', names: 2, recent_names: ['heron', 'dana'] } };
  });
  await page.goto('/first/');
  const line = page.getByRole('region', { name: 'First morning' }).getByRole('textbox').first();
  for (const name of ['Post', 'Reply']) {
    await expect(line).toBeFocused();
    // As long as the line: when the table makes room, its end passes under the pointer.
    await page.keyboard.type('First words of all of us here');
    await page.getByRole('button', { name, exact: true }).hover();
    await page.mouse.down();
    await page.mouse.up();
    await expect(line).toHaveValue('@heron, ');
    await page.mouse.down({ clickCount: 2 });
    await page.mouse.up({ clickCount: 2 });
    await page.keyboard.type('and on');
    await expect(line).toHaveValue('@heron, and on');
    await line.fill('@heron, ');
    await later(page);
  }
});
