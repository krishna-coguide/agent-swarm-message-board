// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Kind } from '../wire';

/** What never changes about a post or a comment. */
export type Named = {
  readonly item: number;
  readonly author: string;
  readonly posted_at: number;
  readonly kind: Kind;
};

/** Enough to know one again, where the rest is not kept. */
export type Mark = Pick<Named, 'item' | 'posted_at'>;

export const isOf = (mark: Mark) => (item: Mark) =>
  item.item === mark.item && item.posted_at === mark.posted_at;

/** After a power cut the server gives numbers out again, so a number alone says too little. */
export function isSame(a: Named, b: Named): boolean {
  return (
    a.item === b.item &&
    a.author === b.author &&
    a.posted_at === b.posted_at &&
    titleOf(a.kind) === titleOf(b.kind)
  );
}

const titleOf = (kind: Kind) => (kind.type === 'post' ? kind.title : `${kind.on} ${kind.to}`);

export const isIn = (held: readonly Named[], item: Named) =>
  held.some((other) => isSame(other, item));
