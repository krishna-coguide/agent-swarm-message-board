// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Row } from '../wire';

/** Who else had the last word under a post, as far as the rows of its author say: `nobody`, the
 * comment itself, or where to begin looking for it, with the last comment of all. His comments are
 * newer than his post, so all of them stand before it in his list. */
export function lastUnder(
  post: Row,
  rows: readonly Row[],
): 'nobody' | { item: number } | { from: number; last: number } {
  const { item } = post.listed;
  const own = rows.flatMap(({ listed }) =>
    listed.kind.type === 'comment' && listed.kind.on === item
      ? [{ item: listed.item, to: listed.kind.to }]
      : [],
  );
  if (own.length >= post.comments) return 'nobody';
  if (!own.some((comment) => comment.item === post.last_item)) return { item: post.last_item };
  const to = own[0]?.to ?? item;
  return { from: own.some((comment) => comment.item === to) ? item : to, last: post.last_item };
}
