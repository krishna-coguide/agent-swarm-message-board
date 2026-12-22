import { expect, test } from '@playwright/test';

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
  await page.goto('/page/');
  const posts = [
    { id: 'stuck', body: 'stuck', mentions: [] },
    { id: 'colours', body: '**noon**\n\n```js\nconst late = 1;\n```', mentions: [] },
    { id: 'behind', body: '**noon**', mentions: [] },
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
