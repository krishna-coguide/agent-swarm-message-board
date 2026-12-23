// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { isDeepStrictEqual } from 'node:util';
import { expect, test } from '@playwright/test';
import {
  asksPosts,
  type Below,
  follow,
  type Goal,
  type Heard,
  isSameGoal,
  type Light,
  litIn,
  type Now,
  othersIn,
} from '../../src/jump/light';
import { IN_TOPICS, IN_WINDOW, type Place } from '../../src/jump/places';

const place = (kind: Place['kind'], name: string, swarm = 'platform'): Place => ({
  kind,
  name,
  swarm,
});
const topicIn = (name: string, swarm = 'platform') => ({ name, posts: 1, swarm });

const ME = place('member', 'dana');
const RELEASES = place('topic', 'releases');
const HERS = [RELEASES, place('member', 'heron')];

type Swarms = { platform: Heard; support: Heard };
/** What has changed, also in one of the swarms. */
type Step = Partial<Omit<Now, 'swarms'>> & {
  [swarm in keyof Swarms | 'office']?: Partial<Heard>;
};

/** Nothing has come yet. She is in platform. */
const NOBODY: Omit<Heard, 'swarm' | 'isOpen'> = {
  hasLine: true,
  topics: null,
  hasAllTopics: false,
  older: null,
  names: null,
};
const SWARMS: Swarms = {
  platform: { ...NOBODY, swarm: 'platform', isOpen: true },
  support: { ...NOBODY, swarm: 'support', isOpen: false },
};
const begun = (typed: string, stood: Goal | null): Omit<Now, 'swarms'> => ({
  typed,
  address: '/s/platform/',
  act: null,
  isInField: true,
  hers: [],
  pages: [place('inbox', 'Inbox'), ME],
  below: () => null,
  stood: stood && { typed, found: stood },
  isDue: false,
  cut: IN_WINDOW,
});

type Case = {
  typed: string;
  older?: string;
  names?: string[];
  /** Topics of support. */
  others?: string[];
  strangers?: string[];
  below?: Below[];
  /** She comes Back, and this was lit. */
  stood?: Goal;
  /** What is lit, and where Enter leads. */
  to: Goal | null;
};

const post = (item: number) => ({ kind: 'post', item, swarm: 'platform' }) as const;
const POSTS = [post(52), post(40)];

const answersTo = (one: Omit<Case, 'to'>) => {
  const { typed, older, names = [], others = [], strangers = [], below = POSTS } = one;
  const topics = ['refunds', 'releases', 'kitchens'].map((name) => topicIn(name));
  return {
    known: { hers: HERS, platform: { topics } },
    older: { platform: { older: { typed, found: older ?? null } } },
    names: { platform: { names: { typed, found: names } } },
    support: {
      support: {
        topics: others.map((name) => topicIn(name, 'support')),
        names: { typed, found: strangers },
      },
    },
    below: { below: () => ({ typed, found: below }) },
  } satisfies Record<string, Step>;
};

const ordersOf = <T>(all: T[]): T[][] =>
  all.length < 2
    ? [all]
    : all.flatMap((one, at) => ordersOf(all.toSpliced(at, 1)).map((rest) => [one, ...rest]));

const insertAt = <T>(all: T[], at: number, ...more: T[]) => all.toSpliced(at, 0, ...more);

/** What the page shows after each step. */
function run(typed: string, steps: Step[], stood: Goal | null = null, begin = SWARMS): Light[] {
  let now: Now = { ...begun(typed, stood), swarms: Object.values(begin) };
  let light = follow(null, now);
  return [
    light,
    ...steps.map(({ platform, support, office, ...rest }) => {
      const said: Record<string, Partial<Heard> | undefined> = { platform, support, office };
      const swarms = now.swarms.map((heard) => ({ ...heard, ...said[heard.swarm] }));
      now = { ...now, ...rest, swarms };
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

/** What is lit stands in the list. */
function hasRow(light: Light | undefined): boolean {
  const lit = light && litIn(light);
  if (!lit || !('name' in lit)) return true;
  return [...light.shown, ...(light.called ?? [])].some((row) => isSameGoal(row, lit));
}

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
  'only a member of another swarm': {
    typed: 'kes',
    strangers: ['kestrel-care'],
    to: place('member', 'kestrel-care', 'support'),
  },
  'members of two swarms': {
    typed: 'kes',
    names: ['kestrel-db'],
    strangers: ['kestrel-care'],
    to: place('member', 'kestrel-db'),
  },
  'a member of another swarm with exactly the name': {
    typed: 'kestrel',
    names: ['kestrel-care'],
    strangers: ['kestrel'],
    to: place('member', 'kestrel', 'support'),
  },
  'herself in another swarm': {
    typed: 'dana-2',
    strangers: ['dana-2'],
    to: place('member', 'dana-2', 'support'),
  },
  'Back to a member of another swarm': {
    typed: 're',
    strangers: ['reed-9'],
    stood: place('member', 'reed-9', 'support'),
    to: place('member', 'reed-9', 'support'),
  },
  nothing: { typed: 'xq', below: [], to: null },
};

for (const [name, one] of Object.entries(CASES)) {
  const goal = one.to === null ? [] : [one.to];
  const answers = Object.entries<Step>(answersTo(one));
  const orders = ordersOf(answers.map(([, step]) => step));
  const runs = (steps: Step[]) => run(one.typed, steps, one.stood);
  const saysOf = (steps: Step[]) => {
    const nameOf = (step: Step) => answers.find(([, answer]) => answer === step)?.[0];
    return steps.map((step) => nameOf(step) ?? JSON.stringify(step)).join(', ');
  };

  test(`in every order the same place: ${name}`, () => {
    const wrong = orders.flatMap((steps) => {
      const lit = runs(steps).map(litIn);
      const shown = lit.filter((place, at) => place !== lit[at - 1]);
      // Once it is lit it stands.
      const isRight = isDeepStrictEqual(shown, [null, ...goal]) && hasRow(runs(steps).at(-1));
      const led = [...steps, null].map((_, at) => ledTo(runs(insertAt(steps, at, enter()))));
      return isRight && led.every((to) => isDeepStrictEqual(to, goal)) ? [] : saysOf(steps);
    });
    expect(wrong).toEqual([]);
  });

  test(`an Enter that waits ends with whatever happens: ${name}`, () => {
    const happens: Step[][] = [
      [{ act: { type: 'other' } }],
      [{ isInField: false }, { isInField: true }],
      [{ platform: { hasLine: false } }, { platform: { hasLine: true } }],
      [{ support: { hasLine: false } }, { support: { hasLine: true } }],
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

/** In platform or in support. */
const drops = (swarm: keyof Swarms): Step => ({ [swarm]: { hasLine: false } });
const returns = (swarm: keyof Swarms): Step => ({ [swarm]: { hasLine: true } });

test('without a line a place is found, and an Enter that finds none does not wait', () => {
  const off = [drops('platform'), drops('support')];
  expect(ledTo(run('re', [...off, kes.known, enter()]))).toEqual([RELEASES]);
  const back = [...off, kes.known, kes.support, enter(), returns('platform'), kes.older, kes.names];
  expect(ledTo(run('kes', back))).toEqual([]);
  // Nobody had been asked, so it was not decided yet.
  expect(ends('kes', back)?.first).toEqual(kestrel);
  // Something of hers may fit.
  const { below } = answersTo({ typed: 're' });
  expect(ledTo(run('re', [below, ...off, enter()]))).toEqual([]);
  // What was found before the line dropped can still be opened.
  const invoice = Object.values(answersTo({ typed: 'invoice' }));
  expect(ledTo(run('invoice', [...invoice, ...off, enter()]))).toEqual([post(52)]);
});

test('a swarm that says nothing holds the light only as long as it has a line', () => {
  const { known, older, names, below } = kes;
  const others = [known, older, names, below];
  expect(ends('kes', others)).toMatchObject({ first: null });
  for (const steps of [
    [...others, drops('support')],
    [drops('support'), ...others],
  ]) {
    expect(ends('kes', steps)).toMatchObject({ first: kestrel });
    expect(ledTo(run('kes', [...steps, enter()]))).toEqual([kestrel]);
    // It is back, and would have come first.
    const late = answersTo({ typed: 'kes', others: ['kes'] }).support;
    const lights = run('kes', [...steps, returns('support'), late, enter()]);
    expect(ledTo(lights)).toEqual([kestrel]);
  }
  // Pressed before she could see where it leads, it ends with the line.
  const lights = run('kes', [...others, enter(), drops('support')]);
  expect(ledTo(lights)).toEqual([]);
  expect(lights.at(-1)).toMatchObject({ first: kestrel, isWaiting: false });
});

test('that another swarm has nobody decides nothing while hers has no line', () => {
  const { known, support, below, older, names } = kes;
  const off = [known, drops('platform'), support, below, enter()];
  // Nor does the page jump once it is back.
  expect(ends('kes', off)).toMatchObject({ first: null, isWaiting: false });
  const back = [...off, returns('platform'), older, names];
  expect(ledTo(run('kes', back))).toEqual([]);
  expect(ends('kes', back)).toMatchObject({ first: kestrel });
});

test('where she is in no swarm, all of hers are the open one', () => {
  const all: Swarms = { ...SWARMS, support: { ...SWARMS.support, isOpen: true } };
  const topics = [topicIn('returns', 'support')];
  const { known, below } = answersTo({ typed: 're' });
  const at = (typed: string, ...steps: Step[]) => run(typed, steps, null, all).at(-1);
  // Something of hers in support may fit.
  expect(at('re', known)).toMatchObject({ found: null, first: null });
  expect(at('re', known, { support: { topics } })).toMatchObject({ first: RELEASES });
  // It drops before it has said anything.
  expect(at('re', known, drops('support'))).toMatchObject({ first: RELEASES });
  expect(at('ret', { support: { topics } }, drops('platform'))).toMatchObject({
    first: place('topic', 'returns', 'support'),
  });
  expect(at('re', drops('platform'), drops('support'), below)).toMatchObject({ first: null });

  const olderIn = (typed: string): Partial<Heard> => ({
    older: { typed, found: typed },
    names: { typed, found: [] },
  });
  const both = [known, { support: { topics: [], ...olderIn('old') } }];
  expect(at('old', ...both)).toMatchObject({ first: null });
  expect(at('old', ...both, { platform: olderIn('old') })).toMatchObject({
    first: place('topic', 'old'),
  });
});

test('what comes after the decision never takes the light', () => {
  // Support could not be reached, and is back.
  const off = [drops('support'), kes.known, kes.older, kes.names];
  const late = answersTo({ typed: 'kes', others: ['kes'] }).support;
  expect(ledTo(run('kes', [...off, returns('support'), late, enter()]))).toEqual([kestrel]);
  const recipes: Step = { hers: [place('topic', 'recipes'), ...HERS] };
  const [, first, second] = run('re', [kes.known, recipes]);
  expect(second).toEqual(first);
  const { below, ...invoice } = answersTo({ typed: 'invoice' });
  // Neither a place nor a member was found, and the posts are still on their way.
  const invoices: Step = { support: { topics: [topicIn('invoices', 'support')] } };
  const newer: Step = { below: () => ({ typed: 'invoice', found: [post(60), ...POSTS] }) };
  const lights = run('invoice', [...Object.values(invoice), invoices, below, newer, enter()]);
  expect(ledTo(lights)).toEqual([post(52)]);
});

test('an answer for other letters counts for nothing', () => {
  const old: Step = { platform: { names: { typed: 'ke', found: ['kea'] } } };
  const light = ends('kes', [kes.known, kes.older, kes.support, old, enter()]);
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
    const follows: Step = { ...known, hers: [...HERS, refunds] };
    expect(ends('re', [...back, follows])).toMatchObject({ reached: goal });
    // The next letter lights the first again.
    expect(ends('re', [...back, known, { typed: 'r' }])).toMatchObject({
      reached: null,
      first: RELEASES,
    });
  }
});

test('Back finds a member below three whom she follows', () => {
  const hers = ['kestrel-db', 'kestrel-ops', 'kestrel-qa'].map((name) => place('member', name));
  const { known, ...rest } = answersTo({ typed: 'kes', names: ['kestrel-care'] });
  const steps = [{ ...known, hers }, ...Object.values(rest)];
  expect(run('kes', steps, kestrel).map(litIn).at(-1)).toEqual(kestrel);
});

test('Back waits only for a row that can still come', () => {
  const { known, older, names, support } = answersTo({ typed: 'r' });
  // One letter that leads somewhere asks for no posts.
  const all = [known, older, names, support];
  expect(run('r', all, post(40)).map(litIn).at(-1)).toEqual(RELEASES);
  const off = [known, drops('support'), drops('platform')];
  expect(run('r', off, post(40)).map(litIn)).toEqual([null, null, null, RELEASES]);
  // Nobody in platform can say what is in its posts.
  const re = answersTo({ typed: 're' });
  const alone = [re.known, drops('platform'), re.support];
  expect(run('re', alone, post(40)).map(litIn).at(-1)).toEqual(RELEASES);
});

test('one letter searches no posts as long as it leads anywhere', () => {
  const asks = (typed: string, names: string[] = []) =>
    run(typed, Object.values(answersTo({ typed, names }))).map(asksPosts);
  expect(asks('r')).not.toContain(true);
  expect(asks('k', ['kestrel-care'])).not.toContain(true);
  // Known with the fourth answer. Nobody may say before that there is nothing.
  expect(asks('x')).toEqual([null, null, null, null, true, true]);
  const steps = (typed: string) => Object.values(answersTo({ typed }));
  const [r, x] = ['r', 'x'].map((typed) => run(typed, steps(typed)).map(({ below }) => below));
  expect(r?.at(-1)).toBe('unasked');
  expect(x).toEqual([null, null, null, null, null, POSTS]);
  for (const typed of ['re', '4', '\u4e2d']) expect(asks(typed), typed).not.toContain(false);
  expect(asks(' ')).not.toContain(true);
});

test('what is shown stands from the letter on, and what comes late takes no place away', () => {
  const names = (light: Light | undefined) => light?.shown.map(({ name }) => name).join(' ');
  const known = (...topics: string[]): Step => ({
    platform: { topics: topics.map((name) => topicIn(name)) },
  });
  const support: Step = { support: { topics: [topicIn('road', 'support')] } };
  const older: Step = { platform: { older: { typed: 'ro', found: 'ro' } } };
  const six = known('roa', 'rob', 'roc', 'rod', 'roe', 'rof');
  const table: [string, Step[], string][] = [
    ['known at the letter, it has the last place', [support, six], 'roa rob roc rod road'],
    ['late, five stand', [six, support], 'roa rob roc rod roe'],
    ['late, three stand', [known('roa', 'rob', 'roc'), support], 'roa rob roc road'],
    ['only support has one', [known(), support], 'road'],
    // It was typed whole, and nothing else leads there.
    ['an older one below five', [six, older], 'roa rob roc rod roe ro'],
    ['an older one alone', [known(), older], 'ro'],
    ['both late', [known('roa'), older, support], 'roa ro road'],
    ['both at once', [known('roa'), { ...support, ...older }], 'roa road ro'],
  ];
  for (const [says, steps, shown] of table) expect(names(ends('ro', steps)), says).toBe(shown);

  // With the next letter each has its place again.
  const next: Step = { typed: 'roa' };
  expect(names(ends('ro', [six, support, next]))).toBe('roa road');
  // On the page of all topics nothing is kept free for another swarm.
  const topics: Step = { cut: IN_TOPICS };
  expect(names(ends('ro', [topics, support, six]))).toBe('roa rob roc');
  expect(names(ends('ro', [topics, support, known('roa', 'rob')]))).toBe('roa rob road');
  // The row she left had the fifth place, before support was known, or the last, since it was.
  const back = (left: Place, ...steps: Step[]) => names(run('ro', steps, left).at(-1));
  expect(back(place('topic', 'roe'), support, six)).toBe('roa rob roc rod road roe');
  expect(back(place('topic', 'road', 'support'), six, support)).toBe('roa rob roc rod roe road');

  // Of a third swarm.
  const office = (...topics: string[]): Step => ({
    office: {
      topics: topics.map((name) => topicIn(name, 'office')),
      names: { typed: 'ro', found: [] },
    },
  });
  const all = { ...SWARMS, office: { ...NOBODY, swarm: 'office', isOpen: false } };
  const inThree = (...steps: Step[]) => run('ro', steps, null, all).at(-1);
  expect(names(inThree(known('roa'), office('road-2'), support))).toBe('roa road-2');
  // Nothing fits here, and what fits best comes last.
  const nobody: Partial<Heard> = {
    older: { typed: 'ro', found: null },
    names: { typed: 'ro', found: [] },
  };
  const none: Step = { platform: { topics: [], ...nobody } };
  const best: Step = { support: { ...support.support, ...nobody } };
  const light = inThree(none, office('road-2'), best);
  expect(light?.first).toEqual(place('topic', 'road', 'support'));
  expect(names(light)).toBe('road-2 road');
});

test('the members of the open swarm come at once, and keep their rows', () => {
  const names = (light: Light | undefined) => light?.called?.map(({ name }) => name).join(' ');
  const called = (swarm: keyof Swarms, ...found: string[]): Step => ({
    [swarm]: { topics: [], hasAllTopics: true, names: { typed: 'ro', found } },
  });
  const late = called('support', 'ro', 'rolf');
  expect(names(ends('ro', [late]))).toBe(undefined);
  expect(names(ends('ro', [late, called('platform', 'rosa')]))).toBe('ro rosa rolf');
  // Its topics are there, and whom it has is not.
  const topics: Step = { platform: { topics: [], hasAllTopics: true } };
  expect(names(ends('ro', [topics, late]))).toBe(undefined);
  expect(names(ends('ro', [topics, late, called('platform', 'rosa')]))).toBe('ro rosa rolf');
  expect(names(ends('ro', [called('platform', 'rosa'), late]))).toBe('rosa ro rolf');
  const three = called('platform', 'robin', 'roger', 'rosa');
  expect(names(ends('ro', [three, called('support', 'rolf')]))).toBe('robin roger rosa');
  // The letters lead to him.
  expect(names(ends('ro', [three, late]))).toBe('robin roger rosa ro');
  expect(names(ends('ro', [{ cut: IN_TOPICS }, three]))).toBe('robin');
  // Nobody waits for a swarm without a line.
  const off: Step[] = [{ platform: { topics: [] } }, drops('platform'), late];
  expect(names(ends('ro', off))).toBe('ro rolf');
});

test('an older topic that comes late leaves the light where an arrow has led', () => {
  const answers = answersTo({ typed: 're', older: 're', names: ['reed-9'] });
  const { known, older, below, names } = answers;
  for (const goal of [place('member', 'reed-9'), post(40)]) {
    const reach: Step = { act: { type: 'reach', goal } };
    const lights = run('re', [known, names, below, reach, older, enter()]);
    expect(lights.at(-2)?.shown.map(({ name }) => name)).toContain('re');
    expect(lights.at(-2)).toMatchObject({ reached: goal });
    expect(ledTo(lights)).toEqual([goal]);
  }
});

test('once posts stand below nothing comes in above them, but for what the letters lead to', () => {
  const names = (rows: readonly Place[] | null | undefined) => rows?.map(({ name }) => name);
  const { known, older, names: called, below } = answersTo({ typed: 're', names: ['reed-9'] });
  const late = answersTo({ typed: 're', others: ['replies'], strangers: ['rex'] }).support;
  const drawn = [known, called, below];
  const [before, after] = [
    [...drawn, older],
    [...drawn, older, late],
  ].map((all) => ends('re', all));
  expect(names(before?.shown)).toEqual(['releases', 'refunds']);
  expect(names(after?.shown)).toEqual(['releases', 'refunds']);
  expect(names(after?.called)).toEqual(['reed-9']);
  // Typed whole.
  const whole = answersTo({ typed: 're', older: 're' }).older;
  expect(names(ends('re', [...drawn, whole])?.shown)).toEqual(['releases', 'refunds', 're']);
  // Nothing is drawn before the members are there, and "Search posts" stands from the start.
  const search: Step = { below: () => ({ typed: 're', found: [{ kind: 'search' }] }) };
  for (const steps of [
    [known, below, late, called],
    [known, called, search, late],
  ]) {
    const light = ends('re', steps);
    expect(names(light?.shown)).toEqual(['releases', 'refunds', 'replies']);
    expect(names(light?.called)).toEqual(['reed-9', 'rex']);
  }
  // They can stand before it is known whether anything fits.
  const kes = answersTo({ typed: 'kes' });
  const best = answersTo({ typed: 'kes', others: ['kestrels'], strangers: ['kestrel'] }).support;
  const light = ends('kes', [kes.known, kes.names, kes.older, kes.below, best]);
  expect(light && litIn(light)).toEqual(place('topic', 'kestrels', 'support'));
  expect(names(light?.shown)).toEqual(['kestrels']);
  expect(names(light?.called)).toEqual([]);
});

test('a swarm that never answers holds up the rows no longer than a moment, but the light', () => {
  const names = (rows: readonly Place[] | null | undefined) => rows?.map(({ name }) => name);
  const all: Swarms = { ...SWARMS, support: { ...SWARMS.support, isOpen: true } };
  const { known, older, names: called, below } = answersTo({ typed: 're', names: ['reed-9'] });
  const due: Step = { isDue: true };
  const at = (...steps: Step[]) => run('re', [known, older, called, ...steps], null, all).at(-1);
  expect(at()).toMatchObject({ shown: [], called: null });
  const light = at(due, enter());
  expect(names(light?.shown)).toEqual(['releases', 'refunds']);
  expect(names(light?.called)).toEqual(['reed-9']);
  expect(light).toMatchObject({ first: null, isWaiting: true });

  // It comes after all, and what stands keeps its row.
  const says = (...topics: string[]): Step => ({
    support: {
      topics: topics.map((name) => ({ name, posts: 9, swarm: 'support' })),
      hasAllTopics: true,
      names: { typed: 're', found: ['rex'] },
    },
  });
  const late = says('returns', 'replies', 'regions', 'refs');
  const more = at(due, late);
  expect(names(more?.shown)).toEqual(['releases', 'refunds', 'refs', 'regions', 'replies']);
  expect(names(more?.called)).toEqual(['reed-9', 'rex']);
  expect(more).toMatchObject({ first: RELEASES });
  const full = at(due, below, enter(), late);
  expect(names(full?.shown)).toEqual(['releases', 'refunds']);
  expect(names(full?.called)).toEqual(['reed-9']);
  expect(full?.goes?.to).toEqual(RELEASES);
  // Nobody has said anything.
  expect(run('re', [due], null, all).at(-1)).toMatchObject({ shown: [], called: null });
  // Nothing of platform fits, and the letters lead to what comes late.
  const { known: kes, names: nobody } = answersTo({ typed: 'kes' });
  const kestrels: Step = {
    support: { ...says('kestrels').support, names: { typed: 'kes', found: [] } },
  };
  const none = answersTo({ typed: 'kes' });
  const best = run('kes', [kes, nobody, due, none.below, none.older, kestrels], null, all).at(-1);
  expect(names(best?.shown)).toEqual(['kestrels']);
  expect(best?.first).toEqual(place('topic', 'kestrels', 'support'));
});

test('what has no row is not lost', () => {
  const others = (typed: string, ...steps: Step[]) => {
    let now: Now = { ...begun(typed, null), swarms: Object.values(SWARMS) };
    const light = run(typed, steps).at(-1);
    for (const { platform, support } of steps) {
      const said: Record<string, Partial<Heard> | undefined> = { platform, support };
      now = { ...now, swarms: now.swarms.map((heard) => ({ ...heard, ...said[heard.swarm] })) };
    }
    return light && othersIn(light, now).map(({ name, swarm }) => `${name} in ${swarm}`);
  };
  const topics = ['roa', 'rob', 'roc', 'rod', 'roe', 'x-rof'].map((name) => topicIn(name));
  const names = { typed: 'ro', found: ['robin', 'roger', 'rolf', 'rosa'] };
  const platform: Step = { platform: { topics, hasAllTopics: true, names } };
  const found = ['road', 'road-2', 'x-road'].map((name) => topicIn(name, 'support'));
  const support: Step = { support: { topics: found, names: { typed: 'ro', found: ['roy'] } } };
  expect(others('ro', support, platform)).toEqual([
    'roe in platform',
    'x-rof in platform',
    'road-2 in support',
    'x-road in support',
    'rosa in platform',
    'roy in support',
  ]);
});
