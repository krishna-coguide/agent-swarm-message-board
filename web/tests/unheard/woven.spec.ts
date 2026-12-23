// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import type { PlacedRow } from '../../src/board/board';
import type { Stands } from '../../src/unheard/standing.svelte';
import { woven } from '../../src/unheard/woven';

const post = (swarm: string) => ({ board: { swarm }, row: { listed: { item: 7 } } }) as PlacedRow;
/** `b-` is one of an earlier day. */
const silent = (name: string) =>
  ({ swarm: name.replace('-', ''), isOld: name.endsWith('-') }) as Stands;

test('a swarm that nobody hears stands at its place, and first of all once the quiet ones come first', () => {
  const cases: [posts: string, further: number, unheard: string, order: string][] = [
    ['a c e', 0, 'b c', 'a b! c! c e'],
    ['', 0, 'b a', 'a! b!'],
    ['a c', 0, 'b- d', 'a c d! b!'],
    ['e a d b c', 0, 'f', 'a b c d e f!'],
    ['e a d b c', 1, 'b f', 'f! e a d b! b c'],
    // Those behind "1 more" stand there too.
    ['e a d b c f', 0, 'b f', 'e a d b! b c f! f'],
    ['e a d b c g', 0, 'h- f', 'f! e a d b c g h!'],
    ['e a d b c g', 0, 'b f', 'f! e a d b! b c g'],
  ];
  const all = (names: string) => names.split(' ').filter(Boolean);
  for (const [posts, further, unheard, order] of cases) {
    const rows = woven(all(posts).map(post), further, all(unheard).map(silent));
    const names = rows.map((one) => (one.unheard ? `${one.unheard.swarm}!` : one.row.board.swarm));
    expect(names.join(' '), `${posts} and ${unheard}`).toBe(order);
  }
});
