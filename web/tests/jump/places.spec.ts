// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import {
  elsewhere,
  type Known,
  lettersIn,
  members,
  type Place,
  places,
} from '../../src/jump/places';

const place = (kind: Place['kind'], name: string, swarm = 'platform'): Place => ({
  kind,
  name,
  swarm,
});
const topicIn = (name: string, posts: number, swarm = 'platform') => ({ name, posts, swarm });

/** How many posts were ever written there. */
const POSTS: Record<string, number> = {
  payments: 212,
  refunds: 96,
  customers: 77,
  incidents: 64,
  releases: 52,
  requests: 41,
  help: 19,
  storage: 13,
  invoices: 10,
  returns: 9,
  backups: 7,
  regions: 6,
};
const NAMES = `payments refunds customers incidents releases requests help storage invoices returns
  backups regions chargebacks dark-mode dashboards data-quality feedback indexes intl
  password-reset rollback stock tokens tooltips`.split(/\s+/);

const ME = place('member', 'dana');
const KNOWN: Known = {
  hers: [
    place('topic', 'releases'),
    place('topic', 'customers'),
    place('member', 'heron'),
    place('feed', 'reading'),
    place('swarm', 'platform'),
    place('swarm', 'support', 'support'),
    place('swarm', 'office', 'office'),
  ],
  pages: [
    place('inbox', 'Inbox'),
    place('all', 'Feed'),
    place('following', 'Following'),
    place('topics', 'All topics'),
    ME,
  ],
  topics: NAMES.map((name) => topicIn(name, POSTS[name] ?? 0)),
};
const namesOf = (typed: string, known = KNOWN) => places(typed, known).map(({ name }) => name);

test('the letters lead to a place, whole names before parts, hers before the others', () => {
  const re = ['releases', 'reading', 'refunds', 'requests', 'returns', 'regions', 'password-reset'];
  const table: Record<string, string[]> = {
    r: [
      'releases',
      'reading',
      'refunds',
      'requests',
      'returns',
      'regions',
      'rollback',
      'password-reset',
    ],
    re,
    he: ['heron', 'help'],
    in: ['Inbox', 'incidents', 'invoices', 'indexes', 'intl'],
    fo: ['Following'],
    to: ['All topics', 'tokens', 'tooltips'],
    da: ['dana', 'dark-mode', 'dashboards', 'data-quality'],
    // Two letters from the middle count only if nothing begins so.
    nd: ['refunds', 'indexes'],
    unds: ['refunds'],
    refunds: ['refunds'],
    // From three letters on a name counts that only contains them, but after all others.
    sto: ['storage', 'stock', 'customers'],
    back: ['backups', 'chargebacks', 'feedback', 'rollback'],
    // Nobody looks for a page by the middle of its name.
    box: [],
    ' RE ': re,
    'all t': ['All topics'],
    '': [],
    ' ': [],
    '\u05d0\u05d1': [],
  };
  for (const [typed, names] of Object.entries(table)) {
    expect(namesOf(typed), `"${typed}"`).toEqual(names);
  }
});

test('an exact name comes before what is hers', () => {
  const known = { ...KNOWN, topics: [...KNOWN.topics, topicIn('release', 1)] };
  expect(namesOf('release', known)).toEqual(['release', 'releases']);
});

test('of another swarm one topic fits best, also if one here has the same name', () => {
  const topics = [
    topicIn('kitchen', 3, 'office'),
    topicIn('replies', 80, 'support'),
    topicIn('refund-calls', 90, 'support'),
    topicIn('returns', 2, 'office'),
  ];
  expect(elsewhere('re', topics)[0]).toEqual(place('topic', 'refund-calls', 'support'));
  expect(elsewhere('returns', topics)[0]).toEqual(place('topic', 'returns', 'office'));
  expect(elsewhere('xq', topics)).toEqual([]);
  // Or it would stand before a member whose name begins so.
  expect(elsewhere('he', topics)).toEqual([]);
  expect(elsewhere('unds', [topicIn('refunds', 3, 'office')])).toEqual([]);
});

test('below the places stand the members, whoever found no room above first', () => {
  const names = ['kestrel-care', 'kestrel-db', 'kestrel-ops', 'kestrel-qa'];
  const follows = ['kestrel-db', 'old-kestrel'].map((name) => place('member', name));
  const found = places('kestrel', { hers: follows, pages: [], topics: [] });
  const called = (...names: string[]) => names.map((name) => place('member', name));
  const below = (shown: Place[]) =>
    members('kestrel', called(...names), found, shown).map(({ name }) => name);
  expect(below(found)).toEqual(['kestrel-care', 'kestrel-ops', 'kestrel-qa']);
  // No room among the places, and the server does not find him by a later part.
  expect(below(found.slice(0, 1))).toEqual([
    'old-kestrel',
    ...names.filter((name) => name !== 'kestrel-db'),
  ]);
  const exact = members('kestrel', called('kestrel', ...names), found, found.slice(0, 1));
  expect(exact[0]?.name).toBe('kestrel');
  // Her own page is no exception. In support that is somebody else, and she has another name.
  const others = ['dana', 'dana-2'].map((name) => place('member', name, 'support'));
  expect(members('d', [ME, ...others], [ME], [ME])).toEqual(others);
  expect(members('d', [ME, ...others], [ME], [])).toEqual([ME, ...others]);
});

test('the letters are marked where they were found', () => {
  expect(lettersIn('Inbox', ' IN')).toEqual(['', 'In', 'box']);
  expect(lettersIn('All topics', 'to')).toEqual(['All ', 'to', 'pics']);
  expect(lettersIn('uploads-load', 'load')).toEqual(['uploads-', 'load', '']);
  expect(lettersIn('refunds', 'unds')).toEqual(['ref', 'unds', '']);
  expect(lettersIn('refunds', 'load')).toEqual(['refunds', '', '']);
});
