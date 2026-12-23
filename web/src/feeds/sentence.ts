// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Follows } from '../wire';

/** One piece of the sentence that says what a feed is about. All but `house` are hers. */
export type Piece =
  | { type: 'house'; text: string }
  | { type: 'topic' | 'author'; name: string }
  | { type: 'posts' | 'more'; count: number }
  | { type: 'everything' };

/** With more things than these the first of them are those heard last. */
const MOST_THINGS = 3;

const house = (text: string): Piece => ({ type: 'house', text });

/** Without its end: a full stop, or a way to go on. Her words stand in the order they have here. */
export function sentenceOf({ topics, authors, posts, everything }: Follows): Piece[] {
  // It holds all the others, also those that a terminal has put beside it.
  if (everything) return [house('Tell me '), { type: 'everything' }];
  const said: Piece = { type: 'posts', count: posts.length };
  return composed(
    { topics, authors },
    posts.length > 0 ? [house('what is said under '), said] : [],
  );
}

export const isMany = ({ topics, authors, posts, everything }: Follows): boolean =>
  !everything && topics.length + authors.length + Math.min(posts.length, 1) > MOST_THINGS;

/** Where she only reads it: of many things the first ones, and how many more there are. A single name more
 * is named: "1 more" would be as long and say less. */
export function shortSentenceOf(follows: Follows): Piece[] {
  const { topics, authors, posts } = follows;
  const hasOneMore = posts.length === 0 && topics.length + authors.length === MOST_THINGS + 1;
  if (!isMany(follows) || hasOneMore) return sentenceOf(follows);
  const fromAuthors = Math.min(authors.length, Math.max(1, MOST_THINGS - topics.length));
  const first = {
    topics: topics.slice(0, MOST_THINGS - fromAuthors),
    authors: authors.slice(0, fromAuthors),
  };
  const shown = first.topics.length + first.authors.length;
  const count = topics.length + authors.length + posts.length - shown;
  return composed(first, [{ type: 'more', count }]);
}

/** `end` is the last part of it, if there is one. */
function composed(
  { topics, authors }: Pick<Follows, 'topics' | 'authors'>,
  end: readonly Piece[],
): Piece[] {
  // Three names and "12 more" are one list: "a, b, c, and 12 more".
  const isOneList = end[0]?.type === 'more' && (topics.length === 0 || authors.length === 0);
  const named = (type: 'topic' | 'author', names: readonly string[]) =>
    listed(
      names.map((name) => [{ type, name }]),
      isOneList ? ', ' : ' and ',
    );
  const groups = [
    named('topic', topics),
    authors.length > 0 ? [house('everything by '), ...named('author', authors)] : [],
    end,
  ].filter(({ length }) => length > 0);
  const isAbout = topics.length > 0 || groups.length === 0;
  return joined([house(isAbout ? 'Tell me about ' : 'Tell me '), ...listed(groups, ', and ')]);
}

/** `a, b and c`, with `last` before the end. */
const listed = (parts: readonly (readonly Piece[])[], last: string): Piece[] =>
  parts.flatMap((part, at) =>
    at === 0 ? part : [house(at < parts.length - 1 ? ', ' : last), ...part],
  );

/** What stands between the sentence and the next word she chooses. */
export function beforeNext({ topics, authors, posts }: Follows): string {
  const groups = [topics, authors, posts].filter(({ length }) => length > 0).length;
  if (groups === 0) return '';
  // After a single one the next word can begin another: "releases, and everything by heron".
  return groups === 1 ? ', and ' : ' and ';
}

export function textOf(piece: Piece): string {
  switch (piece.type) {
    case 'house':
      return piece.text;
    case 'topic':
    case 'author':
      return piece.name;
    case 'posts':
      return piece.count === 1 ? 'one post' : `${piece.count} posts`;
    case 'more':
      return `${piece.count} more`;
    case 'everything':
      return 'everything';
  }
}

/** What of her words this piece stands for. */
export const partOf = (piece: Piece, { posts }: Follows): Follows => ({
  topics: piece.type === 'topic' ? [piece.name] : [],
  authors: piece.type === 'author' ? [piece.name] : [],
  posts: piece.type === 'posts' ? posts : [],
  everything: piece.type === 'everything',
});

/** As it is read aloud. */
export const spoken = (pieces: readonly Piece[]): string => `${pieces.map(textOf).join('')}.`;

/** Two pieces of the house beside each other are one. */
function joined(pieces: readonly Piece[]): Piece[] {
  const whole: Piece[] = [];
  for (const piece of pieces) {
    const last = whole.at(-1);
    if (piece.type === 'house' && last?.type === 'house')
      whole.splice(-1, 1, house(last.text + piece.text));
    else whole.push(piece);
  }
  return whole;
}
