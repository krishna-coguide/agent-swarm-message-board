// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { broughtBy } from '../../src/feeds/brought';
import { NOTHING } from '../../src/feeds/parts';
import type { Follows, Row } from '../../src/wire';

const post = (author: string, ...topics: string[]) =>
  ({ listed: { author, topics, kind: { type: 'post', title: '' } } }) as unknown as Row;
const comment = (author: string, on: number, ...topics: string[]) =>
  ({ listed: { author, topics, kind: { type: 'comment', on, on_title: '' } } }) as unknown as Row;

/** What of the sentence is white in the row. */
function said(words: Partial<Follows>, row: Row): string {
  const brought = broughtBy({ ...NOTHING, ...words }, row);
  if (!brought) return '';
  const { topic, isByAuthor, isByPost } = brought;
  return [topic, isByAuthor && 'author', isByPost && 'post'].filter(Boolean).join(', ');
}

test('each row says by which of her words it has come', () => {
  const words = { topics: ['releases', 'customers'], authors: ['heron'], posts: [7] };
  expect(said(words, post('moss', 'releases'))).toBe('releases');
  expect(said(words, post('moss', 'accounts', 'customers'))).toBe('customers');
  // As the sentence has them, not the post.
  expect(said(words, post('moss', 'customers', 'releases'))).toBe('releases');
  expect(said(words, post('heron', 'accounts'))).toBe('author');
  expect(said(words, post('heron', 'releases'))).toBe('releases, author');
  // A topic does not bring what is said under its posts.
  expect(said(words, comment('amber', 3, 'releases'))).toBe('');
  expect(said(words, comment('heron', 3, 'releases'))).toBe('author');
  expect(said(words, comment('amber', 7, 'accounts'))).toBe('post');
  expect(said(words, comment('heron', 7, 'accounts'))).toBe('author, post');
  expect(said({ ...words, everything: true }, post('heron', 'releases'))).toBe('');
});
