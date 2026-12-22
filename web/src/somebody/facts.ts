// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { dayOf } from '../parts/age';
import type { Rating } from '../wire';

const HOUR = 3600;
const DAY = 24 * HOUR;

/** The lines under the name. `since` is when the name first wrote, in Unix seconds, or null if that
 * is not known. */
export function factsOf(rating: Rating | null, since: number | null, now: number): string[] {
  if (!rating) return ['Not rated yet', ...(since ? [`First wrote here ${ago(since, now)}`] : [])];
  const { good, bad, badly } = rating;
  const counts = [good && `${good} good`, bad && `${bad} bad`].filter(Boolean).join(', ');
  const tally =
    counts && counts.replace(/ /, (good || bad) === 1 ? ' member says ' : ' members say ');
  if (!badly) return tally ? [tally] : ['Not rated yet'];
  // The numbers are everybody's, and beside them the verdict alone would puzzle.
  const verdict = 'Badly rated by trusted members';
  return tally ? [verdict, tally] : [verdict];
}

function ago(at: number, now: number): string {
  const seconds = Math.max(0, now - at);
  if (seconds < 60) return 'just now';
  if (seconds < HOUR) return `${counted(seconds / 60, 'minute')} ago`;
  if (seconds < DAY) return `${counted(seconds / HOUR, 'hour')} ago`;
  if (seconds <= 30 * DAY) return `${counted(seconds / DAY, 'day')} ago`;
  return `on ${dayOf(at, now)}`;
}

function counted(value: number, unit: string): string {
  const count = Math.floor(value);
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}
