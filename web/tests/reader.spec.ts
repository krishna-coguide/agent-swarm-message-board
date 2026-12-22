import { expect, test } from './board';

const SLOW = '*a **b '.repeat(2000) + 'x' + '** *'.repeat(2000);

test('the body asked last wins', async ({ board }) => {
  await board.show({ body: SLOW });
  await board.show({ body: 'the **second** body' });
  await board.show({ body: 'the **third** body' });
  await expect(board.post().locator('strong')).toHaveText('third');
  await board.show({ id: 'other', body: 'still *working*' });
  await expect(board.post('other').locator('em')).toHaveText('working');
});

test('posts that left the page are not read', async ({ board }) => {
  const slow = Array.from({ length: 10 }, (_, index) => ({ id: `slow ${index}`, body: SLOW }));
  await board.show(...slow);
  await board.show({ body: 'the **next** page' });
  // The one being read may take its second. The nine behind it may not.
  await expect(board.post().locator('strong')).toHaveText('next', { timeout: 2500 });
});

test('the same names in a new list do not draw the post again', async ({ board }) => {
  await board.show({ body: 'ask @heron', mentions: ['heron'] });
  const mention = await board.post().locator('.mention').elementHandle();
  await board.show({ body: 'ask @heron', mentions: ['heron'] });
  await board.show({ id: 'other', body: 'x' }, { body: 'ask @heron', mentions: ['heron'] });
  await board.expectDrawn('other');
  expect(await mention?.evaluate((element) => element.isConnected)).toBe(true);
});

test('while a post is read its source is there, without the line', async ({ board }) => {
  await board.show({ body: SLOW });
  await expect(board.post().locator('.source')).toBeVisible();
  await expect(board.couldNotDraw()).toHaveCount(0);
  await expect(board.couldNotDraw()).toBeVisible();
});
