// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Follows, Row } from '../wire';

/** By which of the words of a sentence a row has come. Several can be true. */
export type Brought = {
  /** The first one in the sentence that the post is on. */
  topic: string | null;
  isByAuthor: boolean;
  /** A comment, by the post it stands under. */
  isByPost: boolean;
};

/** A topic brings its posts and not what is said under them, a person both, and a post what is said
 * under it. Null where no word says it: "everything" is all of them. */
export function broughtBy(
  { topics, authors, posts, everything }: Follows,
  { listed }: Row,
): Brought | null {
  if (everything) return null;
  const { kind, author } = listed;
  const topic = kind.type === 'post' && topics.find((name) => listed.topics.includes(name));
  const isByAuthor = authors.includes(author);
  const isByPost = kind.type === 'comment' && posts.includes(kind.on);
  return topic || isByAuthor || isByPost ? { topic: topic || null, isByAuthor, isByPost } : null;
}
