// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { clockOf, dayOf } from '../parts/age';
import type { Answers } from '../wire';

const DAY = 24 * 60 * 60;
const WEEK = 7 * DAY;

/** The newest first. */
export type Rows = Answers['feed']['rows'];

export type Counted = {
  /** How many of each since then. */
  counts: number[];
  /** Of the first. Only for the last seven days. */
  today: number | null;
  /** In Unix seconds. Null: the last seven days. */
  since: number | null;
};

/** All of them from the same moment on, or two numbers side by side would say nothing. The first
 * holds whatever the others hold, so it reaches back the least. The rows come the newest first; if the
 * oldest is from this week, it is the first there is or the last that had room in the answer. */
export function counted(all: readonly [Rows, ...Rows[]], now: number): Counted {
  const weekAgo = now - WEEK;
  const [first] = all;
  const oldest = first.at(-1)?.listed.posted_at ?? weekAgo;
  const since = oldest > weekAgo ? oldest : null;
  const countFrom = (start: number) => (rows: Rows) =>
    rows.filter(({ listed }) => listed.posted_at >= start).length;
  return {
    counts: all.map(countFrom(since ?? weekAgo)),
    today: since === null ? countFrom(midnightBefore(now))(first) : null,
    since,
  };
}

/** Where she is. */
const midnightBefore = (now: number) => new Date(now * 1000).setHours(0, 0, 0, 0) / 1000;

/** "09:20" on the same day, "yesterday", "Sunday", and the date before that. */
export function dayWord(at: number, now: number): string {
  const daysAgo = Math.round((midnightBefore(now) - midnightBefore(at)) / DAY);
  if (daysAgo <= 0) return clockOf(at * 1000);
  if (daysAgo === 1) return 'yesterday';
  if (daysAgo < 7) return new Date(at * 1000).toLocaleDateString('en-GB', { weekday: 'long' });
  return dayOf(at, now);
}
