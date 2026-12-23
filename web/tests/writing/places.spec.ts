// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import {
  isUnmoved,
  type Known,
  type Places,
  placesFor,
  rowOf,
  withLate,
} from '../../src/writing/places';

const swarm = (name: string, near: string[], others: string[] = []): Known => ({
  ...{ swarm: name, word: null, near, topics: [...near, ...others], wroteAt: 0 },
  ...{ isWhole: true, isLoaded: true },
});
const PLATFORM = swarm('platform', ['releases', 'customers', 'payments', 'web-ui'], ['web']);
const SUPPORT = swarm('support', ['promises', 'replies'], ['languages', 'payments', 'projects']);
const OFFICE = swarm('office', ['lease', 'kitchen']);
const ALL = [PLATFORM, SUPPORT, OFFICE];

/** Each swarm with its topics, and what is lit with a star. */
const said = ({ groups, lit }: Places) =>
  groups.map(({ swarm, word, topics }) => {
    const isLit = (topic: string) => lit?.swarm === swarm && lit.topic === topic;
    const names = topics.map((topic) => `${topic}${isLit(topic) ? '*' : ''}`);
    return [`${swarm}:`, ...(word ? [`(${word})`] : []), ...names].join(' ');
  });
const typing = (typed: string, known: Known[] = ALL, isExact = false) =>
  placesFor(known, typed, isExact, 0);

test('before she types nothing is lit, and each swarm has its nearest', () => {
  expect(said(typing(''))).toEqual([
    'platform: releases customers payments',
    'support: promises replies',
    'office: lease kitchen',
  ]);
});

test('lit is only what she has typed, and only if it is there once', () => {
  for (const [typed, shown] of [
    ['prom', ['support: promises*']],
    // Two of them.
    ['pro', ['support: promises projects']],
    ['payments', ['platform: payments', 'support: payments']],
    ['pay', ['platform: payments', 'support: payments']],
    // Typed whole, however many begin with it.
    ['web', ['platform: web* web-ui']],
    // Only a swarm.
    ['supp', ['support: promises replies languages payments projects']],
  ] as const)
    expect(said(typing(typed)), typed).toEqual(shown);
});

test('a name that is also the beginning of a swarm lights nothing', () => {
  expect(said(typing('off', [swarm('platform', ['offers']), OFFICE]))).toEqual([
    'platform: offers',
    'office: lease kitchen',
  ]);
});

test('a swarm out of reach is named and offers nothing', () => {
  const refused: Known = { ...swarm('support', []), word: 'new key' };
  const dropped: Known = { ...SUPPORT, word: 'no connection' };
  expect(said(typing('', [PLATFORM, refused]))[1]).toBe('support: (new key)');
  // Nobody knows its topics, and nothing can go there.
  expect(said(typing('payments', [PLATFORM, refused]))).toEqual(['platform: payments*']);
  // These are known, so the name is there twice.
  expect(said(typing('payments', [PLATFORM, dropped]))).toEqual([
    'platform: payments',
    'support: (no connection)',
  ]);
});

test('only one that is out of reach fits: the others can take her word, and it says why not', () => {
  const dropped: Known = { ...SUPPORT, word: 'no connection' };
  const crowded: Known = { ...SUPPORT, word: 'too many open' };
  for (const [what, typed, support] of [
    ['the topic is there', 'languages', dropped],
    ['she has begun its name', 'lang', dropped],
    ['her letters begin the name of the swarm', 'supp', crowded],
  ] as const) {
    const places = typing(typed, [PLATFORM, support, OFFICE]);
    expect(said(places), what).toEqual([
      `platform: ${typed}`,
      `support: (${support.word})`,
      `office: ${typed}`,
    ]);
    expect(places, what).toMatchObject({ lit: null, isNew: false, isHers: true });
  }
  // One in reach fits as well, and then only that is offered.
  expect(said(typing('pro', [swarm('platform', ['prose']), dropped, OFFICE]))).toEqual([
    'platform: prose',
    'support: (no connection)',
  ]);
});

test('while not all topics are there nothing is lit', () => {
  const more = { ...OFFICE, isWhole: false };
  expect(said(typing('prom', [PLATFORM, SUPPORT, more]))).toEqual(['support: promises']);
  expect(typing('zebra', [PLATFORM, more]).isNew).toBe(false);
  // Also if nothing can go there: the same name may be among those that were not sent.
  const dropped: Known = { ...more, word: 'no connection' };
  expect(said(typing('prom', [SUPPORT, dropped]))).toEqual(['support: promises']);
});

test('a new topic is offered in each swarm that lets her in, the others say why not', () => {
  const refused: Known = { ...swarm('support', []), word: 'closed' };
  expect(said(typing('zebra', [PLATFORM, refused, OFFICE]))).toEqual([
    'platform: zebra',
    'support: (closed)',
    'office: zebra',
  ]);
  // One of them has it, and yet nothing can go there.
  const dropped: Known = { ...PLATFORM, word: 'no connection' };
  expect(said(typing('releases', [dropped, refused]))).toEqual([
    'platform: (no connection)',
    'support: (closed)',
  ]);
  // It begins like others, so she has to say that she means no longer one.
  expect(said(typing('rel'))).toEqual(['platform: releases*']);
  const exact = typing('rel', ALL, true);
  expect(said(exact)).toEqual(['platform: rel', 'support: rel', 'office: rel']);
  expect(exact.isNew).toBe(true);
  expect(typing('payments', ALL, true).isNew).toBe(false);
});

test('a topic is new only if each of her swarms has said that it is not there', () => {
  const nothing = swarm('support', []);
  for (const [what, support, isNew] of [
    ['it answers', SUPPORT, true],
    ['it answers and has none at all', nothing, true],
    ['it answers and has this one', swarm('support', ['zebra']), false],
    ['too many open, and it has sent nothing', { ...nothing, word: 'too many open' }, false],
    ['closed', { ...nothing, word: 'closed' }, false],
    // The topic may have come since.
    ['its line has dropped', { ...SUPPORT, word: 'no connection' }, false],
  ] as const)
    expect(typing('zebra', [PLATFORM, support], true).isNew, what).toBe(isNew);
});

test('of more than five swarms those stand there that she wrote in last, in the order of the side', () => {
  const seven = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((name, at) => {
    return { ...swarm(name, [`in-${name}`]), wroteAt: [5, 0, 7, 1, 9, 2, 3][at] ?? 0 };
  });
  const shown = typing('', seven).groups.map(({ swarm }) => swarm);
  expect(shown).toEqual(['a', 'c', 'e', 'f', 'g']);
  expect(said(typing('in-b', seven))).toEqual(['b: in-b*']);
});

test('where there is no room each swarm has fewer, and one always', () => {
  const lengths = (typed: string, less: number) =>
    placesFor(ALL, typed, false, less).groups.map(({ topics }) => topics.length);
  expect(lengths('', 1)).toEqual([2, 2, 2]);
  expect(lengths('', 9)).toEqual([1, 1, 1]);
  expect(lengths('supp', 1)).toEqual([4]);
});

test('in the row of a phone each swarm has its first before any has its second', () => {
  const refused: Known = { ...swarm('support', []), word: 'new key' };
  const row = (known: Known[], most: number) =>
    rowOf(typing('', known).groups, most).map(({ swarm, topics }) => [swarm, ...topics].join(' '));
  expect(row(ALL, 4)).toEqual(['platform releases customers', 'support promises', 'office lease']);
  // However little room there is, none is missing.
  expect(row(ALL, 2)).toEqual(['platform releases', 'support promises', 'office lease']);
  expect(row([PLATFORM, refused, OFFICE], 4)).toEqual([
    'platform releases customers',
    'support',
    'office lease',
  ]);
});

test('one that has come back is shown at once only if nothing she can press moves, nor Enter takes another', () => {
  const out = (one: Known): Known => ({ ...one, word: 'no connection' });
  const [platform, support, office] = [out(PLATFORM), out(SUPPORT), out(OFFICE)];
  const empty = swarm('platform', []);
  const [late, old] = [swarm('platform', ['refunds-late']), swarm('office', ['refunds-old'])];
  const refunds = swarm('support', ['refunds']);
  const refused: Known = { ...swarm('support', []), word: 'new key' };
  // Before and after, in the list and in a row with room for so many.
  for (const [what, typed, before, after, inList, most, inRow] of [
    ['none to press yet', 'zebra', [platform, support], [PLATFORM, support], true, 9, true],
    ['behind all', 'zebra', [PLATFORM, support], [PLATFORM, SUPPORT], true, 9, true],
    ['before one', 'zebra', [platform, SUPPORT], [PLATFORM, SUPPORT], false, 9, false],
    ['between two', '', [PLATFORM, support, OFFICE], ALL, false, 9, false],
    ['behind all, and another stays out', '', [PLATFORM, SUPPORT, office], ALL, true, 9, true],
    // "payments" would fall off the end.
    ['no room for all', '', [PLATFORM, support], [PLATFORM, SUPPORT], true, 4, false],
    ['room for the first of each', '', [PLATFORM, support], [PLATFORM, SUPPORT], true, 2, true],
    // Only there does its word take a place of its own.
    ['with no topic', '', [out(empty), SUPPORT], [empty, SUPPORT], true, 9, false],
    // Her Enter may be on its way.
    ['Enter would take another', 'refunds', [late, refused], [late, refunds], false, 9, false],
    ['two begin so', 'refunds', [late, old, refused], [late, old, refunds], false, 9, false],
    ['Enter takes the same', 'refunds-l', [late, refused], [late, refunds], true, 9, true],
    // Then only that one would be offered.
    ['the only one that has it', 'lang', [PLATFORM, support], [PLATFORM, SUPPORT], false, 9, false],
  ] as const) {
    const [was, is] = [typing(typed, [...before]), typing(typed, [...after])];
    expect(isUnmoved(was, is, false), `${what}, list`).toBe(inList);
    const row = ({ groups, lit }: Places) => ({ groups: rowOf(groups, most), lit });
    expect(isUnmoved(row(was), row(is), true), `${what}, row`).toBe(inRow);
  }
});

const slow = (name: string): Known => ({ ...swarm(name, []), isWhole: false, isLoaded: false });

test('a slow one stands last and says so, and nothing is lit as long as it does', () => {
  expect(said(typing('', [slow('atlas'), PLATFORM, slow('data'), OFFICE]))).toEqual([
    'platform: releases customers payments',
    'office: lease kitchen',
    'atlas: (loading)',
    'data: (loading)',
  ]);
  expect(said(typing('lease', [slow('atlas'), OFFICE]))).toEqual([
    'office: lease',
    'atlas: (loading)',
  ]);
  const unheard = typing('zebra', [slow('atlas'), OFFICE]);
  expect(said(unheard)).toEqual(['office: zebra', 'atlas: (loading)']);
  expect(unheard.isNew).toBe(false);
  expect(said(typing('zebra', [slow('atlas')]))).toEqual(['atlas: (loading)']);
});

test('what a slow one brings stands behind the others, which stay as they are', () => {
  const atlas = swarm('atlas', ['promises', 'lease-of-atlas']);
  const refused: Known = { ...swarm('atlas', []), word: 'new key' };
  for (const [what, typed, others, late, shown] of [
    [
      'before she types',
      '',
      [OFFICE],
      [atlas],
      ['office: lease kitchen', 'atlas: promises lease-of-atlas'],
    ],
    // They offer it as a new one, and she has to say which she means.
    [
      'only it has her word',
      'promises',
      [PLATFORM, OFFICE],
      [atlas],
      ['platform: promises', 'office: promises', 'atlas: promises'],
    ],
    [
      'only it has one that begins so',
      'prom',
      [OFFICE],
      [atlas],
      ['office: prom', 'atlas: promises'],
    ],
    ['it has nothing that fits', 'kitchen', [OFFICE], [atlas], ['office: kitchen*']],
    [
      'one there begins so',
      'lease',
      [OFFICE],
      [atlas],
      ['office: lease*', 'atlas: lease-of-atlas'],
    ],
    ['it has it too', 'promises', [SUPPORT], [atlas], ['support: promises', 'atlas: promises']],
    ['nobody has it', 'zebra', [OFFICE], [atlas], ['office: zebra', 'atlas: zebra']],
    ['all were slow', 'prom', [], [atlas], ['atlas: promises*']],
    ['it is out of reach', 'lease', [OFFICE], [refused], ['office: lease*', 'atlas: (new key)']],
    [
      'another one is still slow',
      'kitchen',
      [OFFICE, slow('data')],
      [atlas],
      ['office: kitchen', 'data: (loading)'],
    ],
    [
      'two, as they came',
      'pro',
      [slow('data')],
      [SUPPORT, atlas],
      ['support: promises projects', 'atlas: promises', 'data: (loading)'],
    ],
  ] as const) {
    const standing = typing(typed, [...others]);
    expect(said(withLate(standing, others, late, typed, false, 0)), what).toEqual(shown);
  }
});
