// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { dayWord } from './count';

/** When she last looked, in milliseconds, or that she made it here and has not looked since. Null: this
 * browser knows of neither, so nobody can say what is new to her. */
export type Since = { at: number } | 'made' | null;

/** What stands below the last new row. `now` in Unix seconds. */
export function endLineOf(since: Since, hasNew: boolean, now: number): string | null {
  if (!since) return null;
  const what = hasNew ? 'That is everything new' : 'Nothing new';
  if (since === 'made') return `${what} since you made it.`;
  // The clock was ahead then, or is behind now. By less than a minute it says nothing untrue.
  if (since.at > (now + 60) * 1000) return `${what}.`;
  return `${what} since ${dayWord(since.at / 1000, now)}.`;
}
