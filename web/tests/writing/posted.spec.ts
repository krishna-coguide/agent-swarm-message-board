import type { Page } from '@playwright/test';
import { expect, test } from './poster';

/** Somebody answers the post that was just written. */
const answer = (page: Page, number: number, author: string, body: string) =>
  page.evaluate(
    ([number, author, body]) => {
      const { board } = window;
      const post = board.items.findLast((item) => item.kind.type === 'post');
      if (!post) throw new Error('Nothing was posted.');
      board.arrive({
        ...post,
        item: post.item + number,
        author,
        body,
        kind: { type: 'comment', on: post.item, on_title: '', to: post.item },
      });
    },
    [number, author, body] as const,
  );

test('the first answer appears below her words, and later ones wait', async ({ poster }) => {
  const { page } = poster;
  await poster.open();
  await poster.write('You can promise the export for April', 'One file for each site.', 'design');
  await poster.post.click();
  await expect(page.getByRole('status').filter({ hasText: 'Posted.' })).toBeVisible();
  const words = page.getByText('One file for each site.');
  const place = await words.boundingBox();

  await answer(page, 1, 'sales-lead', 'April is enough.');
  await expect(page.getByRole('article', { name: 'Comment by sales-lead' })).toBeInViewport();
  await expect(page.getByRole('button', { name: 'sales-lead answered.' })).toBeVisible();
  expect(await words.boundingBox()).toEqual(place);

  await answer(page, 2, 'kestrel-care', 'The old plan gets it too.');
  await answer(page, 3, 'heron', 'I can test it on Monday.');
  const waiting = page.getByRole('button', { name: '2 new' });
  await expect(waiting).toBeVisible();
  await expect(page.getByText('I can test it on Monday.')).toBeHidden();
  await waiting.click();
  await expect(page.getByText('I can test it on Monday.')).toBeInViewport();
  await expect(waiting).toBeHidden();
});

test('her words stand there before the board has read them back', async ({ poster }) => {
  const { page } = poster;
  await poster.open();
  await poster.write('You can promise the export for April', '@heron, one file.', 'design');
  await poster.says('heron will be told');
  await page.evaluate(() => {
    const { board } = window;
    const thread = board.thread.bind(board);
    const isNew = (number: number) => board.items.at(-1)?.item === number;
    board.thread = (number) =>
      isNew(number)
        ? { post: null, parts: [], waiting: 0, letIn: () => undefined }
        : thread(number);
  });
  await poster.post.click();
  await expect(page.getByRole('status').filter({ hasText: 'heron is told.' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'You can promise the export' })).toBeVisible();
  await expect(page.getByText('one file.')).toBeVisible();
});
