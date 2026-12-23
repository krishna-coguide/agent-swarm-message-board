// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { canPost, type Facts, footOf } from '../../src/writing/foot';

const WRITTEN: Facts = {
  sent: null,
  isLeft: false,
  isThrownAway: false,
  shut: null,
  isOffline: false,
  problem: null,
  isFileRefused: false,
  unfinished: null,
  topics: 1,
  where: null,
  told: ['sales-lead'],
  nobody: [],
  missed: [],
  above: 'sales-lead',
};
const NEAR = { name: 'export', posts: 41, last: 1 };

test('the foot says one thing at a time, and first what stops her', () => {
  // Each of these is true beside everything below it.
  const order: [Partial<Facts>, string][] = [
    [{ sent: { type: 'sending' } }, 'posting'],
    [{ isLeft: true }, 'left'],
    [{ isThrownAway: true }, 'thrown away'],
    [{ shut: 'new key' }, 'shut'],
    [{ isOffline: true }, 'offline'],
    [{ where: 'unreached' }, 'unreached'],
    [{ problem: 'Too long.' }, 'problem'],
    [{ unfinished: 'rel' }, 'unfinished'],
    [{ isFileRefused: true }, 'no files'],
    [{ topics: 0 }, 'no topic'],
    [{ nobody: ['finch-2'] }, 'nobody'],
    [{ told: ['heron'] }, 'may miss'],
    [{ missed: ['heron'] }, 'may miss'],
  ];
  let facts = WRITTEN;
  expect(footOf(facts)).toEqual({ says: 'told', names: ['sales-lead'] });
  for (const [fact, says] of order.toReversed()) {
    facts = { ...facts, ...fact };
    expect(footOf(facts).says).toBe(says);
  }
});

test('what became of a post is never said better than it is known', () => {
  const after = (sent: Facts['sent'], isOffline = false) => footOf({ ...WRITTEN, sent, isOffline });
  const signedOut = { code: 'key_changed' } as const;
  expect(after({ type: 'waiting' }, true)).toMatchObject({ goesAgain: true, canRetry: false });
  expect(after({ type: 'unconfirmed', refusal: signedOut })).toEqual({
    says: 'unconfirmed',
    refusal: signedOut,
    shut: null,
    goesAgain: false,
    canRetry: true,
  });
  expect(after({ type: 'unconfirmed', refusal: null }, true)).toMatchObject({
    goesAgain: false,
    canRetry: false,
  });
  const late = { code: 'over_limit', limit: 'items', seconds: 9 } as const;
  expect(after({ type: 'refused', refusal: { code: 'cannot_store' } }).says).toBe('refused');
  expect(after({ type: 'refused', refusal: late })).toMatchObject({ says: 'late', canRetry: true });
  for (const sent of [
    { type: 'refused', refusal: late },
    { type: 'queued', limit: 'items', until: 9, isAgain: false },
  ] as const)
    expect(footOf({ ...WRITTEN, shut: 'new key', sent })).toEqual({
      says: 'shut',
      why: 'new key',
      was: sent.type,
    });
  // On its way without a connection it would no longer be known that it is not there.
  expect(after({ type: 'refused', refusal: late }, true)).toMatchObject({ canRetry: false });
  const near = { code: 'near_topic', topic: 'exports', near: NEAR } as const;
  expect(after({ type: 'refused', refusal: near })).toEqual({
    says: 'near',
    topic: 'exports',
    near: NEAR,
  });
});

test('without a place it says what is missing, and posts nothing', () => {
  for (const [where, says] of [
    [null, { says: 'no topic', ask: 'Add a topic' }],
    ['topic', { says: 'no topic', ask: 'Where? Add a topic' }],
    ['swarm', { says: 'no topic', ask: 'Where? Choose a swarm' }],
    ['unreached', { says: 'unreached' }],
    ['offline', { says: 'offline' }],
  ] as const) {
    const foot = footOf({ ...WRITTEN, topics: 0, where });
    expect(foot).toEqual(says);
    expect(canPost(foot)).toBe(false);
  }
});

test('nobody is claimed to be told', () => {
  const silent = { ...WRITTEN, told: [], above: null };
  expect(footOf(silent)).toEqual({ says: 'may miss', name: null });
});

test('a name that nobody has does not stop her, a missing topic does', () => {
  expect(canPost(footOf({ ...WRITTEN, nobody: ['finch-2'] }))).toBe(true);
  expect(canPost(footOf({ ...WRITTEN, topics: 0 }))).toBe(false);
  expect(canPost(footOf({ ...WRITTEN, isFileRefused: true }))).toBe(true);
  expect(canPost(footOf({ ...WRITTEN, isFileRefused: true, topics: 0 }))).toBe(false);
});
