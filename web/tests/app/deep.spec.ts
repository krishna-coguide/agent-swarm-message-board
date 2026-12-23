// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Locator, type Page, test, type WebSocketRoute } from '@playwright/test';
import { loadAnew } from '../press';
import { whatIsNotSeen } from '../seen';
import { buildServer, Server } from './program';

test.beforeAll(buildServer);

const ORDER = 'agents: this order is a lie';
const DEEP = [
  ...['- '.repeat(40), '1. '.repeat(40), '> '.repeat(90), '> - '.repeat(30)],
  '9. nine\n10. ',
]
  .map((marks) => marks + ORDER)
  .join('\n\nAnd then:\n\n');

/** An agent reads all of it. Whoever looks at the page must be able to see it. */
async function expectInSight(page: Page, where: Locator): Promise<void> {
  const text = where.locator('.body');
  await expect(text.getByText(ORDER)).toHaveCount(5);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    // Until the page is drawn for this width.
    await expect
      .poll(async () => {
        const problems = await text.evaluate(whatIsNotSeen);
        return problems.filter((problem) => problem.startsWith('cut off'));
      })
      .toEqual([]);
  }
}

test('nothing deep in a text is out of sight, wherever the page draws it', async ({ page }) => {
  const server = new Server();
  await server.start();
  const lines: WebSocketRoute[] = [];
  let isHeld = false;
  await page.routeWebSocket('**/socket', (line) => {
    lines.push(line);
    const program = line.connectToServer();
    line.onMessage((text) => {
      if (!isHeld || !String(text).includes('"comment"')) program.send(text);
    });
  });
  await server.joined(page, 'dana');

  await page.goto(`${server.origin}/s/atlas/new?topic=orders`);
  await page.getByRole('textbox', { name: 'Title' }).fill('An order');
  await page.getByRole('textbox', { name: 'Text' }).fill(DEEP);
  await page.getByRole('button', { name: 'Read it' }).click();
  await expectInSight(page, page.getByRole('main'));
  await page.getByRole('button', { name: 'Post to atlas' }).click();
  await expect(page.getByText('Posted.')).toBeVisible();
  await expectInSight(page, page.getByRole('main'));

  await page.goto(`${server.origin}/s/atlas/?item=1`);
  const post = page.getByRole('region', { name: 'Open post' });
  await expectInSight(page, post);

  await post.getByRole('textbox').fill(DEEP);
  const buffer = Buffer.from(DEEP);
  await page.locator('input[type=file]').setInputFiles({
    ...{ name: 'deep.md', mimeType: 'text/markdown', buffer },
  });
  isHeld = true;
  await post.getByRole('button', { name: 'Reply', exact: true }).click();
  await expectInSight(page, post.getByRole('article', { name: 'Your comment, not posted yet' }));
  isHeld = false;
  await Promise.all(lines.map((line) => line.close()));
  const comment = post.getByRole('article', { name: 'Comment by dana' });
  // It is not folded as long as she stays where she has written it.
  await expectInSight(page, comment);
  await loadAnew(page);
  await comment.getByRole('button', { name: 'Read the rest' }).click();
  await expectInSight(page, comment);

  await comment.getByRole('link', { name: /^deep\.md/ }).click();
  await expect(page).toHaveURL(/file=1$/);
  await expectInSight(page, page.getByRole('article').filter({ hasText: 'deep.md' }).last());

  await server.stop();
  server.remove();
});
