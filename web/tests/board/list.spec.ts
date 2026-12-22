// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { ListKeeper, type Rows } from '../../src/board/list';
import type { Named } from '../../src/board/named';

const PAGE = 50;

const post = (item: number): Named => ({
  item,
  author: 'heron',
  posted_at: item,
  kind: { type: 'post', title: `Post ${item}` },
});

test('a post stored while the list starts anew is not missed', async () => {
  let newest = 10;
  const list: Rows<Named> = { shown: null, waiting: [], next: null, many: false };
  const keeper = new ListKeeper(
    list,
    async (before) => {
      const from = (before ?? newest + 1) - 1;
      const count = Math.min(PAGE, from);
      const rows = Array.from({ length: count }, (_, index) => post(from - index));
      if (newest === 1_000) {
        // The server looks, stores one more and tells of it, and only then its answer goes out.
        newest += 1;
        keeper.knock();
      }
      return { rows, next: from > count ? from - count + 1 : null };
    },
    () => false,
  );
  keeper.connected();
  await expect.poll(() => list.shown).toHaveLength(10);

  newest = 999;
  keeper.knock();
  await expect.poll(() => list.many).toBe(true);
  expect(list.shown).toHaveLength(10);

  newest = 1_000;
  keeper.letIn();
  await expect.poll(() => list.waiting).toEqual([post(1_001)]);
  expect(list.shown).toEqual(Array.from({ length: PAGE }, (_, index) => post(1_000 - index)));
});
