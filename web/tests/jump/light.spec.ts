// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { isDeepStrictEqual } from 'node:util';
import { expect, test } from '@playwright/test';
import { asksPosts, follow, type Goal, type Light, litIn, type Now } from '../../src/jump/light';
import type { Known, Place } from '../../src/jump/places';

const place = (kind: Place['kind'], name: string, swarm = 'platform'): Place => ({
  kind,
  name,
  swarm,
});
const topicIn = (name: string, swarm = 'platform') => ({ name, posts: 1, swarm });

const ME = place('member', 'dana');
const RELEASES = place('topic', 'releases');
const KNOWN: Known = {
  hers: [RELEASES, place('member', 'heron')],
  pages: [place('inbox', 'Inbox'), ME],
  topics: ['refunds', 'releases', 'kitchens'].map((name) => topicIn(name)),
};

/** Nothing has come yet. */
const begun = (typed: string, stood: Goal | null): Now => ({
  typed,
  address: '/s/platform/',
  act: null,
  isInField: true,
  me: ME,
  hasLine: true,
  known: null,
  hasAllTopics: false,
  older: null,
  names: null,
  others: [],
  awaitsOthers: true,
  below: null,
  stood: stood && { typed, found: stood },
});

type Step = Partial<Now>;
type Case = {
  typed: string;
  older?: string;
  names?: string[];
  others?: string[];
  below?: Goal[];
  /** She comes Back, and this was lit. */
  stood?: Goal;
  /** What is lit, and where Enter leads. */
  to: Goal | null;
};

const post = (item: number) => ({ kind: 'post', item, swarm: 'platform' }) as const;
const POSTS = [post(52), post(40)];

const answersTo = ({ typed, older, names = [], others = [], below = POSTS }: Omit<Case, 'to'>) => ({
  known: { known: KNOWN },
  older: { older: { typed, found: older ?? null } },
  names: { names: { typed, found: names } },
  others: { others: others.map((name) => topicIn(name, 'support')), awaitsOthers: false },
  below: { below: { typed, found: below } },
});

const ordersOf = <T>(all: T[]): T[][] =>
  all.length < 2
    ? [all]
    : all.flatMap((one, at) => ordersOf(all.toSpliced(at, 1)).map((rest) => [one, ...rest]));

const insertAt = <T>(all: T[], at: number, ...more: T[]) => all.toSpliced(at, 0, ...more);

/** What the page shows after each step. */
function run(typed: string, steps: Step[], stood: Goal | null = null): Light[] {
  let now = begun(typed, stood);
  let light = follow(null, now);
  return [
    light,
    ...steps.map((step) => {
      now = { ...now, ...step };
      light = follow(light, now);
      // The page may ask as often as it likes, and has gone only once.
      const again = follow(light, now);
      if (again.goes !== light.goes || !isDeepStrictEqual(again, light)) throw new Error('changed');
      return light;
    }),
  ];
}

const ledTo = (lights: Light[]) =>
  [...new Set(lights.map(({ goes }) => goes))].flatMap((goes) => (goes ? [goes.to] : []));
const enter = (): Step => ({ act: { type: 'enter' } });

const kestrel = place('member', 'kestrel-care');
const CASES: Record<string, Case> = {
  'hers before what is loud': {
    typed: 're',
    names: ['reed-9'],
    others: ['re'],
    to: RELEASES,
  },
  'a place before a member with exactly the name': {
    typed: 'refund',
    names: ['refund'],
    older: 'refund',
    to: place('topic', 'refunds'),
  },
  'only a member': { typed: 'kes', names: ['kestrel-care', 'kestrel-db'], to: kestrel },
  'a member and a topic of another swarm': {
    typed: 'kes',
    names: ['kestrel-care'],
    others: ['kestrels'],
    to: place('topic', 'kestrels', 'support'),
  },
  'a member with exactly the name, and another swarm': {
    typed: 'kestrel',
    names: ['kestrel', 'kestrel-care'],
    others: ['kestrels'],
    to: place('member', 'kestrel'),
  },
  'three with exactly the name': {
    typed: 'billing',
    older: 'billing',
    names: ['billing', 'billing-bot'],
    others: ['billing'],
    to: place('topic', 'billing'),
  },
  'only posts': { typed: 'invoice', to: post(52) },
  'no posts on this page': {
    typed: 'invoice',
    below: [{ kind: 'search' }],
    to: { kind: 'search' },
  },
  'Back to a place': {
    typed: 're',
    stood: place('topic', 'refunds'),
    to: place('topic', 'refunds'),
  },
  'Back to an older topic': {
    typed: 'refund',
    older: 'refund',
    stood: place('topic', 'refund'),
    to: place('topic', 'refund'),
  },
  'Back to a member': {
    typed: 're',
    names: ['reed-9'],
    stood: place('member', 'reed-9'),
    to: place('member', 'reed-9'),
  },
  'Back to a post': { typed: 're', stood: post(40), to: post(40) },
  'Back to a topic of another swarm': {
    typed: 're',
    others: ['replies'],
    stood: place('topic', 'replies', 'support'),
    to: place('topic', 'replies', 'support'),
  },
  'Back to a post that is gone': { typed: 're', stood: post(7), to: RELEASES },
  'Back to a member who is gone': { typed: 're', stood: place('member', 'reed-9'), to: RELEASES },
  nothing: { typed: 'xq', below: [], to: null },
};

for (const [name, one] of Object.entries(CASES)) {
  const goal = one.to === null ? [] : [one.to];
  const orders = ordersOf<Step>(Object.values(answersTo(one)));
  const runs = (steps: Step[]) => run(one.typed, steps, one.stood);
  const saysOf = (steps: Step[]) => steps.map((step) => Object.keys(step)[0]).join(', ');

  test(`in every order the same place: ${name}`, () => {
    const wrong = orders.flatMap((steps) => {
      const lit = runs(steps).map(litIn);
      const shown = lit.filter((place, at) => place !== lit[at - 1]);
      // Once it is lit it stands.
      const isRight = isDeepStrictEqual(shown, [null, ...goal]);
      const led = [...steps, null].map((_, at) => ledTo(runs(insertAt(steps, at, enter()))));
      return isRight && led.every((to) => isDeepStrictEqual(to, goal)) ? [] : saysOf(steps);
    });
    expect(wrong).toEqual([]);
  });

  test(`an Enter that waits ends with whatever happens: ${name}`, () => {
    const happens: Step[][] = [
      [{ act: { type: 'other' } }],
      [{ isInField: false }, { isInField: true }],
      [{ hasLine: false }, { hasLine: true }],
      [{ address: '/s/platform/inbox' }],
      [{ typed: `${one.typed}q` }],
    ];
    const wrong = orders.flatMap((steps) =>
      [...steps, null].flatMap((_, at) => {
        const first = [...steps.slice(0, at), enter()];
        const isWaiting = runs(first).at(-1)?.isWaiting;
        return happens.flatMap((then) => {
          const all = [...first, ...then, ...steps.slice(at)];
          const isRight = isDeepStrictEqual(ledTo(runs(all)), isWaiting ? [] : goal);
          return isRight ? [] : saysOf(all);
        });
      }),
    );
    expect(wrong).toEqual([]);
  });
}

/** After the last step. */
const ends = (typed: string, steps: Step[]) => run(typed, steps).at(-1);

const kes = answersTo({ typed: 'kes', names: ['kestrel-care'] });

test('without a line a place is found, and an Enter that finds none does not wait', () => {
  const off: Step = { hasLine: false };
  expect(ledTo(run('re', [off, kes.known, enter()]))).toEqual([RELEASES]);
  const back = [off, kes.known, kes.others, enter(), { hasLine: true }, kes.older, kes.names];
  expect(ledTo(run('kes', back))).toEqual([]);
  // Nobody had been asked, so it was not decided yet.
  expect(ends('kes', back)?.first).toEqual(kestrel);
  // Something of hers may fit.
  const { below } = answersTo({ typed: 're' });
  expect(ledTo(run('re', [below, off, enter()]))).toEqual([]);
});

test('what comes after the decision never takes the light', () => {
  // Support could not be reached, and is back.
  const late: Step = { others: [topicIn('kes', 'support')] };
  expect(ledTo(run('kes', [...Object.values(kes), late, enter()]))).toEqual([kestrel]);
  const recipes = { ...KNOWN, hers: [place('topic', 'recipes'), ...KNOWN.hers] };
  const [, first, second] = run('re', [kes.known, { known: recipes }]);
  expect(second).toEqual(first);
  const { below, ...invoice } = answersTo({ typed: 'invoice' });
  // Neither a place nor a member was found, and the posts are still on their way.
  const invoices = { others: [topicIn('invoices', 'support')] };
  const newer = { below: { typed: 'invoice', found: [post(60), ...POSTS] } };
  const lights = run('invoice', [...Object.values(invoice), invoices, below, newer, enter()]);
  expect(ledTo(lights)).toEqual([post(52)]);
});

test('an answer for other letters counts for nothing', () => {
  const old: Step = { names: { typed: 'ke', found: ['kea'] } };
  const light = ends('kes', [kes.known, kes.older, kes.others, old, enter()]);
  expect(light).toMatchObject({ first: null, isWaiting: true });
});

test('Enter goes where an arrow has led, and Back finds that row again', () => {
  const { known, below } = answersTo({ typed: 're' });
  const refunds = place('topic', 'refunds');
  for (const goal of [refunds, post(40)]) {
    const reach: Step = { act: { type: 'reach', goal } };
    expect(ledTo(run('re', [known, below, reach, enter()]))).toEqual([goal]);
    const back = [{ stood: { typed: 're', found: goal } }, below];
    // She has followed it meanwhile.
    const follows = { ...KNOWN, hers: [...KNOWN.hers, refunds] };
    expect(ends('re', [...back, { known: follows }])).toMatchObject({ reached: goal });
    // The next letter lights the first again.
    expect(ends('re', [...back, known, { typed: 'r' }])).toMatchObject({
      reached: null,
      first: RELEASES,
    });
  }
});

test('Back waits only for a row that can still come', () => {
  const { known, older, names, others } = answersTo({ typed: 'r' });
  // One letter that leads somewhere asks for no posts.
  const all = [known, older, names, others];
  expect(run('r', all, post(40)).map(litIn).at(-1)).toEqual(RELEASES);
  expect(run('r', [known, { hasLine: false }], post(40)).map(litIn)).toEqual([
    null,
    null,
    RELEASES,
  ]);
});

test('one letter searches no posts as long as it leads anywhere', () => {
  const asks = (typed: string, names: string[] = []) =>
    run(typed, Object.values(answersTo({ typed, names }))).map(asksPosts);
  expect(asks('r')).not.toContain(true);
  expect(asks('k', ['kestrel-care'])).not.toContain(true);
  // Known with the fourth answer.
  expect(asks('x')).toEqual([false, false, false, false, true, true]);
  for (const typed of ['re', '4', '\u4e2d']) expect(asks(typed), typed).not.toContain(false);
  expect(asks(' ')).not.toContain(true);
});
