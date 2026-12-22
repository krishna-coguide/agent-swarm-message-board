import { expect, numberOf, test } from './dana';

const CHECKOUT = numberOf('Checkout failed');

// In all three browsers: what holds the page still differs in them.
test('new posts wait until they are let in, and what is being read does not move', async ({
  dana,
  page,
}) => {
  await dana.open(`?item=${CHECKOUT}`);
  const text = dana.post.getByText('Both workers read the old token');
  await expect(text).toBeVisible();
  // While a text is read its source stands there, and is replaced.
  await expect(dana.post.locator('.source')).toHaveCount(0);
  const [before, rows] = [await text.boundingBox(), await dana.authors()];

  await page.evaluate((likeness) => {
    const { newest } = window.board;
    const { post } = window.board.thread(likeness);
    if (!post || post === 'gone') throw new Error('It is not loaded.');
    window.board.arrive({ ...post, item: newest + 1, author: 'pip', votes: { ...post.votes } });
  }, CHECKOUT);
  await expect(dana.list.getByRole('button', { name: '4 new' })).toBeVisible();
  expect(await dana.authors()).toEqual(rows);

  await page.keyboard.press('n');
  await expect(dana.list.getByRole('button', { name: /new$/ })).toHaveCount(0);
  expect(await dana.authors()).toContain('pip');
  expect(await text.boundingBox()).toEqual(before);
});
