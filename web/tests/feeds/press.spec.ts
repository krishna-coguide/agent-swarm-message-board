// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import examples from '../../../crates/wire/examples.json' with { type: 'json' };
import { NOTHING, plus, without } from '../../src/feeds/parts';
import { next, type Outcome, type Press, type Step } from '../../src/feeds/press';
import type { Follows } from '../../src/wire';
import { Feeds } from './feeds';

const about = (...topics: string[]): Follows => ({ ...NOTHING, topics });
const by = (...authors: string[]): Follows => ({ ...NOTHING, authors });
const many = (count: number, name = 'topic') =>
  about(...Array.from({ length: count }, (_, at) => `${name}-${at}`));
const EVERYTHING: Follows = { ...NOTHING, everything: true };

/** `meanwhile`: what somebody does in the terminal right before the call with this number. */
function run(feeds: Feeds, press: Press, meanwhile: Record<number, () => void> = {}) {
  const calls: Step[] = [];
  for (let going = press; calls.length < 9;) {
    const step = next(feeds, going, examples.limits);
    if (step.type !== 'step') return { calls, outcome: step };
    meanwhile[calls.length]?.();
    const answer = feeds.answer(step.call);
    if (answer && 'code' in answer) throw new Error(answer.code);
    calls.push(step.call);
    going = step.then;
  }
  throw new Error('no end to it');
}

const add = (parts: Follows): Step => ({ type: 'subscribe', name: 'morning', add: parts });
const takeOut = (parts: Follows): Step => ({
  type: 'unsubscribe',
  name: 'morning',
  remove: { type: 'parts', ...parts },
});
const END: Step = { type: 'unsubscribe', name: 'morning', remove: { type: 'whole' } };
const make = (wants: Follows): Press => ({ type: 'make', name: 'morning', wants });
const end = (saw: Follows): Press => ({ type: 'end', name: 'morning', saw });
const change = (saw: Follows, wants: Follows): Press => ({
  type: 'change',
  name: 'morning',
  saw,
  wants,
});
const done = (follows: Follows, isBack = false): Outcome => ({ type: 'done', follows, isBack });

const HERS = plus(about('releases'), by('heron'));
const WITH_PRICING = plus(HERS, about('pricing'));

const TABLE: [string, Follows | null, Press, Step[], Outcome][] = [
  ['a new one', null, make(HERS), [add(HERS)], done(HERS)],
  ['a new one that is there with her parts', HERS, make(HERS), [], done(HERS)],
  [
    'a new one whose name is there with others',
    about('pricing'),
    make(HERS),
    [],
    { type: 'taken', follows: about('pricing') },
  ],
  ['one word more', HERS, change(HERS, WITH_PRICING), [add(about('pricing'))], done(WITH_PRICING)],
  [
    'one word less',
    HERS,
    change(HERS, about('releases')),
    [takeOut(by('heron'))],
    done(about('releases')),
  ],
  [
    'one word for another: the new one comes first',
    HERS,
    change(HERS, plus(about('pricing'), by('heron'))),
    [add(about('pricing')), takeOut(about('releases'))],
    done(plus(by('heron'), about('pricing'))),
  ],
  [
    'all words for others',
    about('a'),
    change(about('a'), about('b')),
    [add(about('b')), takeOut(about('a'))],
    done(about('b')),
  ],
  [
    'changed when it has ended',
    null,
    change(HERS, WITH_PRICING),
    [],
    { type: 'ended', brings: WITH_PRICING },
  ],
  [
    'changed as somebody else has already',
    WITH_PRICING,
    change(HERS, WITH_PRICING),
    [],
    done(WITH_PRICING),
  ],
  [
    'changed when another word has come in',
    plus(HERS, about('nightly')),
    change(HERS, WITH_PRICING),
    [add(about('pricing'))],
    done(plus(plus(HERS, about('nightly')), about('pricing'))),
  ],
  [
    'the only word left is the one she takes out',
    by('heron'),
    change(HERS, about('releases')),
    [],
    { type: 'other', follows: by('heron') },
  ],
  [
    'nothing of what she saw is left',
    about('nightly'),
    change(HERS, WITH_PRICING),
    [],
    { type: 'other', follows: about('nightly') },
  ],
  [
    'more than fifty with what has come in',
    many(50),
    change(many(49), plus(many(49), about('pricing'))),
    [],
    { type: 'over', follows: many(50), whole: plus(many(50), about('pricing')) },
  ],
  [
    'at fifty, one for another',
    many(50),
    change(many(50), plus(without(many(50), about('topic-7')), about('pricing'))),
    [takeOut(about('topic-7')), add(about('pricing'))],
    done(plus(without(many(50), about('topic-7')), about('pricing'))),
  ],
  [
    'at fifty, "everything" has its place',
    many(50),
    change(many(50), plus(many(50), EVERYTHING)),
    [add(EVERYTHING)],
    done(plus(many(50), EVERYTHING)),
  ],
  ['ended', WITH_PRICING, end(HERS), [END], { type: 'ended', brings: WITH_PRICING }],
  ['ended when it has ended', null, end(HERS), [], { type: 'ended', brings: HERS }],
];

for (const [name, morning, press, calls, outcome] of TABLE) {
  test(name, () => {
    expect(run(new Feeds(morning && [['morning', morning]]), press)).toEqual({ calls, outcome });
  });
}

test('fifty for fifty others', () => {
  const feeds = new Feeds([['morning', many(50)]]);
  const { outcome } = run(feeds, change(many(50), many(50, 'other')));
  expect(outcome.type).toBe('done');
  const { topics = [] } = feeds.get('morning') ?? {};
  expect(topics.toSorted()).toEqual(many(50, 'other').topics.toSorted());
});

test('nineteen have a name, and following and the inbox are none of them', () => {
  const feeds = new Feeds();
  for (const name of ['following', 'inbox', ...many(18).topics]) feeds.set(name, HERS);
  expect(run(feeds, make(HERS)).outcome).toEqual(done(HERS));
  feeds.delete('morning');
  feeds.set('one-more', HERS);
  expect(run(feeds, make(HERS))).toEqual({ calls: [], outcome: { type: 'full', named: 19 } });
  // What comes back had its place, as long as Following has not taken it.
  const back: Press = { type: 'make', name: 'morning', wants: HERS, isBack: true };
  expect(run(feeds, back).outcome).toEqual({ type: 'full', named: 19 });
  feeds.delete('following');
  expect(run(feeds, back).outcome).toEqual(done(HERS));
});

test('it ends right before her word comes in: all of it comes back, and she hears of it', () => {
  const feeds = new Feeds([['morning', HERS]]);
  const { calls, outcome } = run(feeds, change(HERS, WITH_PRICING), {
    0: () => feeds.delete('morning'),
  });
  expect(calls).toEqual([add(about('pricing')), add(HERS)]);
  expect(outcome).toEqual(done(plus(about('pricing'), HERS), true));
});

test('it ends right before her word comes in, and somebody makes another one: it stays', () => {
  const feeds = new Feeds([['morning', HERS]]);
  const { calls, outcome } = run(feeds, change(HERS, WITH_PRICING), {
    0: () => feeds.set('morning', about('nightly')),
  });
  expect(calls).toEqual([add(about('pricing'))]);
  expect(outcome).toEqual({ type: 'other', follows: about('nightly', 'pricing') });
});

test('a word that somebody has taken out does not come back', () => {
  const feeds = new Feeds([['morning', about('b')]]);
  const { outcome } = run(feeds, change(about('a', 'b'), about('a', 'c')));
  expect(outcome).toEqual(done(about('c')));
});

test('somebody makes one with the same name right before hers', () => {
  const feeds = new Feeds();
  const { outcome } = run(feeds, make(HERS), {
    0: () => feeds.set('morning', about('nightly')),
  });
  expect(outcome).toEqual({ type: 'taken', follows: plus(about('nightly'), HERS) });
});
