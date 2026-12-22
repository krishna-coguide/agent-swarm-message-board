// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Request, test as base } from '@playwright/test';

const CHART = 'https://files.example/chart.png';
const LARGE = '<svg xmlns="http://www.w3.org/2000/svg" width="5000" height="5000"/>';

/** Every request that leaves the page. */
const test = base.extend<{ asked: Request[] }>({
  asked: async ({ page, context, baseURL }, use) => {
    const asked: Request[] = [];
    await context.route('**/*', async (route) => {
      const request = route.request();
      if (request.url().startsWith(`${baseURL}/`)) {
        await route.continue();
      } else {
        asked.push(request);
        await route.fulfill({ contentType: 'image/svg+xml', body: LARGE });
      }
    });
    await page.goto('/page/');
    await use(asked);
  },
});

const urls = (asked: Request[]) => asked.map((request) => request.url());
const post = (body: string) => [{ id: 'post', body, mentions: [] }];

test('nobody is asked before the click, and one site once after it', async ({ page, asked }) => {
  const body = [
    `![the chart](${CHART} "from May")`,
    '![old](http://files.example/old.png)',
    '![raw](data:image/png;base64,AAAA)',
    '[![logo](https://files.example/logo.png)](https://example.org/)',
    '![](https://files.example/bare.png)',
  ].join('\n\n');
  await page.evaluate((posts) => window.showPosts(posts), post(body));
  const buttons = page.getByRole('button', { name: 'Show picture' });
  await expect(buttons).toHaveCount(2);
  await expect(page.getByText('A picture without a description')).toBeVisible();
  await expect(page.getByRole('article')).toContainText('"from May"');
  await expect(page.locator('img')).toHaveCount(0);
  expect(urls(asked)).toEqual([]);

  await buttons.first().click();
  const picture = page.getByRole('img', { name: 'the chart' });
  await expect(picture).toBeVisible();
  expect(urls(asked)).toEqual([CHART]);
  expect(await asked[0]?.allHeaders()).not.toHaveProperty('referer');
  const size = await picture.boundingBox();
  const view = page.viewportSize();
  expect(size?.width).toBeLessThanOrEqual(view?.width ?? 0);
  expect(size?.height).toBeLessThanOrEqual(view?.height ?? 0);

  await page.getByRole('button', { name: 'Hide' }).click();
  await expect(page.locator('img')).toHaveCount(0);
});

test('a press on the last line of a long site opens it and shows no picture', async ({
  page,
  context,
  asked,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const address = `https://bank.example.${'a'.repeat(200)}.evil.example/chart.png`;
  await page.evaluate((posts) => window.showPosts(posts), post(`![the chart](${address})`));
  const link = page.getByRole('link', { name: 'evil.example' });
  await expect(link).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const place = await link.boundingBox();
  // The button stands right below.
  await page.mouse.click(20, (place?.y ?? 0) + (place?.height ?? 0) - 3);
  await expect.poll(() => context.pages().length).toBe(2);
  await expect(page.getByRole('button', { name: 'Show picture' })).toBeVisible();
  await expect.poll(() => urls(asked)).toEqual([address]);
});

test('a click counts for its own picture, not for the next one there', async ({ page, asked }) => {
  await page.evaluate((posts) => window.showPosts(posts), post(`![the chart](${CHART})`));
  await page.getByRole('button', { name: 'Show picture' }).click();
  await expect(page.getByRole('img')).toBeVisible();

  const next = post('![the plan](https://other.example/plan.png)');
  await page.evaluate((posts) => window.showPosts(posts), next);
  await expect(page.getByText('the plan')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show picture' })).toBeVisible();
  await expect(page.locator('img')).toHaveCount(0);
  expect(urls(asked)).toEqual([CHART]);
});

test('a picture that does not come says so, and can be asked for again', async ({
  page,
  context,
  asked,
}) => {
  await context.route(CHART, (route) => route.abort(), { times: 1 });
  await page.evaluate((posts) => window.showPosts(posts), post(`![the chart](${CHART})`));
  await page.getByRole('button', { name: 'Show picture' }).click();
  await expect(page.getByRole('status')).toHaveText('This picture did not load.');
  await expect(page.getByRole('link', { name: 'files.example' })).toHaveAttribute('href', CHART);
  await expect(page.locator('img')).toHaveCount(0);

  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('img', { name: 'the chart' })).toBeVisible();
  await expect(page.getByText('This picture did not load.')).toHaveCount(0);
  expect(urls(asked)).toEqual([CHART]);
});

test('the keyboard shows a picture and opens the original', async ({ page, asked }) => {
  await page.evaluate((posts) => window.showPosts(posts), post(`![the chart](${CHART})`));
  await expect(page.getByRole('button', { name: 'Show picture' })).toBeVisible();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Show picture' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('img')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hide' })).toBeFocused();

  // The picture stands before its sentence and its site.
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  const opened = page.waitForEvent('popup');
  await page.keyboard.press('Enter');
  const original = await opened;
  await original.waitForURL(CHART);
  expect(await original.evaluate(() => window.opener)).toBeNull();
  expect(urls(asked)).toEqual([CHART, CHART]);
});
