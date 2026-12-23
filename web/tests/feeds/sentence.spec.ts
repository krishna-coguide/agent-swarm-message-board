// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { NOTHING } from '../../src/feeds/parts';
import { beforeNext, sentenceOf, shortSentenceOf, spoken } from '../../src/feeds/sentence';
import type { Follows } from '../../src/wire';

const about = (topics: string, authors = '', posts: number[] = []): Follows => ({
  ...NOTHING,
  topics: topics.split(' ').filter(Boolean),
  authors: authors.split(' ').filter(Boolean),
  posts,
});
const many = (count: number, name: string) =>
  Array.from({ length: count }, (_, at) => `${name}-${at + 1}`).join(' ');

for (const [parts, said] of [
  [about('releases'), 'Tell me about releases.'],
  [about('releases customers'), 'Tell me about releases and customers.'],
  [about('hiring demos onboarding'), 'Tell me about hiring, demos and onboarding.'],
  [about('releases', 'heron'), 'Tell me about releases, and everything by heron.'],
  [about('', 'heron pip'), 'Tell me everything by heron and pip.'],
  [
    about('releases', 'heron', [3, 9]),
    'Tell me about releases, everything by heron, and what is said under 2 posts.',
  ],
  [about('', '', [3, 9]), 'Tell me what is said under 2 posts.'],
  [about('releases', '', [3]), 'Tell me about releases, and what is said under one post.'],
  [{ ...about('', 'heron', [3]), everything: true }, 'Tell me everything.'],
] as const)
  test(said, () => expect(spoken(sentenceOf(parts))).toBe(said));

for (const [parts, said] of [
  [
    about('hiring accounts', 'heron'),
    'Tell me about hiring and accounts, and everything by heron.',
  ],
  [
    about(many(10, 't'), many(5, 'p')),
    'Tell me about t-1 and t-2, everything by p-1, and 12 more.',
  ],
  [about(many(50, 't')), 'Tell me about t-1, t-2, t-3, and 47 more.'],
  // One name that is hidden would be as short.
  [about('', many(4, 'p')), 'Tell me everything by p-1, p-2, p-3 and p-4.'],
  [about('a b c', 'p'), 'Tell me about a, b and c, and everything by p.'],
  [about('', many(5, 'p')), 'Tell me everything by p-1, p-2, p-3, and 2 more.'],
  [about('t', many(4, 'p')), 'Tell me about t, everything by p-1 and p-2, and 2 more.'],
  [about('a b', 'heron', [1]), 'Tell me about a and b, everything by heron, and 1 more.'],
  [about('a b', 'heron', [1, 2]), 'Tell me about a and b, everything by heron, and 2 more.'],
  [
    about('a', 'heron', [1, 2, 3, 4]),
    'Tell me about a, everything by heron, and what is said under 4 posts.',
  ],
] as const)
  test(`only to be read: ${said}`, () => expect(spoken(shortSentenceOf(parts))).toBe(said));

test('her words are pieces of their own, and the words of the house between them are one', () => {
  expect(sentenceOf(about('releases', 'heron'))).toEqual([
    { type: 'house', text: 'Tell me about ' },
    { type: 'topic', name: 'releases' },
    { type: 'house', text: ', and everything by ' },
    { type: 'author', name: 'heron' },
  ]);
});

test('before the next word', () => {
  expect(beforeNext(NOTHING)).toBe('');
  expect(beforeNext(about('releases customers'))).toBe(', and ');
  expect(beforeNext(about('releases', 'heron'))).toBe(' and ');
});
