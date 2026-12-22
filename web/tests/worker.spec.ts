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

test('a reading that never ends shows its source, colours that never end stay away, and the post behind is drawn', async ({
  page,
}) => {
  await page.route('**/worker-*.js', async (route) => {
    const response = await route.fetch();
    const stuck = `
      addEventListener('message', ({ data }) => { while (data.body === 'stuck'); });
      const send = postMessage;
      postMessage = (answer) => {
        while (JSON.stringify(answer).includes('"coloured"'));
        send(answer);
      };`;
    await route.fulfill({ response, body: `${stuck}\n${await response.text()}` });
  });
  await page.goto('/');
  const posts = [
    { ...show('stuck'), body: 'stuck' },
    { ...show('colours'), body: '**noon**\n\n```js\nconst late = 1;\n```' },
    show('behind'),
  ];
  await page.evaluate((posts) => window.showPosts(posts), posts);
  // Meanwhile nothing of a text is drawn: many long sources at once would freeze the page.
  await expect(page.getByRole('article', { name: 'behind' })).toBeEmpty();
  const post = (name: string) => page.getByRole('article', { name });
  await expect(post('stuck').getByText('This post could not be drawn.')).toBeVisible({
    timeout: 20_000,
  });
  await expect(post('stuck').locator('.source')).toHaveText('stuck');
  await expect(post('colours').locator('strong')).toHaveText('noon', { timeout: 20_000 });
  await expect(post('behind').locator('strong')).toHaveText('noon');
});
