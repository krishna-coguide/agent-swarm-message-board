// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { beside, choicesOf } from '../../src/feeds/choices';
import type { Rows } from '../../src/feeds/count';
import { NOTHING } from '../../src/feeds/parts';
import type { Follows, Topic } from '../../src/wire';

const NOW = 1_797_902_000;

const topic = (name: string, minutes: number, ...recent_authors: string[]): Topic => ({
  name,
  posts: 1,
  last_item: 1,
  last: NOW - minutes * 60,
  hours: [{ items: recent_authors.length, authors: recent_authors.length }],
  recent_authors,
});

/** `kind`: a post stands for its topic, a comment only for who wrote it. */
const row = (author: string, topicName: string, minutes: number, kind = 'post') =>
  ({
    listed: { author, topics: [topicName], posted_at: NOW - minutes * 60, kind: { type: kind } },
  }) as Rows[number];

const about = (words: Partial<Follows>): Follows => ({ ...NOTHING, ...words });

const KNOWN: Parameters<typeof choicesOf>[0] = {
  me: 'dana',
  topics: [
    topic('payments', 9, 'tern-lead', 'dana', 'heron'),
    topic('refunds', 48, 'kestrel-care', 'tern-lead'),
    topic('releases', 40, 'moss'),
    topic('customers', 600),
    topic('help', 700),
    topic('hiring', 900),
  ],
  following: about({ topics: ['customers', 'hiring', 'releases'], authors: ['heron', 'amber'] }),
  heard: [
    row('heron', 'customers', 11, 'comment'),
    row('moss', 'releases', 40),
    row('lark', 'hiring', 60),
  ],
  wants: NOTHING,
  typed: '',
  names: null,
};

/** "You follow: releases, @heron". */
const said = (known: Partial<typeof KNOWN>) => {
  const choices = choicesOf({ ...KNOWN, ...known });
  return choices?.groups.map(({ title, parts }) => {
    const words = parts.flatMap(({ topics, authors, posts }) => [
      ...topics,
      ...authors.map((name) => `@${name}`),
      ...(posts.length > 0 ? [`${posts.length} posts`] : []),
    ]);
    return `${title}: ${words.join(', ')}`;
  });
};
const answer = (typed: string, ...found: string[]) => ({ typed, names: { typed, found } });

const ALL = [
  'You follow: releases, hiring, customers, @heron, @amber',
  'Moving: payments, refunds',
  'People: @tern-lead, @moss, @kestrel-care',
  'Topics: help',
];

test('who was heard last stands first, and nobody twice', () => {
  expect(said({})).toEqual(ALL);
});

test('what stands in the sentence is not offered once more', () => {
  const wants = about({ topics: ['releases', 'payments'], authors: ['moss'], posts: [7] });
  const following = about({ topics: ['releases'], posts: [7, 9] });
  expect(said({ wants, following })).toEqual([
    'You follow: 1 posts',
    'Moving: refunds',
    'People: @tern-lead, @heron, @kestrel-care',
    'Topics: customers, help, hiring',
  ]);
});

test('the topics last written in fill the names up to twelve', () => {
  const quiet = Array.from({ length: 14 }, (_, at) => topic(`t${at}`, 2000 - at));
  const nobody = {
    topics: quiet,
    following: NOTHING,
    heard: [],
    wants: about({ topics: ['t12'] }),
  };
  expect(said(nobody)).toEqual(['Topics: t13, t11, t10, t9, t8, t7, t6, t5, t4, t3, t2, t1']);
  const busy = topic('busy', 9, ...Array.from({ length: 12 }, (_, at) => `m${at}`));
  expect(
    said({ ...nobody, topics: [...quiet, busy] })?.map((group) => group.split(':')[0]),
  ).toEqual(['Moving', 'People']);
});

test('typing looks through all names, and a late answer moves none that stands there', () => {
  expect(said({ typed: 'he' })).toEqual(['You follow: @heron', 'null: help']);
  expect(said(answer('he', 'hea', 'heron', 'heron-ops'))).toEqual([
    'You follow: @heron',
    'null: help, @hea, @heron-ops',
  ]);
  expect(said({ typed: 'He', names: { typed: 'he', found: ['hea'] } })).toEqual([
    'You follow: @heron',
    'null: help, @hea',
  ]);
  // An answer for other letters says nothing.
  expect(said({ typed: 'her', names: { typed: 'he', found: ['hea'] } })).toEqual([
    'You follow: @heron',
  ]);
});

test('"no such name" is said only once it is known', () => {
  expect(choicesOf({ ...KNOWN, typed: 'what' })).toBe(null);
  expect(choicesOf({ ...KNOWN, ...answer('what') })?.fitsNothing).toBe(true);
  expect(said(answer('what'))).toEqual(ALL);
  // It has the name, only not to choose once more.
  const wants = about({ topics: ['refunds'] });
  expect(choicesOf({ ...KNOWN, wants, typed: 'refunds' })).toBe(null);
  expect(choicesOf({ ...KNOWN, wants, ...answer('refunds') })?.fitsNothing).toBe(false);
});

test('the arrows go through all groups and stop at both ends', () => {
  const { groups } = choicesOf(KNOWN) ?? { groups: [] };
  const from = (words: Partial<Follows> | null, by: 1 | -1) =>
    beside(groups, words && { type: 'adds', part: about(words) }, by);
  expect(from(null, 1)).toEqual(about({ topics: ['releases'] }));
  expect(from(null, -1)).toBe(null);
  expect(from({ topics: ['releases'] }, -1)).toBe(null);
  expect(from({ authors: ['amber'] }, 1)).toEqual(about({ topics: ['payments'] }));
  expect(from({ authors: ['kestrel-care'] }, 1)).toEqual(about({ topics: ['help'] }));
  expect(from({ topics: ['help'] }, 1)).toBe(null);
});
