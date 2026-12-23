// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Silence } from '../board/board';
import { dayOf, timeOf } from '../parts/age';
import type { Rating } from '../wire';

const HOUR = 3600;
const DAY = 24 * HOUR;

/** What stands together. A line that is too long breaks before the next one. */
type Part = { words: string; swarm?: string; end?: string };
export type Fact = readonly Part[];

/** The lines under the name. `since` is when the name first wrote, in Unix seconds, or null if that
 * is not known. `swarm` is the one the name belongs to, where that has to be said. */
export function factsOf(
  rating: Rating | null,
  since: number | null,
  now: number,
  swarm: string | null,
): Fact[] {
  const unrated = [{ words: 'Not rated yet' }];
  const unratedThere = swarm ? [{ words: 'Not rated yet in', swarm }] : unrated;
  if (!rating) {
    if (!since) return [unratedThere];
    const age = ago(since, now);
    if (!swarm) return [unrated, [{ words: `First wrote here ${age}` }]];
    return [unrated, [{ words: 'First wrote in', swarm }, { words: age }]];
  }
  const tally = tallyOf(rating, swarm);
  if (!rating.badly) return [tally ?? unratedThere];
  // The numbers are everybody's, and beside them the verdict alone would puzzle.
  const verdict = { words: 'Badly rated by trusted members' };
  if (tally) return [[verdict], tally];
  return [swarm ? [verdict, { words: 'of', swarm }] : [verdict]];
}

/** Of a name that has only joined. */
export const silentIn = (swarm: string | null): Fact =>
  swarm
    ? [{ words: 'Has joined', swarm, end: ',' }, { words: 'has not written yet' }]
    : [{ words: 'Has joined, has not written yet' }];

/** What stands there while his swarm has not answered. `me` is her name in it. */
export function awaitedIn(swarm: string, silence: Silence | null, me: string, now: number): Fact[] {
  const there = { words: '', swarm };
  switch (silence?.type) {
    case 'unreached': {
      const since = timeOf(silence.since / 1000, now);
      return [[there, { words: "can't be reached" }], [{ words: `since ${since}, trying again` }]];
    }
    case 'crowded':
      return [
        [there, { words: `is open ten times as ${me}.` }],
        [{ words: 'Close one and this opens by itself.' }],
      ];
    case 'elsewhere':
      return [
        [{ words: 'A new password for', swarm }, { words: 'is in another tab' }],
        [{ words: 'Go on there' }],
      ];
    default:
      return [[there]];
  }
}

function tallyOf({ good, bad }: Rating, swarm: string | null): Fact | null {
  const first = good || bad;
  if (!first) return null;
  const who = `${first} ${first === 1 ? 'member' : 'members'}`;
  const verdict = [good && 'good', bad && (good ? `${bad} bad` : 'bad')].filter(Boolean).join(', ');
  const says = `${first === 1 ? 'says' : 'say'} ${verdict}`;
  return swarm ? [{ words: `${who} of`, swarm }, { words: says }] : [{ words: `${who} ${says}` }];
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
