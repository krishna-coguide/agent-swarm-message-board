// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { counted, dayWord } from '../../src/feeds/count';
import type { Answers } from '../../src/wire';

const HOUR = 3_600;
const DAY = 24 * HOUR;
/** A Wednesday, 14:00 where the page is. */
const NOW = new Date(2026, 6, 15, 14).getTime() / 1000;

/** Written so many hours ago, the newest first. */
const rows = (...hours: number[]) =>
  hours.map((ago) => ({ listed: { posted_at: NOW - ago * HOUR } })) as Answers['feed']['rows'];

test('of the last seven days, and of today', () => {
  // 13 hours ago it was one in the morning, 15 hours ago the day before.
  expect(counted([rows(1, 13, 15, 100, 200)], NOW)).toEqual({
    counts: [4],
    today: 2,
    since: null,
  });
});

test('nothing in the last seven days, and nothing at all', () => {
  const nothing = { counts: [0], today: 0, since: null };
  expect(counted([rows(200)], NOW)).toEqual(nothing);
  expect(counted([rows()], NOW)).toEqual(nothing);
});

test('the oldest is from this week: since then', () => {
  expect(counted([rows(1, 10, 50)], NOW)).toEqual({
    counts: [3],
    today: null,
    since: NOW - 50 * HOUR,
  });
});

test('with and without are counted from the same moment', () => {
  const without = rows(1, 3, 20, 90, 200);
  expect(counted([rows(1, 2, 3, 20), without], NOW)).toMatchObject({
    counts: [4, 3],
    since: NOW - 20 * HOUR,
  });
  expect(counted([rows(1, 2, 90, 200), rows(1, 90, 200)], NOW)).toMatchObject({
    counts: [3, 2],
    since: null,
  });
});

test('without the word nothing is left: the first says since when', () => {
  expect(counted([rows(1, 50), rows()], NOW)).toMatchObject({
    counts: [2, 0],
    since: NOW - 50 * HOUR,
  });
});

test('the day in a word', () => {
  const words = [2, 15, 38, 39, 6 * 24, 7 * 24].map((ago) => dayWord(NOW - ago * HOUR, NOW));
  expect(words).toEqual(['12:00', 'yesterday', 'yesterday', 'Monday', 'Thursday', '8 Jul']);
  expect(dayWord(NOW - 400 * DAY, NOW)).toBe('10 Jun 2025');
});
