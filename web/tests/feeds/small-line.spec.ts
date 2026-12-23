// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { NOTHING } from '../../src/feeds/parts';
import type { Press } from '../../src/feeds/press';
import { type Moment, type Pressed, smallLineOf, spokenLine } from '../../src/feeds/smallLine';

/** A Wednesday, 14:00 where the page is. */
const NOW = new Date(2026, 6, 15, 14).getTime() / 1000;
const FRIDAY = NOW - 5 * 24 * 3_600;

const AT_REST: Moment = {
  name: null,
  hand: null,
  wants: { ...NOTHING, topics: ['releases', 'pricing'] },
  counted: { counts: [11], today: 8, since: null },
  choosing: null,
  naming: null,
  takenOut: NOTHING,
  isChanged: false,
  parts: { count: 2, most: 50 },
  running: null,
  isOffline: false,
  last: null,
  full: null,
  places: 20,
};
const both = (withIt: number, without: number, since: number | null = null) => ({
  counts: [withIt, without],
  today: null,
  since,
});
const heron = { ...NOTHING, authors: ['heron'] };
const refunds = { ...NOTHING, topics: ['refunds'] };
const WOULD = '11 in the last 7 days, 8 of them today. These would have come.';
const AGENT = 'If an agent works under your name, this feed wakes it too.';
const ENDS = 'april ends. The posts stay. An agent of yours stops waiting for it.';
const morning = (type: Pressed['type']) => ({ type, name: 'morning' });
const refused = (type: Pressed['type'], press: Press): Moment['last'] => ({
  pressed: morning(type),
  outcome: { type: 'refused', refusal: { code: 'cannot_store' }, press },
});

const LINES: [string, Partial<Moment>][] = [
  // How much would have come.
  ['11 in the last 7 days, 8 of them today. These would have come.', {}],
  ['11 in the last 7 days, 8 of them today.', { name: 'morning' }],
  [
    '11 in the last 7 days, 8 of them today.',
    { choosing: { fitsNothing: false, lacksNames: false } },
  ],
  ['42 in the last 7 days.', { name: 'morning', counted: { counts: [42], today: 0, since: null } }],
  [
    '3 in the last 7 days, all of them today.',
    { name: 'morning', counted: { counts: [3], today: 3, since: null } },
  ],
  [
    '2 in the last 7 days, both today.',
    { name: 'morning', counted: { counts: [2], today: 2, since: null } },
  ],
  [
    '1 in the last 7 days, today.',
    { name: 'morning', counted: { counts: [1], today: 1, since: null } },
  ],
  ['Nothing in the last 7 days.', { counted: { counts: [0], today: 0, since: null } }],
  ['50 since Friday.', { name: 'morning', counted: { counts: [50], today: null, since: FRIDAY } }],
  ['', { counted: null }],

  // Her hand on a word.
  [
    '11 in the last 7 days with heron, 5 without.',
    {
      hand: { type: 'adds', part: heron },
      counted: both(11, 5),
      choosing: { fitsNothing: false, lacksNames: false },
    },
  ],
  [
    '6 in the last 7 days without refunds, 11 with.',
    { hand: { type: 'takesOut', part: refunds }, counted: both(11, 6) },
  ],
  [
    'Nothing in the last 7 days without 2 posts, 4 with.',
    { hand: { type: 'takesOut', part: { ...NOTHING, posts: [3, 9] } }, counted: both(4, 0) },
  ],
  [
    '6 since Friday without refunds, 11 with.',
    {
      hand: { type: 'takesOut', part: refunds },
      counted: both(11, 6, FRIDAY),
    },
  ],
  ['', { hand: { type: 'takesOut', part: refunds }, counted: null }],

  // The feed says something else than the sentence.
  [
    `No longer refunds. 11 in the last 7 days, 8 of them today. ${AGENT}`,
    { name: 'morning', isChanged: true, takenOut: refunds },
  ],
  [
    `No longer refunds and heron. 11 in the last 7 days, 8 of them today. ${AGENT}`,
    { name: 'morning', isChanged: true, takenOut: { ...refunds, authors: ['heron'] } },
  ],
  [
    `No longer refunds and one post. 11 in the last 7 days, 8 of them today. ${AGENT}`,
    { name: 'morning', isChanged: true, takenOut: { ...refunds, posts: [3] } },
  ],
  [
    `4 taken out. 11 in the last 7 days, 8 of them today. ${AGENT}`,
    {
      name: 'morning',
      isChanged: true,
      takenOut: { ...heron, topics: ['refunds'], posts: [3, 9] },
    },
  ],
  [
    `No longer everything. 11 in the last 7 days, 8 of them today. ${AGENT}`,
    { name: 'morning', isChanged: true, takenOut: { ...NOTHING, everything: true } },
  ],
  [
    `3 taken out. 11 in the last 7 days, 8 of them today. ${AGENT}`,
    {
      name: 'morning',
      isChanged: true,
      takenOut: { ...refunds, authors: ['heron'], everything: true },
    },
  ],
  [`11 in the last 7 days, 8 of them today. ${AGENT}`, { name: 'morning', isChanged: true }],
  // A new one that began with all she follows.
  [`You still follow refunds. ${WOULD}`, { takenOut: refunds }],
  [
    `You still follow refunds and heron. ${WOULD}`,
    { takenOut: { ...refunds, authors: ['heron'] } },
  ],
  [`You still follow everything. ${WOULD}`, { takenOut: { ...NOTHING, everything: true } }],
  [
    `3 taken out. You still follow them. ${WOULD}`,
    { takenOut: { ...heron, topics: ['refunds', 'pricing'] } },
  ],
  [`One post taken out. You still follow it. ${WOULD}`, { takenOut: { ...NOTHING, posts: [3] } }],
  [
    `2 posts taken out. You still follow them. ${WOULD}`,
    { takenOut: { ...NOTHING, posts: [3, 9] } },
  ],
  [`2 taken out. You still follow them. ${WOULD}`, { takenOut: { ...refunds, posts: [3] } }],
  [
    `11 in the last 7 days with heron, 5 without. ${AGENT}`,
    {
      name: 'morning',
      isChanged: true,
      takenOut: refunds,
      hand: { type: 'adds', part: heron },
      counted: both(11, 5),
    },
  ],

  // What does not go.
  ['No topic or member has that name.', { choosing: { fitsNothing: true, lacksNames: false } }],
  [
    'The names come as soon as the connection is back.',
    { choosing: { fitsNothing: false, lacksNames: true }, isOffline: true },
  ],
  [
    '11 in the last 7 days, 8 of them today.',
    { choosing: { fitsNothing: false, lacksNames: true } },
  ],
  [
    'There is a morning already. It tells you about refunds.',
    {
      naming: {
        problem: 'There is a morning already.',
        rest: 'It tells you about refunds.',
        isFree: false,
      },
    },
  ],
  [
    'You have 19 feeds with a name, and there is no room for more. End one, and this one has its place.',
    { full: 19 },
  ],
  [
    "morning has grown meanwhile. With yours that's 52, and 50 fit. Take 2 out, and you can keep it.",
    { name: 'morning', isChanged: true, parts: { count: 52, most: 50 } },
  ],
  [
    "morning has grown meanwhile. With yours that's 51, and 50 fit. Take one out, and you can keep it.",
    { name: 'morning', isChanged: true, parts: { count: 51, most: 50 } },
  ],
  [
    `11 in the last 7 days, 8 of them today. ${AGENT}`,
    { name: 'morning', isChanged: true, parts: { count: 50, most: 50 } },
  ],

  // Ending, and what a press has led to.
  [ENDS, { full: 19, hand: { type: 'ends', name: 'april' } }],
  [
    'morning ends as soon as the connection is back.',
    { isOffline: true, running: morning('ends'), hand: { type: 'ends', name: 'morning' } },
  ],
  ['morning comes back with the connection.', { isOffline: true, running: morning('bringsBack') }],
  ['11 in the last 7 days, 8 of them today.', { name: 'morning', isOffline: true }],
  ['11 in the last 7 days, 8 of them today.', { name: 'morning', running: morning('ends') }],
  [
    'morning has ended. The posts stay.',
    { last: { pressed: morning('ends'), outcome: { type: 'ended', brings: refunds } } },
  ],
  [
    'morning is back, from now on.',
    {
      last: {
        pressed: morning('bringsBack'),
        outcome: { type: 'done', follows: refunds, isBack: false },
      },
    },
  ],
  [
    'morning is back, from now on.',
    {
      last: {
        pressed: morning('keeps'),
        outcome: { type: 'done', follows: refunds, isBack: true },
      },
    },
  ],
  [
    '11 in the last 7 days, 8 of them today.',
    {
      name: 'morning',
      last: {
        pressed: morning('keeps'),
        outcome: { type: 'done', follows: refunds, isBack: false },
      },
    },
  ],
  [
    'There is a morning already. It tells you about refunds.',
    { last: { pressed: morning('keeps'), outcome: { type: 'taken', follows: refunds } } },
  ],
  [
    'morning is still there.',
    { last: refused('ends', { type: 'end', name: 'morning', saw: refunds }) },
  ],
  [
    'morning could not be kept.',
    { last: refused('keeps', { type: 'make', name: 'morning', wants: refunds }) },
  ],
  [
    'morning could not be changed.',
    { last: refused('keeps', { type: 'change', name: 'morning', saw: refunds, wants: heron }) },
  ],
  [
    'morning could not be brought back.',
    { last: refused('bringsBack', { type: 'make', name: 'morning', wants: refunds }) },
  ],
];
LINES.forEach(([line, moment], at) =>
  test(`${at + 1}: ${line || 'nothing yet'}`, () => {
    expect(spokenLine(smallLineOf({ ...AT_REST, ...moment }, NOW))).toBe(line);
  }),
);

const buttonsOf = (takenOut: Moment['takenOut'], count = 2, name: string | null = 'morning') =>
  smallLineOf({ ...AT_REST, name, takenOut, parts: { count, most: 50 } }, NOW)
    .said.flat()
    .flatMap(({ text, back }) => (back ? [[text, back]] : []));

test('each word that was taken out is a button that brings it back', () => {
  expect(buttonsOf({ ...refunds, posts: [3, 9] })).toEqual([
    ['refunds', refunds],
    ['2 posts', { ...NOTHING, posts: [3, 9] }],
  ]);
  const many = { ...heron, topics: ['refunds', 'pricing'] };
  expect(buttonsOf(many)).toEqual([['3 taken out', many]]);
});

test('out of a new one the posts come back together with all the rest', () => {
  expect(buttonsOf({ ...refunds, authors: ['heron'] }, 2, null)).toEqual([
    ['refunds', refunds],
    ['heron', heron],
  ]);
  const two = { ...refunds, posts: [3] };
  expect(buttonsOf(two, 2, null)).toEqual([['2 taken out', two]]);
});

test('it is none if there is no room for it any more', () => {
  expect(buttonsOf({ ...refunds, posts: [3, 9] }, 49)).toEqual([['refunds', refunds]]);
  expect(buttonsOf(refunds, 50)).toEqual([]);
});

test('before the count is there it has its place in a feed with a name, and nothing is read of it', () => {
  const awaited = { ...AT_REST, name: 'morning', counted: null };
  const out = smallLineOf({ ...awaited, takenOut: heron, isChanged: true }, NOW);
  expect(out.said[out.count ?? 0]).toEqual([]);
  expect(spokenLine(out)).toBe(`No longer heron. ${AGENT}`);
  expect(smallLineOf(awaited, NOW)).toMatchObject({ said: [[]], count: 0 });
  // Without a word nothing is counted.
  expect(smallLineOf({ ...awaited, wants: NOTHING, takenOut: heron }, NOW).count).toBeUndefined();
});
