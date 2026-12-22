import { expect, test } from '@playwright/test';
import { companyOf, NOBODY } from '../../src/somebody/company';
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
    files: 0,
    rating: null,
    votes: { up: 0, down: 0, mine: 'none' },
  },
  topics: ['storage', 'payments'],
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

test('behind those near him stands who else speaks in his topics, the latest first', () => {
  const topics = [
    topic('storage', 5, ['pip', NAME, 'wren']),
    topic('hiring', 9, ['lark']),
    topic('payments', 7, ['moss', 'pip']),
  ];
  const talksWith = { names: ['wren', 'vole'], total: 2 };
  expect(companyOf(NAME, talksWith, [ROW], topics, null)).toEqual({
    talksWith,
    near: ['wren', 'vole'],
    behind: ['moss', 'pip'],
  });
  // Nobody stands behind nobody.
  expect(companyOf(NAME, { names: [], total: 0 }, [ROW], topics, null)).toEqual(NOBODY);
});

test('there are never as many faces as raters', () => {
  for (const [talk, speak, good, bad, near, behind] of [
    [7, 20, 0, 0, 7, 13],
    [7, 20, 14, 2, 7, 13],
    [7, 20, 13, 7, 6, 12],
    // Of 6 and 7 the larger goes, then the smaller.
    [7, 7, 7, 6, 5, 5],
    // Nor all together: 7 and 13 are 20.
    [7, 20, 18, 2, 7, 12],
    // One or two are named in the line.
    [2, 2, 2, 0, 2, 1],
    // With one near only four have room.
    [1, 9, 0, 0, 1, 4],
  ] as const) {
    const speaking = [topic('storage', 1, many('speaks', speak))];
    const rating = { good, bad, badly: false };
    const talksWith = { names: many('talks', talk), total: talk };
    const company = companyOf(NAME, talksWith, [ROW], speaking, rating);
    expect([company.near.length, company.behind.length], `${good} good, ${bad} bad`).toEqual([
      near,
      behind,
    ]);
  }
});
