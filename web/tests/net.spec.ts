// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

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

test('a reading that fails is done once more, and then the source is shown', async ({ page }) => {
  await page.route('**/worker-*.js', async (route) => {
    const response = await route.fetch();
    const failing = `
      const send = postMessage;
      let fails = 1;
      postMessage = (answer) => {
        const text = JSON.stringify(answer);
        if (text.includes('always') || (text.includes('once') && fails--)) throw new Error();
        send(answer);
      };`;
    await route.fulfill({ response, body: `${failing}\n${await response.text()}` });
  });
  await page.goto('/page/');
  const posts = ['**once**', '**always**'].map((body) => ({ id: body, body, mentions: [] }));
  await page.evaluate((posts) => window.showPosts(posts), posts);
  await expect(page.locator('.source')).toHaveText('**always**');
  await expect(page.locator('strong')).toHaveText('once');
});

test('a post is drawn also if the computer slept while it was read', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    const { postMessage } = Worker.prototype;
    Worker.prototype.postMessage = function (this: Worker, question: { body: string }) {
      const ask = () => postMessage.call(this, question);
      if (question.body === '**asleep**') addEventListener('wakes', ask, { once: true });
      else ask();
    };
  });
  await page.goto('/page/');
  const posts = ['**awake**', '**asleep**'].map((body) => ({ id: body, body, mentions: [] }));
  await page.evaluate((posts) => window.showPosts(posts), posts);
  await expect(page.locator('strong')).toHaveText(['awake']);
  await page.clock.fastForward(60_000);
  await page.evaluate(() => dispatchEvent(new Event('wakes')));
  await expect(page.locator('strong')).toHaveText(['awake', 'asleep']);
});
