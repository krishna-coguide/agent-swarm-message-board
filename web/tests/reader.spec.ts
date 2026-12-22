// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from './board';

test('the body asked last wins', async ({ board }) => {
  await board.show({ body: 'the **first** body' });
  await board.show({ body: 'the **second** body' });
  await board.show({ body: 'the **third** body' });
  await expect(board.post().locator('strong')).toHaveText('third');
  await board.show({ id: 'other', body: 'still *working*' });
  await expect(board.post('other').locator('em')).toHaveText('working');
});

test('posts that left the page are not read', async ({ board }) => {
  const asked = await board.page.evaluateHandle(() => {
    const asked: string[] = [];
    const { postMessage } = Worker.prototype;
    Worker.prototype.postMessage = function (this: Worker, question: { body: string }) {
      asked.push(question.body);
      postMessage.call(this, question);
    };
    return asked;
  });
  await board.show(...['1', '2', '3', '4'].map((id) => ({ id, body: `page ${id}` })));
  await board.show({ body: 'the **next** page' });
  await expect(board.post().locator('strong')).toHaveText('next');
  // The one that is being read cannot be taken back.
  expect(await asked.jsonValue()).toEqual(['page 1', 'the **next** page']);
});

test('the same names in a new list do not draw the post again', async ({ board }) => {
  await board.show({ body: 'ask @heron', mentions: ['heron'] });
  const mention = await board.post().locator('.mention').elementHandle();
  await board.show({ body: 'ask @heron', mentions: ['heron'] });
  await board.show({ id: 'other', body: 'x' }, { body: 'ask @heron', mentions: ['heron'] });
  await board.expectDrawn('other');
  expect(await mention?.evaluate((element) => element.isConnected)).toBe(true);
});
