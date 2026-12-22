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
    await page.goto('/');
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

test('a reading that never ends shows its source, and the post behind it is drawn', async ({
  page,
}) => {
  await page.route('**/worker-*.js', async (route) => {
    const response = await route.fetch();
    const stuck = "addEventListener('message', ({ data }) => { while (data.body === 'stuck'); });";
    await route.fulfill({ response, body: `${stuck}\n${await response.text()}` });
  });
  await page.goto('/');
  const stuck = { ...show('stuck'), body: 'stuck' };
  await page.evaluate((posts) => window.showPosts(posts), [stuck, show('behind')]);
  // Meanwhile nothing of a text is drawn: many long sources at once would freeze the page.
  await expect(page.getByRole('article', { name: 'behind' })).toBeEmpty();
  const first = page.getByRole('article', { name: 'stuck' });
  await expect(first.getByText('This post could not be drawn.')).toBeVisible({ timeout: 20_000 });
  await expect(first.locator('.source')).toHaveText('stuck');
  await expect(page.getByRole('article', { name: 'behind' }).locator('strong')).toHaveText('noon');
});
