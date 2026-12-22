import { expect, test } from '@playwright/test';

// These break the worker on purpose, and a browser reports that on its console.
const BODY = 'The export runs at **noon**.';
const show = (id: string) => ({ id, body: BODY, mentions: [] });

for (const [name, response] of Object.entries({
  'is not there': { status: 404, body: 'gone' },
  'throws at its start': { contentType: 'text/javascript', body: 'throw new Error("broken")' },
})) {
  test(`the worker's file ${name}: the source, and the next post tries again`, async ({ page }) => {
    await page.route('**/worker-*.js', (route) => route.fulfill(response));
    await page.goto('/page/');
    await page.evaluate((post) => window.showPosts([post]), show('first'));
    const first = page.getByRole('article', { name: 'first' });
    await expect(first.getByText('This post could not be drawn.')).toBeVisible();
    await expect(first.getByText(BODY)).toBeVisible();

    await page.unroute('**/worker-*.js');
    await page.evaluate((post) => window.showPosts([post]), show('second'));
    await expect(page.getByRole('article', { name: 'second' }).locator('strong')).toHaveText(
      'noon',
    );
  });
}

test("the worker's file never arrives: the source is there", async ({ page }) => {
  await page.route('**/worker-*.js', () => undefined);
  await page.goto('/page/');
  await page.evaluate((post) => window.showPosts([post]), show('first'));
  await expect(page.getByText(BODY)).toBeVisible();
});
