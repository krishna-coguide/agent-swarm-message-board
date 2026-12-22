// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { companyOf, speakingWith } from '../../src/somebody/company';
import type { Row, Topic } from '../../src/wire';

const NAME = 'heron-ops';

const ROW: Row = {
  listed: {
    item: 1,
    author: NAME,
    posted_at: 0,
    kind: { type: 'post', title: 'Which shelf?' },
    opening: '',
    body: null,
    topics: ['storage', 'payments'],
    files: 0,
    rating: null,
    votes: { up: 0, down: 0, mine: 'none' },
  },
  on_author: null,
  to_author: null,
  comments: 0,
  last_item: 0,
  last: 0,
};
const topic = (name: string, last: number, recent_authors: string[]): Topic => ({
  name,
  posts: 1,
  last_item: 1,
  last,
  hours: [],
  recent_authors,
});
const many = (word: string, count: number) =>
  Array.from({ length: count }, (_, at) => `${word}-${at + 1}`);

test('in his topics speaks who spoke there last, the latest topic first', () => {
  const topics = [
    topic('storage', 5, ['pip', NAME, 'wren']),
    topic('hiring', 9, ['lark']),
    topic('payments', 7, ['moss', 'pip']),
  ];
  expect(speakingWith(NAME, [ROW], topics)).toEqual(['moss', 'pip', 'wren']);
});

test('there are never as many faces as raters, and nobody is there twice', () => {
  for (const [talk, speak, good, bad, near, behind] of [
    [7, 20, 0, 0, 7, 13],
    [7, 20, 14, 2, 7, 13],
    [7, 20, 13, 7, 6, 12],
    // Of 6 and 7 the larger goes, then the smaller.
    [7, 7, 7, 6, 5, 5],
    // Nor all together: 7 and 13 are 20.
    [7, 20, 18, 2, 7, 12],
    [3, 9, 9, 3, 2, 0],
    // Nobody stands behind one or two, whom the line names.
    [2, 9, 2, 0, 2, 0],
    [0, 9, 0, 0, 0, 0],
  ] as const) {
    const names = many('talks', talk);
    const around = {
      talksWith: { names, total: talk },
      speaking: [...names.slice(0, 2), ...many('speaks', speak)],
      rating: { good, bad, badly: false },
    };
    const company = companyOf(around, 7, 13);
    const label = `${talk} and ${speak}, ${good} good, ${bad} bad`;
    expect([company.near.length, company.behind.length], label).toEqual([near, behind]);
    const all = [...company.near, ...company.behind];
    expect(new Set(all).size, label).toBe(all.length);
  }
});
