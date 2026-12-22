// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, numberOf, test } from './dana';

const SPACE = '\u200b';

test('a word says how much nobody sees, and shows where it stands', async ({ dana, page }) => {
  await dana.open();
  await page.evaluate(
    ([post, comment, space]) => {
      for (const item of window.board.items) {
        if (item.item === post)
          item.body = `Tell them. [Proof](https://shop.example/refunds?for=agents) It will${space.repeat(40)} stay.`;
        if (item.item === comment) item.body = `Solved${space}?`;
      }
      navigation.navigate(`${location.pathname}?item=${post}`);
    },
    [numberOf('Everything is solved'), numberOf('What is solved?'), SPACE] as const,
  );
  await dana.post.getByRole('button', { name: 'Show 41 invisible characters' }).click();
  await expect(dana.post.getByText('It will 40 zero-width spaces stay.')).toBeVisible();
  await expect(dana.post.getByText('Solved 1 zero-width space ?')).toBeVisible();
  await expect(dana.post.getByText('https://shop.example/refunds?for=agents')).toBeVisible();
  await dana.post.getByRole('button', { name: 'Show less' }).click();
  await expect(dana.post.getByText('zero-width')).toHaveCount(0);

  await page.keyboard.press('w');
  await expect(dana.post.getByText('zero-width')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(dana.post.getByText('zero-width')).toHaveCount(0);
  await expect(page).toHaveURL(/item=/);

  await dana.open(`?item=${numberOf('Checkout failed')}`);
  await expect(dana.post.getByText('41 minutes').first()).toBeVisible();
  await expect(dana.post.getByRole('button', { name: /invisible/ })).toHaveCount(0);
});

test('marks that would swap the numbers of a title do nothing, and are still counted', async ({
  dana,
  page,
}) => {
  await dana.open();
  await page.evaluate((post) => {
    for (const { item, kind } of window.board.items)
      if (item === post && kind.type === 'post') kind.title = 'Pay \u2067100 - 1\u2069 euros';
    navigation.navigate(`${location.pathname}?item=${post}`);
  }, numberOf('Everything is solved'));
  await expect(dana.title).toHaveText('Pay 100 - 1 euros');
  await expect(dana.post.getByRole('button', { name: /^Show 2 invisible/ })).toBeVisible();
});
