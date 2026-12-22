// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import {
  beginningOf,
  found,
  lettersIn,
  lettersOf,
  planOf,
  postOf,
  silenceOf,
  spokenSince,
} from '../../src/topics/places';
import type { Row, Topic } from '../../src/wire';

const HOUR = 3_600;
const NOW = 1_797_902_000;

function topic(name: string, voices: number, last_item: number): Topic {
  const last = NOW - (voices ? 60 : 9 * HOUR) + last_item;
  const hours = [{ items: voices, authors: voices }];
  return { name, posts: 1, last_item, last, hours, recent_authors: [] };
}

function post(item: number, author: string, topics: string[], more: Partial<Row> = {}): Row {
  return {
    listed: {
      item,
      author,
      posted_at: NOW + item,
      kind: { type: 'post', title: `Post ${item}` },
      opening: null,
      body: null,
      topics,
      files: 0,
      rating: null,
      votes: { up: 0, down: 0, mine: 'none' },
    },
    on_author: null,
    to_author: null,
    comments: 0,
    last_item: 0,
    last: 0,
    ...more,
  };
}

function badly(row: Row): Row {
  return { ...row, listed: { ...row.listed, rating: { good: 0, bad: 9, badly: true } } };
}

const listOf = (...newRows: Row[]) => ({ newRows, news: newRows.length });
const never = () => false;
const names = (topics: { name: string }[]) => topics.map(({ name }) => name);
const NOBODY = { topics: [], lists: [] };
const SILENT = ['accounts', 'api', 'builds', 'customers', 'hiring', 'payments', 'releases'].map(
  (name, index) => topic(name, 0, index + 1),
);

test('a topic shows the post something was last said on, and never one of a badly rated author', () => {
  const old = post(1, 'heron', ['payments'], { comments: 1, last: NOW + 90 });
  const unanswered = post(50, 'moss', ['payments']);
  const loop = badly(post(60, 'teal', ['payments'], { comments: 9, last: NOW + 99 }));
  expect(postOf([loop, unanswered, old], [])).toBe(old);
  expect(postOf([loop, unanswered, old], [1])).toBe(unanswered);
  expect(postOf([loop], [])).toBe(null);
});

test('one voice does not make a morning, two do', () => {
  const nightly = topic('nightly', 1, 90);
  expect(planOf([...SILENT, nightly], NOBODY, never)).toMatchObject({
    type: 'quiet',
    talking: [nightly],
  });
  const loud = planOf([...SILENT, nightly, topic('refunds', 2, 80)], NOBODY, never);
  expect(loud).toMatchObject({ type: 'loud', last: [] });
  expect(names(loud.talking)).toEqual(['refunds', 'nightly']);
});

test('what is new for her counts and stands once, and no topic stands twice', () => {
  const both = post(20, 'heron', ['releases', 'customers']);
  const calls = post(21, 'heron', ['accounts']);
  const comment = post(22, 'heron', ['customers']);
  comment.listed.kind = { type: 'comment', on: 3, on_title: 'Post 3', to: 3 };
  const untrusted = badly(post(23, 'teal', ['customers']));
  const following = {
    topics: ['customers', 'releases'],
    lists: [
      listOf(untrusted, both),
      listOf(post(19, 'moss', ['releases']), both),
      listOf(comment, calls, both),
    ],
  };
  const nightly = topic('nightly', 1, 90);
  const plan = planOf([...SILENT, nightly], following, (row) => row === calls);
  const other = post(19, 'moss', ['releases']);
  expect(plan.news).toEqual([
    { topic: 'accounts', rows: [calls], shown: [calls] },
    { topic: 'customers', rows: [untrusted, both, comment], shown: [comment, both] },
    { topic: 'releases', rows: [other], shown: [other] },
  ]);
  expect(names(plan.last)).toEqual(['payments', 'hiring', 'builds', 'api']);
  expect(names(plan.talking)).toEqual(['nightly']);
});

test('a topic of which nobody knows how much is new stands before the others', () => {
  const rows = Array.from({ length: 50 }, (_, index) => post(index + 1, 'moss', ['customers']));
  const following = {
    topics: ['releases', 'customers'],
    lists: [
      listOf(...Array.from({ length: 49 }, (_, index) => post(index + 60, 'moss', ['releases']))),
      { newRows: rows, news: 'many' as const },
    ],
  };
  const { news } = planOf(SILENT, following, never);
  expect(news.map(({ topic }) => topic)).toEqual(['customers', 'releases']);
});

test('up to six topics all stand on the page', () => {
  const plan = planOf([...SILENT.slice(0, 4), topic('help', 2, 9)], NOBODY, never);
  expect(plan.type).toBe('few');
  expect(names([...plan.talking, ...plan.last])).toEqual([
    'help',
    'customers',
    'builds',
    'api',
    'accounts',
  ]);
});

test('every topic stands once in the list', () => {
  const all = lettersOf(SILENT.toReversed());
  expect(all.map(({ letter }) => letter).join('')).toBe('abchpr');
  expect(all.flatMap(({ topics }) => names(topics))).toEqual(names(SILENT));
});

test('where somebody else has spoken since', () => {
  const [accounts, api, ...rest] = SILENT;
  if (!accounts || !api) throw new Error('there are seven');
  const now = [
    { ...accounts, last_item: 70, recent_authors: ['dana', 'heron'] },
    // A number given out again.
    { ...api, last: api.last + 5 },
    ...rest,
    topic('new', 1, 71),
  ];
  expect(spokenSince(SILENT, now, 'dana')).toBe(2);
  expect(spokenSince(SILENT, SILENT, 'dana')).toBe(0);
});

test('how long nobody has spoken', () => {
  expect(silenceOf(SILENT, NOW)).toBe('for 8 hours');
  expect(silenceOf(SILENT, NOW + 155 * 3_600)).toBe('for 6 days');
  expect(silenceOf(SILENT, NOW + 31 * 24 * 3_600)).toMatch(/^since 2\d Dec 2026$/);
  expect(silenceOf([topic('api', 1, 1)], NOW)).toBe(null);
  expect(silenceOf([], NOW)).toBe(null);
});

test('typing finds the exact name first, then those that begin so', () => {
  const names = ['downloads', 'load', 'load-tests', 'refunds', 'uploads', 'web-load'];
  const hear = (typed: string, talking = '') => found(names, typed, (name) => name === talking);
  expect(hear('load')).toEqual(['load', 'load-tests', 'web-load', 'downloads', 'uploads']);
  expect(hear('load', 'uploads').slice(3)).toEqual(['uploads', 'downloads']);
  expect(hear('LO')).toEqual(['load', 'load-tests', 'web-load']);
  expect(hear('nd')).toEqual(['refunds']);
  expect(hear('invoicing')).toEqual([]);
  expect(hear(' ')).toEqual([]);
});

test('the letters found are marked where a word begins with them', () => {
  expect(lettersIn('uploads-load', 'load')).toEqual(['uploads-', 'load', '']);
  expect(lettersIn('uploads', 'LOAD ')).toEqual(['up', 'load', 's']);
  expect(lettersIn('refunds', 'load')).toEqual(['refunds', '', '']);
  expect(lettersIn('refunds', '')).toEqual(['refunds', '', '']);
});

test('a post begins in whole sentences, and with more of them the more people talk', () => {
  const opening = 'Checksums for 4.2 are up. Nothing else changed. The next one com';
  expect(beginningOf(opening, 12)).toBe('Checksums for 4.2 are up. Nothing else changed.');
  expect(beginningOf(opening, 6)).toBe('Checksums for 4.2 are up.');
  expect(beginningOf(opening, 5)).toBe('');
  expect(beginningOf(`${'a'.repeat(98)}.`, 6)).toBe('');
  expect(beginningOf(null, 17)).toBe('');
});
