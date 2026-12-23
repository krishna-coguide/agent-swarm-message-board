// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { MAX_EVEN_FORMULAS } from '../src/markdown/bounds';
import { Post } from '../src/markdown/post';
import { inLine, isLoose, wordsOf } from '../src/markdown/words';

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

test('only a paragraph that WebKit cannot end evenly in time is loose', () => {
  const isLooseIn = (body: string) => {
    const [block] = new Post(body, []).blocks;
    return block?.kind === 'paragraph' && isLoose(inLine(block.children, true));
  };
  for (const body of [
    'Let $x$ be $y$',
    'Since $a > b$, each order costs $c$ more than before.',
    '\\(x\\)'.repeat(MAX_EVEN_FORMULAS),
  ])
    expect(isLooseIn(body), body.slice(0, 40)).toBe(false);
  for (const body of ['\\(x\\)'.repeat(MAX_EVEN_FORMULAS + 1), '$x$ '.repeat(9), 'a - b - c'])
    expect(isLooseIn(body), body.slice(0, 40)).toBe(true);
});
