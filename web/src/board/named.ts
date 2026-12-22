import type { Kind } from '../wire';

/** What never changes about a post or a comment. */
export type Named = {
  readonly item: number;
  readonly author: string;
  readonly posted_at: number;
  readonly kind: Kind;
};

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
