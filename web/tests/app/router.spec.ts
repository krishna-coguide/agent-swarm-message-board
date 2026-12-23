// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import {
  addressOf,
  besideAll,
  inboxOf,
  newPostAmong,
  newPostIn,
  pageAt,
  type Page,
  searchIn,
  sentPostAmong,
  topicsOf,
  type View,
  wayInto,
} from '../../src/router';

const at = (address: string): Page => pageAt(new URL(address, 'http://localhost'));

test('every place has one address, and the address leads back to it', () => {
  const views: [string, View][] = [
    ['/s/atlas/', { source: { type: 'swarm' }, words: '', item: null }],
    ['/s/atlas/inbox?item=52', { source: { type: 'inbox' }, words: '', item: 52 }],
    ['/s/atlas/topic/q3?item=7', { source: { type: 'topic', name: 'q3' }, words: '', item: 7 }],
    ['/s/atlas/by/wren-2', { source: { type: 'author', name: 'wren-2' }, words: '', item: null }],
    [
      '/s/atlas/following?item=7',
      { source: { type: 'subscription', name: 'following' }, words: '', item: 7 },
    ],
    [
      '/s/atlas/feed/morning',
      { source: { type: 'subscription', name: 'morning' }, words: '', item: null },
    ],
    [
      '/s/atlas/?words=50%25+off+%26',
      { source: { type: 'swarm' }, words: '50% off &', item: null },
    ],
  ];
  for (const [address, view] of views) {
    expect(addressOf('atlas', view)).toBe(address);
    expect(at(address)).toEqual({ type: 'window', swarm: 'atlas', view });
  }
  expect(at(topicsOf('atlas'))).toEqual({ type: 'topics', swarm: 'atlas' });
  for (const about of [null, 52])
    for (const topic of [null, 'refund-rules']) {
      const page = { type: 'new', swarm: 'atlas', about, topic, sent: null };
      expect(at(newPostIn('atlas', about, topic))).toEqual(page);
    }
});

test('the doors, and what is no page', () => {
  expect(at('/s/atlas?item=52')).toEqual(at('/s/atlas/?item=52'));
  expect(at('/enter')).toEqual({ type: 'door', swarm: null });
  expect(at('/s/atlas/enter')).toEqual({ type: 'door', swarm: 'atlas' });
  for (const address of ['/s/Atlas/', '/s//', '/else?at=1'])
    expect(at(address), address).toEqual({ type: 'unknown', lost: `localhost${address}` });
  const feed = { source: { type: 'swarm' }, words: '', item: null };
  for (const address of ['/s/atlas/topic/', '/s/atlas/b/c', '/s/atlas/feed/following']) {
    const view = { ...feed, lost: `localhost${address}` };
    expect(at(address), address).toEqual({ type: 'window', swarm: 'atlas', view });
  }
  expect(at('/s/atlas/?item=1e3')).toMatchObject({ view: { item: null } });
});

test('an address without a swarm leads into the one it names, or into the last one', () => {
  const into = (address: string, last: string | null) =>
    wayInto(new URL(address, 'http://localhost'), last, ['atlas']);
  const ways: [string, string | null, string | null][] = [
    ['/', 'atlas', '/s/atlas/'],
    ['/', null, '/enter'],
    ['/inbox', 'atlas', '/s/atlas/inbox'],
    ['/?words=50%25+off', 'atlas', '/s/atlas/?words=50%25+off'],
    ['/?in=support&item=52', 'atlas', '/s/support/?item=52'],
    ['/?in=support&item=52', null, '/s/support/?item=52'],
    ['/inbox?in=support&item=52&file=2#yours', null, '/s/support/inbox?item=52&file=2#yours'],
    // Nobody can say in which swarm that is.
    ['/?item=52', 'atlas', '/s/atlas/'],
    ['/?in=No+swarm&item=52', 'atlas', '/s/atlas/'],
    ['/enter', 'atlas', null],
    ['/s/support/?in=atlas', 'atlas', null],
  ];
  for (const [address, last, way] of ways) expect(into(address, last), address).toBe(way);
});

test('with several swarms the feed is a page of all of them, and says of what is open where it is', () => {
  const into = (address: string, mine = ['atlas', 'support']) =>
    wayInto(new URL(address, 'http://localhost'), 'atlas', mine);
  const stays: [string, object][] = [
    ['/', { words: '', open: null }],
    ['/?item=52', { words: '', open: null }],
    [besideAll('', 'support'), { words: '', open: null, kept: 'support' }],
    [besideAll('', 'support', 52), { words: '', open: { swarm: 'support', item: 52 } }],
    ['/?in=support&item=52&file=2', { words: '', open: { swarm: 'support', item: 52 }, file: 2 }],
    [besideAll('50% off'), { words: '50% off', open: null }],
    [besideAll('late', 'support', 52), { words: 'late', open: { swarm: 'support', item: 52 } }],
  ];
  for (const [address, page] of stays) {
    expect(into(address), address).toBe(null);
    expect(at(address), address).toEqual({ type: 'all', list: 'feed', kept: null, ...page });
  }
  // That one is not hers, and its door says so.
  expect(into('/?in=office&item=52')).toBe('/s/office/?item=52');
  expect(into('/?words=late&in=support')).toBe('/s/support/?words=late');
  // Without a post it is one she has signed out of.
  expect(into('/?in=office')).toBe('/');
  expect(into('/?in=office', ['atlas'])).toBe('/s/atlas/');
  expect(into('/?in=office', [])).toBe('/s/office/');
});

test('somebody has an address among all swarms, and it names his', () => {
  const into = (address: string, mine = ['atlas', 'support']) =>
    wayInto(new URL(address, 'http://localhost'), 'atlas', mine);
  expect(into('/by/heron?in=support&item=3')).toBe(null);
  expect(at('/by/heron?in=support&item=3')).toEqual({
    ...{ type: 'person', swarm: 'support', name: 'heron', item: 3 },
  });
  // Who is meant only she can say.
  expect(into('/by/heron')).toBe('/?words=heron');
  expect(into('/by/heron', ['atlas'])).toBe('/s/atlas/by/heron');
  expect(into('/by/heron', [])).toBe('/enter');
  // With one swarm there is nothing to read together, and one that is not hers has a door.
  expect(into('/by/heron?in=atlas&item=3', ['atlas'])).toBe('/s/atlas/by/heron?item=3');
  expect(into('/by/heron?in=office')).toBe('/s/office/by/heron');
});

test('the Inbox of all swarms has an address beside none of them, and beside each', () => {
  const into = (address: string, mine = ['atlas', 'support']) =>
    wayInto(new URL(address, 'http://localhost'), 'atlas', mine);
  const open = { swarm: 'support', item: 52 };
  expect(at(inboxOf(null))).toEqual({
    type: 'all',
    list: 'inbox',
    words: '',
    open: null,
    kept: null,
  });
  expect(at(inboxOf(null, 'support'))).toMatchObject({ list: 'inbox', kept: 'support' });
  expect(at(inboxOf(null, 'support', 52))).toMatchObject({ type: 'all', list: 'inbox', open });
  const inbox = { source: { type: 'inbox' }, words: '', item: null };
  const beside = { type: 'window', swarm: 'atlas', view: inbox };
  expect(at(inboxOf('atlas', 'support', 52))).toEqual({ ...beside, elsewhere: open });
  expect(at(inboxOf('atlas', 'atlas', 7))).toEqual({ ...beside, view: { ...inbox, item: 7 } });
  // Her own words in it, if it is closed.
  expect(at(inboxOf('atlas', 'support'))).toEqual({ ...beside, kept: 'support' });
  for (const address of [
    '/inbox',
    '/s/atlas/inbox?in=support',
    '/inbox?in=support&item=52',
    '/s/atlas/inbox?in=support&item=52',
  ])
    expect(into(address), address).toBe(null);
  // Of one that is not hers, or if she has only one.
  const file = '&file=2#yours';
  for (const address of ['/inbox?in=office&item=52', '/s/atlas/inbox?in=office&item=52'])
    expect(into(address + file), address).toBe(`/s/office/inbox?item=52${file}`);
  expect(into('/s/atlas/inbox?in=atlas&item=7')).toBe('/s/atlas/inbox?item=7');
  expect(into('/s/atlas/inbox?in=office')).toBe('/s/atlas/inbox');
  expect(into('/inbox?in=office')).toBe('/inbox');
  expect(into('/inbox', ['atlas'])).toBe('/s/atlas/inbox');
});

test('a search through all swarms has an address in the one she is in', () => {
  const into = (address: string, mine = ['atlas', 'support']) =>
    wayInto(new URL(address, 'http://localhost'), 'atlas', mine);
  const view = { source: { type: 'swarm' }, words: '50% off', item: null };
  const search = { type: 'window', swarm: 'atlas', view, isInAll: true };
  const open = { swarm: 'support', item: 52 };
  const other = searchIn('atlas', '50% off', 'support', 52);
  expect(at(searchIn('atlas', '50% off'))).toEqual(search);
  expect(at(other)).toEqual({ ...search, elsewhere: open });
  expect(at(searchIn('atlas', '50% off', 'atlas', 7))).toEqual({
    ...search,
    view: { ...view, item: 7 },
  });
  expect(into(other)).toBe(null);
  // In only one swarm, without words, or with something open in one that is not hers.
  const file = '&item=52&file=2#yours';
  expect(into(`/s/atlas/search?words=late${file}`, ['atlas'])).toBe(`/s/atlas/?words=late${file}`);
  expect(into('/s/atlas/search')).toBe('/s/atlas/');
  expect(into(`/s/atlas/search?words=late&in=office${file}`)).toBe(`/s/office/?words=late${file}`);
  // Before, it was a search in this one alone.
  expect(at('/s/atlas/?words=late')).not.toHaveProperty('isInAll');
});

test('a new post has a page without a swarm only as long as there are several', () => {
  const open = { swarm: 'support', item: 52 };
  const ways: [string, object, string][] = [
    [newPostAmong(null), { open: null, sent: null }, '/s/atlas/new'],
    // What was open is of a swarm that she has left.
    [newPostAmong(open), { open, sent: null }, '/s/atlas/new'],
    [
      newPostAmong({ swarm: 'atlas', item: 7 }),
      { open: { swarm: 'atlas', item: 7 } },
      '/s/atlas/new?item=7',
    ],
    [sentPostAmong('one'), { open: null, sent: 'one' }, '/s/atlas/new?sent=one'],
  ];
  for (const [address, page, alone] of ways) {
    const url = new URL(address, 'http://localhost');
    expect(at(address), address).toMatchObject({ type: 'newAmong', ...page });
    expect(wayInto(url, 'atlas', ['atlas', 'support']), address).toBe(null);
    expect(wayInto(url, 'atlas', ['atlas']), address).toBe(alone);
  }
  const nobody = (address: string) => wayInto(new URL(address, 'http://localhost'), null, []);
  expect(nobody(newPostAmong(null))).toBe('/enter');
  expect(nobody(newPostAmong(open))).toBe('/s/support/new?item=52');
});
