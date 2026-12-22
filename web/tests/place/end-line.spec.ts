// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { endLineOf, type Since } from '../../src/feeds/endLine';

/** A Wednesday, where the test runs. */
const at = (day: number, time: string) => new Date(`2026-08-${day}T${time}:00`).getTime();
const NOW = at(19, '14:30') / 1000;
const said = (since: Since, hasNew = true) => endLineOf(since, hasNew, NOW);

test('it says since when, and only what is known', () => {
  expect(said({ at: at(19, '09:20') })).toBe('That is everything new since 09:20.');
  expect(said({ at: at(18, '23:59') })).toBe('That is everything new since yesterday.');
  expect(said({ at: at(16, '08:00') })).toBe('That is everything new since Sunday.');
  expect(said({ at: at(12, '15:00') })).toBe('That is everything new since 12 Aug.');
  expect(said({ at: at(18, '10:00') }, false)).toBe('Nothing new since yesterday.');
  expect(said('made')).toBe('That is everything new since you made it.');
  expect(said('made', false)).toBe('Nothing new since you made it.');
  expect(said(null)).toBe(null);
  expect(said(null, false)).toBe(null);
  // The clock was ahead then.
  expect(said({ at: at(19, '18:00') })).toBe('That is everything new.');
  expect(said({ at: at(20, '09:00') }, false)).toBe('Nothing new.');
});
