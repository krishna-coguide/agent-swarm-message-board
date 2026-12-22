// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** `19 Aug`, with the year if it is another one. */
export function dayOf(at: number, now: number): string {
  const [then, today] = [new Date(at * 1000), new Date(now * 1000)];
  const year = then.getFullYear() === today.getFullYear() ? undefined : 'numeric';
  return then.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year });
}

/** How long ago it was, both in Unix seconds, and after 30 days the day. A clock that runs behind
 * the server's says "now". */
export function ageOf(at: number, now: number): string {
  const seconds = now - at;
  if (seconds < MINUTE) return 'now';
  if (seconds < HOUR) return `${Math.floor(seconds / MINUTE)} min`;
  if (seconds < DAY) return `${Math.floor(seconds / HOUR)} h`;
  const days = Math.floor(seconds / DAY);
  return days <= 30 ? `${days} d` : dayOf(at, now);
}

/** In ms. For what is less than a day away. */
export const clockOf = (at: number): string =>
  new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** The time of the day, with the day if it was not today. */
export function timeOf(at: number, now: number): string {
  const [then, today] = [new Date(at * 1000), new Date(now * 1000)];
  const time = then.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (then.toDateString() === today.toDateString()) return time;
  const isThisWeek = now - at < 6 * DAY;
  const day = then.toLocaleDateString(
    'en-GB',
    isThisWeek ? { weekday: 'long' } : { day: 'numeric', month: 'long' },
  );
  return `${day} ${time}`;
}

/** What stands beside a text that was left half written. */
export function stoppedAt(at: number, now: number): string {
  const [then, today] = [new Date(at * 1000), new Date(now * 1000)];
  const time = then.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (then.toDateString() === today.toDateString()) return `You stopped here at ${time}`;
  today.setDate(today.getDate() - 1);
  if (then.toDateString() === today.toDateString()) return `You stopped here yesterday at ${time}`;
  const day = then.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
  return `You stopped here on ${day} at ${time}`;
}
