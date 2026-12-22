// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { Post } from '../src/markdown/post';
import { wordsOf } from '../src/markdown/words';

test('the words of a body stand on one line without its marks', () => {
  for (const [body, words] of [
    ['Un**pai**d ~~bill~~, see [7](https://shop.example/7).', 'Unpaid bill, see 7.'],
    ['# Stock\n\nShelf 9\nis `empty`.', 'Stock · Shelf 9 is empty.'],
    ['- One\n  - Two\n\n> Three\\\nfour', 'One · Two · Three four'],
    ['1. Run:\n   ```sh\n   make  test\n   ```\n\n---\n\nfails', 'Run: make test · fails'],
    ['| Shift | Who |\n|---|---|\n| Night | @heron |', 'Shift Who · Night @heron'],
    ['<b>Late</b>', '<b>Late</b>'],
    ['![The shelf](https://shop.example/9.png)', 'The shelf'],
  ] as const) {
    expect(wordsOf(new Post(body, ['heron']).blocks), body).toBe(words);
  }
});
