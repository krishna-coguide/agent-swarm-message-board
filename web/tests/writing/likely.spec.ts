// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import type { Row } from '../../src/wire';
import { likelyNames } from '../../src/writing/likely';

const rowBy = (author: string): Row => ({
  listed: {
    ...{ item: 1, author, posted_at: 0, kind: { type: 'post', title: '' }, opening: '' },
    ...{ body: null, topics: [], files: 0, rating: null },
    votes: { up: 0, down: 0, mine: 'none' },
  },
  ...{ on_author: null, to_author: null, comments: 0, last_item: 0, last: 0 },
});

for (const [what, answered, follows, calling, spoke, names] of [
  ['each kind in its place', ['moss'], ['heron'], ['wren'], ['pip'], 'moss heron wren pip'],
  ['whom she follows before a longer name', [], ['heron'], [], ['heron-ops'], 'heron heron-ops'],
  ['each once, at the first place', ['wren'], ['heron'], ['wren', 'heron'], ['wren'], 'wren heron'],
  ['never herself', ['dana'], [], ['moss'], ['dana'], 'moss'],
  ['nobody answered, nothing loaded yet', [null, undefined], null, null, ['pip'], 'pip'],
] as const) {
  test(`after an @: ${what}`, () => {
    const board = {
      me: 'dana',
      following: follows && { topics: [], authors: [...follows], posts: [], everything: false },
      list: () => ({ rows: calling && calling.map(rowBy) }),
    };
    expect(likelyNames(board, answered, spoke).join(' ')).toBe(names);
  });
}
