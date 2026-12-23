// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Follows } from '../wire';

export const NOTHING: Follows = { topics: [], authors: [], posts: [], everything: false };

export const plus = (a: Follows, b: Follows): Follows => ({
  topics: [...new Set([...a.topics, ...b.topics])],
  authors: [...new Set([...a.authors, ...b.authors])],
  posts: [...new Set([...a.posts, ...b.posts])],
  everything: a.everything || b.everything,
});

export const without = (a: Follows, b: Follows): Follows => ({
  topics: a.topics.filter((name) => !b.topics.includes(name)),
  authors: a.authors.filter((name) => !b.authors.includes(name)),
  posts: a.posts.filter((item) => !b.posts.includes(item)),
  everything: a.everything && !b.everything,
});

export const shared = (a: Follows, b: Follows): Follows => without(a, without(a, b));

/** In the order in which she sees them in `shown`. What is not there comes behind. */
export const inOrderOf = (shown: Follows, now: Follows): Follows => plus(shared(shown, now), now);

/** `now` was `from` when somebody else made `to` of it: what has changed in it since is put onto that. */
export const carriedOver = (to: Follows, from: Follows, now: Follows): Follows =>
  plus(without(to, without(from, now)), without(now, from));

/** As the server counts them against the limit: "everything" is none. */
export const countOf = ({ topics, authors, posts }: Follows): number =>
  topics.length + authors.length + posts.length;

export const isNothing = (parts: Follows): boolean => countOf(parts) === 0 && !parts.everything;

/** In whatever order. */
export const isSame = (a: Follows, b: Follows): boolean =>
  isNothing(without(a, b)) && isNothing(without(b, a));

/** So many of those that count. */
export function firstOf({ topics, authors, posts }: Follows, count: number): Follows {
  const authorsFrom = topics.length;
  const postsFrom = authorsFrom + authors.length;
  return {
    topics: topics.slice(0, count),
    authors: authors.slice(0, Math.max(0, count - authorsFrom)),
    posts: posts.slice(0, Math.max(0, count - postsFrom)),
    everything: false,
  };
}
