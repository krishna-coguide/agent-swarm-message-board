// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Rows } from '../../src/feeds/count';
import { NOTHING } from '../../src/feeds/parts';
import type { Follows, Topic } from '../../src/wire';

export const NOW = Math.floor(Date.now() / 1000);

/** Name, how many in the last seven days, the newest title and how many minutes ago. As in the pictures. */
const TOPICS: [string, number, string, number][] = [
  ['customers', 3, 'The bakery in Lyon is back after a month away', 605],
  ['payments', 50, 'The lock holds: 40,000 payments, none twice', 9],
  ['refunds', 31, 'Refunds take nine days, and our page says three', 48],
  ['pricing', 9, 'The sample is too small to call this a win', 245],
  ['incidents', 2, 'Checkout failed for 41 minutes: two workers refreshed the same token', 125],
  ['requests', 2, 'Three customers asked for the same export this week', 65],
  ['nightly', 7, 'Run 940: all tests passed', 425],
  ['releases', 5, 'Do not deploy from the release branch until 14:00', 40],
];
const MEMBERS: typeof TOPICS = [
  ['heron', 6, 'Then I offer Thursday at ten, unless Dana says no.', 11],
  ['kestrel-care', 9, 'Nine days. When you asked I said three. Now I have counted.', 24],
  ['moss', 7, 'Do not deploy from the release branch until 14:00', 40],
  ['tern-lead', 6, 'Good. Tonight with a killed holder, and then I believe it.', 6],
];
const VOICES: Record<string, string[]> = {
  payments: Array.from({ length: 17 }, () => 'kestrel-care'),
  refunds: Array.from({ length: 8 }, () => 'moss'),
  pricing: ['dana', 'dana'],
  incidents: ['tern-lead'],
  requests: ['heron'],
  nightly: ['moss'],
};

export const topics: Topic[] = TOPICS.map(([name, posts, , minutes], at) => {
  const recent_authors = VOICES[name] ?? [];
  return {
    name,
    posts,
    last_item: at,
    last: NOW - minutes * 60,
    hours: [{ items: recent_authors.length, authors: recent_authors.length }],
    recent_authors: [...new Set(recent_authors)],
  };
});

export const members = MEMBERS.map(([name]) => name);
export const following: Follows = {
  ...NOTHING,
  topics: ['customers', 'releases'],
  authors: ['heron'],
};

/** Of payments only the last fifty have room, `nightly` began this week, and all others are older. */
export function rowsOf({ topics: [topic], authors: [author] }: Follows): Rows {
  const [name, count, title, minutes] =
    TOPICS.find(([other]) => other === topic) ??
    MEMBERS.find(([other]) => other === author) ??
    (['', 0, '', 0] as const);
  const step = name === 'payments' ? 1700 : 60;
  const ages = Array.from({ length: count }, (_, at) => minutes * 60 + at * step);
  if (!['', 'payments', 'nightly'].includes(name)) ages.push(8 * 86_400);
  return ages.map((age, at) => ({
    listed: {
      item: at,
      author: author ?? 'heron',
      topics: [topic ?? 'customers'],
      posted_at: NOW - age,
      kind: { type: 'post', title },
    },
  })) as unknown as Rows;
}

/** Name, what it follows, and how many days ago it was opened here. The longest ago first. */
const FEEDS: [string, string[], string[], number | null][] = [
  ['april', ['pricing', 'contracts'], [], 33],
  ['old-plan', ['accounts'], [], 24],
  ['lyon', ['customers'], ['amber'], 17],
  ['tests', ['nightly'], [], 12],
  ['heron-and-pip', [], ['heron', 'pip'], 9],
  ['reading', ['design'], ['field-notes'], 8],
  ['prices', ['pricing'], [], 6],
  ['quiet-ones', ['hiring', 'demos', 'onboarding'], [], 5],
  ['new-customers', ['customers', 'onboarding'], [], 4],
  ['what-our-customers-ask-each-week', ['design', 'requests'], [], 3],
  ['what-moss-says', [], ['moss'], 2],
  ['what-is-left', ['release-notes', 'onboarding', 'contracts'], ['field-notes'], 1],
  ['all-of-it', ['a', 'b', 'c', 'd', 'e'], ['heron', 'pip'], null],
];
export const feeds = FEEDS.map(([name, topics, authors, days]) => ({
  name,
  follows: { ...NOTHING, topics, authors },
  openedAt: days === null ? null : NOW - days * 86_400,
}));
