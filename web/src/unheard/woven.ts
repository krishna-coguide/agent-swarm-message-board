// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { PlacedRow } from '../board/board';
import type { Stands } from './standing.svelte';

/** So many rows stand in the order of the side. With more, the quiet swarms come first. */
const IN_ORDER = 5;

type Woven = { readonly key: string } & (
  | { readonly unheard: Stands; readonly row?: undefined }
  | { readonly row: PlacedRow; readonly unheard?: undefined }
);

/** What stands under "From each swarm": the posts, and why others are not heard. That stands at the place
 * of its swarm, right above what is loaded of it. With many posts it stands first of all, and from its second
 * day on last. `further`: posts that have no row yet. */
export function woven(
  rows: readonly PlacedRow[],
  further: number,
  unheard: readonly Stands[],
): Woven[] {
  const posts = rows.map((row) => ({
    swarm: row.board.swarm,
    key: `${row.board.swarm} ${row.row.listed.item}`,
    row,
  }));
  const all = unheard.map((one) => ({ swarm: one.swarm, key: one.swarm, unheard: one }));
  const old = all.filter((one) => one.unheard.isOld);
  const others = all.filter((one) => !one.unheard.isOld);
  const hasPost = ({ swarm }: { swarm: string }) => posts.some((post) => post.swarm === swarm);
  const order =
    rows.length + further <= IN_ORDER
      ? [...others, ...posts].sort((a, b) => Number(a.swarm > b.swarm) - Number(a.swarm < b.swarm))
      : [
          ...others.filter((one) => !hasPost(one)),
          ...posts.flatMap((post) => [...others.filter(({ swarm }) => swarm === post.swarm), post]),
        ];
  return [...order, ...old];
}
