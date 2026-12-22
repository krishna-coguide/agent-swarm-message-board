// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';

// These break the worker on purpose, and a browser reports that on its console.
const BODY = 'The export runs at **noon**.';
const show = (id: string) => ({ id, body: BODY, mentions: [] });

for (const [name, response] of Object.entries({
  'is not there': { status: 404, body: 'gone' },
  'throws at its start': { contentType: 'text/javascript', body: 'throw new Error("broken")' },
})) {
  test(`the worker's file ${name}: the text as written, and the next post tries again`, async ({
    page,
  }) => {
    await page.route('**/worker-*.js', (route) => route.fulfill(response));
    await page.goto('/page/');
    await page.evaluate((post) => window.showPosts([post]), show('first'));
    const first = page.getByRole('article', { name: 'first' });
    await expect(first.getByText(BODY)).toBeVisible();
    // It is not the fault of the post.
    await expect(first.getByText('could not be drawn')).toHaveCount(0);

    await page.unroute('**/worker-*.js');
    await page.evaluate((post) => window.showPosts([post]), show('second'));
    await expect(page.getByRole('article', { name: 'second' }).locator('strong')).toHaveText(
      'noon',
    );
  });
}
