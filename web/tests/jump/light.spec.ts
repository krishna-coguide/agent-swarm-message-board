// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { isDeepStrictEqual } from 'node:util';
import { expect, test } from '@playwright/test';
import {
  type Below,
  follow,
  type Goal,
  type Heard,
  isSameGoal,
  type Light,
  litIn,
  type Now,
  othersIn,
  rowsOf,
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
} & {
  /** She is in all but these from now on. */
  without?: string[];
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
  asksAtOnce: false,
  isInField: true,
  hers: [],
  pages: [place('inbox', 'Inbox'), ME],
  below: () => null,
  near: () => ({ typed, found: [] }),
  stood: stood && { typed, found: stood },
  isDue: false,
  round: 0,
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
  let all = now.swarms;
  let gone: string[] = [];
  return [
    light,
    ...steps.map(({ platform, support, office, without = gone, ...rest }) => {
      const said: Record<string, Partial<Heard> | undefined> = { platform, support, office };
      all = all.map((heard) => ({ ...heard, ...said[heard.swarm] }));
      gone = without;
      const swarms = all.filter(({ swarm }) => !gone.includes(swarm));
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

/** What is lit stands in the list, unless posts stand there already and it is late. */
function hasRow(light: Light | undefined): boolean {
  const lit = light && litIn(light);
  if (!lit || !('name' in lit)) return true;
  const rows = [...light.shown, ...(light.called ?? []), ...(light.late ?? [])];
  return rows.some((row) => isSameGoal(row, lit)) || rowsOf(light.below).length > 0;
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
  expect(run('r', off, post(40)).map(litIn)).toEqual([null, RELEASES, RELEASES, RELEASES]);
  // Nobody in platform can say what is in its posts.
  const re = answersTo({ typed: 're' });
  const alone = [re.known, drops('platform'), re.support];
  expect(run('re', alone, post(40)).map(litIn).at(-1)).toEqual(RELEASES);
});

test('one letter searches no posts as long as it leads anywhere', () => {
  const asks = (typed: string, names: string[] = []) =>
    run(typed, Object.values(answersTo({ typed, names }))).map(({ asks }) => asks);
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

test('one letter for which nothing has come when the wait is over asks for posts, and goes on asking', () => {
  const { known, older, names, below, support } = answersTo({
    ...{ typed: 'x', others: ['x-rays'], strangers: ['xenia'] },
  });
  const [due, gone]: [Step, Step] = [{ isDue: true }, { without: ['support'] }];
  const lights = run('x', [known, older, names, due, below, support, gone]);
  expect(lights.map(({ asks }) => asks)).toEqual([null, null, null, null, true, true, true, true]);
  expect(lights.slice(5).map(litIn)).toEqual([post(52), post(52), post(52)]);
  expect(lights.at(-1)?.below).toEqual(POSTS);
  expect(namesOf(lights[6]?.waiting)).toEqual(['x-rays', 'xenia']);
  // If no post has it either, the first that comes has the light.
  const none: Step = { below: () => ({ typed: 'x', found: [] }) };
  const late = run('x', [known, older, names, due, none, support]).at(-1);
  expect(late && litIn(late)).toEqual(place('topic', 'x-rays', 'support'));
  // One that has led somewhere asks for none, also if that goes.
  const led = run('x', [known, older, names, support, below, gone, due]);
  expect(led.slice(4).map((light) => light.below)).toEqual(Array(4).fill('unasked'));
});

test('posts are asked for beside the last names, and nobody sees them if a place comes after all', () => {
  const asked: number[] = [];
  /** How often each step has looked at them. */
  const countIn = (typed: string, names: string[], more: Step[] = [{}], begin = SWARMS) => {
    let looks = 0;
    const { known, older, names: hers } = answersTo({ typed, names });
    const posts: Step = {
      below: () => {
        looks += 1;
        return { typed, found: POSTS };
      },
    };
    const lights = run(typed, [posts, known, older, hers, ...more], null, begin);
    asked.push(looks);
    return lights;
  };
  const { support } = answersTo({ typed: 'x', others: ['x-rays'] });
  const lights = countIn('x', [], [{}, support, { isDue: true }]);
  expect(lights.slice(4).map(({ asks }) => asks)).toEqual([null, null, false, false]);
  expect(lights.flatMap(({ below }) => (Array.isArray(below) ? below : []))).toEqual([]);
  const last = lights.at(-1);
  expect(last && litIn(last)).toEqual(place('topic', 'x-rays', 'support'));
  // Where a place or a member is known, for none.
  countIn('r', []);
  countIn('k', ['kestrel-care']);
  expect(asked[0]).toBeGreaterThan(1);
  expect(asked.slice(1)).toEqual([0, 0]);
  // At `/` all of them are open, and support says nothing, not even its topics.
  const all: Swarms = { ...SWARMS, support: { ...SWARMS.support, isOpen: true } };
  countIn('x', [], [{}], all);
  countIn('r', [], [{}], all);
  expect(asked[3]).toBeGreaterThan(1);
  expect(asked[4]).toBe(0);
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
  // The row she left had the fifth place, before support was known, or the last, since it was. For that
  // one the others wait.
  const back = (left: Place, ...steps: Step[]) => names(run('ro', steps, left).at(-1));
  expect(back(place('topic', 'roe'), support, six)).toBe('roa rob roc rod road roe');
  expect(back(place('topic', 'road', 'support'), six, support)).toBe('roa rob roc rod road');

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

for (const cut of [IN_WINDOW, IN_TOPICS])
  test(`with nobody in hers the rows wait for support too, or he would stand below them for good: ${cut === IN_TOPICS ? 'topics' : 'window'}`, () => {
    const { known, older, names, support } = answersTo({ typed: 'kes', strangers: ['kestrel-9'] });
    const [search, none] = [[{ kind: 'search' } as const], []];
    const below: Step = {
      below: () => ({ typed: 'kes', found: cut === IN_TOPICS ? search : none }),
    };
    const drawn: Step[] = [{ cut, ...known, ...below }, names, older];
    expect(ends('kes', drawn)).toMatchObject({ called: null, late: null, first: null });
    const light = ends('kes', [...drawn, support]);
    expect(rowsIn(light)).toEqual([[], ['kestrel-9'], []]);
    expect(light?.first).toEqual(place('member', 'kestrel-9', 'support'));
    // One of hers waits for nobody, and is not lit yet.
    const kesha: Step = { platform: { names: { typed: 'kes', found: ['kesha'] } } };
    const own = ends('kes', [{ cut, ...known, ...below }, kesha, older]);
    expect(rowsIn(own)).toEqual([[], ['kesha'], []]);
    expect(own?.first).toBe(null);
    // Nor does the old topic of hers, and nobody waits for that one alone.
    const old: Step = { platform: { older: { typed: 'kes', found: 'kes' } } };
    expect(rowsIn(ends('kes', [{ cut, ...known, ...below }, names, old]))).toEqual([
      ['kes'],
      [],
      [],
    ]);
    const nobody: Step = { support: { topics: [], names: { typed: 'kes', found: [] } } };
    expect(rowsIn(ends('kes', [{ cut, ...known, ...below }, names, nobody]))).toEqual([[], [], []]);
    // Too late, or nobody is left who could say anything.
    expect(rowsIn(ends('kes', [...drawn, { isDue: true }, support]))).toEqual([
      ...[[], []],
      ['kestrel-9'],
    ]);
    expect(rowsIn(ends('kes', [...drawn, drops('support')]))).toEqual([[], [], []]);
    const off: Step[] = [{ cut, ...known, ...below }, drops('platform'), drops('support')];
    expect(rowsIn(ends('kes', off))).toEqual([[], [], []]);
  });

test('members wait for the open swarm, and stand in their order', () => {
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
  expect(names(ends('ro', [called('platform', 'rosa'), late]))).toBe('ro rosa rolf');
  const three = called('platform', 'robin', 'roger', 'rosa');
  expect(names(ends('ro', [three, called('support', 'rolf')]))).toBe('robin roger rosa');
  expect(names(ends('ro', [three, late]))).toBe('ro robin roger');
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
    expect(lights.at(-2)).toMatchObject({ reached: goal });
    expect(ledTo(lights)).toEqual([goal]);
  }
});

const namesOf = (rows: readonly Place[] | null | undefined) => rows?.map(({ name }) => name);
/** Places, members and what is late. */
const rowsIn = (light: Light | undefined) =>
  [light?.shown, light?.called, light?.late].map((rows) => namesOf(rows));

test('nothing has the word, and then a post comes: it is lit, and no Enter from before leads to it', () => {
  const { known, older, names, support } = answersTo({ typed: 'zebra' });
  const none: Step = { below: () => ({ typed: 'zebra', found: [] }) };
  const came: Step = { below: () => ({ typed: 'zebra', found: [post(60)] }) };
  const before = [known, older, names, support, none];
  expect(ends('zebra', before)?.first).toBe('none');
  // Whoever is called so and comes late does not take the light, as anywhere.
  const zebra: Step = { support: { names: { typed: 'zebra', found: ['zebra-9'] } } };
  expect(ends('zebra', [...before, zebra])?.first).toBe('none');
  const lights = run('zebra', [...before, enter(), came]);
  expect(ledTo(lights)).toEqual([]);
  expect(lights.at(-1)?.first).toEqual(post(60));
  expect(ledTo(run('zebra', [...before, came, enter()]))).toEqual([post(60)]);
});

test('nothing moves what is drawn: what is late stands at the end, and below posts nowhere', () => {
  const { known, older, names, below, support } = answersTo({
    ...{ typed: 're', older: 're', names: ['reed-9'] },
    ...{ others: ['replies'], strangers: ['rex'] },
  });
  const [places, search]: [string[], Step] = [
    ['releases', 'refunds'],
    { below: () => ({ typed: 're', found: [{ kind: 'search' }] }) },
  ];
  const none: Step = { below: () => ({ typed: 're', found: [] }) };
  const nobody = answersTo({ typed: 're' }).names;
  const due: Step = { isDue: true };
  const table: [string, Step[], unknown[]][] = [
    [
      'before the members are there',
      [known, search, support, names],
      [[...places, 'replies'], ['reed-9', 'rex'], []],
    ],
    [
      'before the posts are there',
      [known, names, support, older, below],
      [[...places, 'replies', 're'], ['reed-9', 'rex'], []],
    ],
    [
      'below "Search posts"',
      [known, names, search, support, older],
      [places, ['reed-9'], ['replies', 'rex', 're']],
    ],
    [
      'below no posts',
      [known, names, none, older, support],
      [places, ['reed-9'], ['re', 'replies', 'rex']],
    ],
    ['below nobody', [known, nobody, search, support], [places, [], ['replies', 'rex']]],
    ['below posts', [known, names, below, due, support, older], [places, ['reed-9'], []]],
  ];
  for (const [when, steps, rows] of table) expect(rowsIn(ends('re', steps)), when).toEqual(rows);

  // No more than there was room for, but for the one typed whole.
  const topics: Step = { cut: IN_TOPICS };
  const three = answersTo({ typed: 'r', older: 'r', others: ['road'], strangers: ['rex'] });
  const follows: Step = { ...three.known, hers: [RELEASES, place('feed', 'reading')] };
  const steps = [topics, follows, answersTo({ typed: 'r', names: ['reed-9'] }).names];
  expect(rowsIn(ends('r', [...steps, three.older, three.support]))).toEqual([
    ['releases', 'reading', 'refunds'],
    ['reed-9'],
    ['r'],
  ]);
});

test('above posts nobody stands before every swarm has said whom it has, or is late', () => {
  const { known, older, names, below, support } = answersTo({
    ...{ typed: 're', older: 're', names: ['reed-9'], strangers: ['rex'] },
  });
  const drawn = [known, older, names, below];
  const at = (...steps: Step[]) => ends('re', [...drawn, ...steps]);
  expect(at()).toMatchObject({ called: null, late: null, first: RELEASES });
  const light = at(support);
  expect(namesOf(light?.called)).toEqual(['reed-9', 'rex']);
  expect(light?.waiting).toEqual([]);
  for (const step of [{ isDue: true }, drops('support')])
    expect(namesOf(at(step)?.called)).toEqual(['reed-9']);
  expect(namesOf(at({ isDue: true }, support)?.waiting)).toEqual(['rex']);
  // Below no post he comes at the end, and nobody waits for him.
  const none: Step = { below: () => ({ typed: 're', found: [] }) };
  expect(rowsIn(at(none))?.slice(1)).toEqual([['reed-9'], []]);
});

test('of a swarm that goes nothing waits any more, and nothing is let in', () => {
  const { known, older, names, below, support } = answersTo({
    ...{ typed: 're', names: ['reed-9'], strangers: ['rex'] },
  });
  const steps = [known, older, names, below, { isDue: true }, support];
  expect(namesOf(ends('re', steps)?.waiting)).toEqual(['rex']);
  const without = [...steps, { without: ['support'] }];
  expect(ends('re', without)?.waiting).toEqual([]);
  expect(namesOf(ends('re', [...without, { round: 1 }])?.called)).toEqual(['reed-9']);
  expect(namesOf(ends('re', [...steps, { round: 1 }])?.called)).toEqual(['reed-9', 'rex']);
});

test('one topic of another swarm has a row, and a second one only if Enter leads to it', () => {
  const all = { ...SWARMS, office: { ...NOBODY, swarm: 'office', isOpen: false } };
  const { names, older } = answersTo({ typed: 'ro' });
  const says = (swarm: string, name: string, posts: number): Step => ({
    [swarm]: { topics: [{ name, posts, swarm }], names: { typed: 'ro', found: [] } },
  });
  const search: Step = { below: () => ({ typed: 'ro', found: [{ kind: 'search' }] }) };
  const at = (topics: string[], posts: number, isDue = false) => {
    const known: Step = { platform: { topics: topics.map((name) => topicIn(name)) } };
    const steps = [known, says('support', 'roe', 5), names, search, older, { isDue }];
    return run('ro', [...steps, says('office', 'roc', posts)], null, all).at(-1);
  };
  expect(rowsIn(at(['roa'], 9))).toEqual([['roa', 'roe'], [], []]);
  expect(rowsIn(at([], 1))).toEqual([['roe'], [], []]);
  const roc = place('topic', 'roc', 'office');
  const light = at([], 9);
  expect(rowsIn(light)).toEqual([['roe', 'roc'], [], []]);
  expect(light && litIn(light)).toEqual(roc);
  // It has let her wait for too long.
  const late = at([], 9, true);
  expect(rowsIn(late)).toEqual([['roe'], [], []]);
  expect(late?.first).toEqual(place('topic', 'roe', 'support'));
});

test('Enter leads to what is late only if she can read it in the field, and only if nothing is lit', () => {
  const kes = answersTo({ typed: 'kes' });
  const none = (typed: string): Step => ({ below: () => ({ typed, found: [] }) });
  const due: Step = { isDue: true };
  const drawn: Step[] = [kes.known, kes.names, kes.older, kes.below, due];
  const late = (typed: string, others: string[]) => answersTo({ typed, others }).support;
  const kestrels = place('topic', 'kestrels', 'support');
  const alone = [kes.known, kes.names, kes.older, none('kes'), due, late('kes', ['kestrels'])];
  expect(run('kes', alone).map(litIn).slice(-2)).toEqual([null, kestrels]);
  const light = ends('kes', [...drawn, late('kes', ['kestrels'])]);
  expect(light && litIn(light)).toEqual(post(52));
  expect(rowsIn(light)).toEqual([[], [], []]);
  // The field cannot finish that name.
  const steps = [...drawn, enter(), late('kes', ['old-kestrels'])];
  expect(ledTo(run('kes', steps))).toEqual([post(52)]);
  const search: Step = { below: () => ({ typed: 'kes', found: [{ kind: 'search' }] }) };
  const onTopics = ends('kes', [
    kes.known,
    kes.names,
    search,
    kes.older,
    due,
    late('kes', ['old-kestrels']),
  ]);
  expect(rowsIn(onTopics)).toEqual([[], [], ['old-kestrels']]);
  expect(onTopics && litIn(onTopics)).toEqual({ kind: 'search' });
  // In time it leads there.
  const { known, names, older, below } = kes;
  expect(ends('kes', [known, late('kes', ['old-kestrels']), names, older, below])).toMatchObject({
    first: place('topic', 'old-kestrels', 'support'),
  });
  // It stands. Until the wait is over nobody knows whether something fits better.
  const all: Swarms = { ...SWARMS, support: { ...SWARMS.support, isOpen: true } };
  const res = answersTo({ typed: 'eas' });
  const nothing: Step = {
    support: { topics: [], hasAllTopics: true, names: { typed: 'eas', found: [] } },
  };
  const slow = [res.known, res.names, res.older, none('eas'), due, nothing];
  expect(run('eas', slow, null, all).map(litIn).slice(-3)).toEqual([null, RELEASES, RELEASES]);
  // She has left it, and has read it.
  const left = place('topic', 'old-kestrels', 'support');
  const back = [kes.known, kes.names, search, kes.older, late('kes', ['old-kestrels'])];
  expect(run('kes', back, left).map(litIn).at(-1)).toEqual(left);
  // A light that stands stays.
  const re = answersTo({ typed: 're', others: ['re'] });
  const lights = run('re', [re.known, re.names, re.below, re.support]);
  expect(lights.map(litIn).at(-1)).toEqual(RELEASES);
});

test('a swarm that never answers holds up rows and light no longer than a moment', () => {
  const all: Swarms = { ...SWARMS, support: { ...SWARMS.support, isOpen: true } };
  const { known, older, names, below } = answersTo({ typed: 're', names: ['reed-9'] });
  const [due, search]: Step[] = [
    { isDue: true },
    { below: () => ({ typed: 're', found: [{ kind: 'search' }] }) },
  ];
  const at = (...steps: (Step | undefined)[]) =>
    run('re', [known, older, names, ...steps.flatMap((step) => step ?? [])], null, all).at(-1);
  expect(at(search)).toMatchObject({ shown: [], called: null });
  const light = at(search, due, enter());
  expect(rowsIn(light)).toEqual([['releases', 'refunds'], ['reed-9'], []]);
  expect(light).toMatchObject({ first: RELEASES, isWaiting: false });

  // It comes after all.
  const late: Step = {
    support: {
      topics: ['returns', 'replies', 'regions', 'refs'].map((name) => ({
        ...{ name, posts: 9, swarm: 'support' },
      })),
      hasAllTopics: true,
      names: { typed: 're', found: ['rex'] },
    },
  };
  const more = at(search, due, late);
  expect(rowsIn(more)).toEqual([
    ['releases', 'refunds'],
    ['reed-9'],
    ['refs', 'regions', 'replies', 'rex'],
  ]);
  const full = at(below, due, enter(), late);
  expect(rowsIn(full)).toEqual([['releases', 'refunds'], ['reed-9'], []]);
  expect(full?.goes?.to).toEqual(RELEASES);

  // She has left somebody she follows who had no place, and he stands among the members already.
  const [moss, hers] = [place('member', 're-moss'), ['re-a', 're-b', 're-c']];
  const follows: Step = {
    ...{ ...known, ...search, cut: IN_TOPICS },
    hers: [...hers.map((name) => place('topic', name)), moss],
  };
  const back = run('re', [follows, ...(due ? [due] : []), late], moss, all).at(-1);
  expect(rowsIn(back)).toEqual([hers, ['re-moss'], []]);
  // Platform is the silent one, and she is in it.
  const { support } = answersTo({ typed: 'pro', others: ['promises'], strangers: ['pro-9'] });
  const only = run('pro', [support, { isDue: true }]).at(-1);
  expect(rowsIn(only)).toEqual([['promises'], ['pro-9'], undefined]);
  expect(only).toMatchObject({ first: place('topic', 'promises', 'support') });
});

test.describe('she waits only once, for rows, light and Enter alike', () => {
  const [promises, zulu] = [
    place('topic', 'promises', 'support'),
    place('member', 'zulu-bot', 'support'),
  ];
  const search = { kind: 'search' } as const;
  /** What each word finds, and where Enter leads if support comes within the wait, after it, or never. */
  const table: [string, Partial<Case>, Record<'window' | 'topics', (Goal | null)[]>][] = [
    [
      'promises',
      { others: ['promises'] },
      { window: [promises, post(52), post(52)], topics: [promises, search, search] },
    ],
    [
      'kes',
      { names: ['kestrel-care'], below: [] },
      { window: [kestrel, kestrel, kestrel], topics: [kestrel, kestrel, kestrel] },
    ],
    [
      'zulu',
      { strangers: ['zulu-bot'], below: [] },
      { window: [zulu, zulu, null], topics: [zulu, search, search] },
    ],
  ];
  for (const page of ['window', 'topics'] as const)
    for (const [typed, has, leads] of table)
      for (const [at, late] of [0.8, 1.5, Infinity].entries())
        for (const presses of [[0.2], [1.4], [0.2, 0.3]])
          test(`${typed} on ${page}, support ${late < Infinity ? `at ${late} s` : 'never'}, Enter at ${presses.join(' and ')} s`, () => {
            const { known, older, names, below, support } = answersTo({ typed, ...has });
            // That no post has it is only known once support has said so too.
            const belowAt = has.below ? late : 0.1;
            const steps: [number, Step][] = [
              [0, known],
              page === 'topics'
                ? [0, { below: () => ({ typed, found: [search] }) }]
                : [belowAt, below],
              [0.1, names],
              [0.1, older],
              [1.1, { isDue: true }],
              [late, support],
              ...presses.map((press): [number, Step] => [press, enter()]),
            ];
            const inTime = steps
              .filter(([when]) => when < Infinity)
              .toSorted(([a], [b]) => a - b)
              .map(([, step]) => step);
            const goal = leads[page][at] ?? null;
            const lights = run(typed, inTime);
            expect(lights.at(-1)?.first ?? null).toEqual(goal);
            expect(ledTo(lights)).toEqual(goal ? [goal] : []);
          });

  test('an Enter that waits is over with whatever else she does', () => {
    const { known, older, names, below } = answersTo({ typed: 'promises' });
    const begun = [known, older, names, below, enter()];
    const due: Step = { isDue: true };
    expect(ledTo(run('promises', [...begun, due]))).toEqual([post(52)]);
    const others: Record<string, Step> = {
      'another key': { act: { type: 'other' } },
      'an arrow': { act: { type: 'reach', goal: post(40) } },
      'the field is left': { isInField: false },
      'another letter': { typed: 'promise' },
      'a line drops': drops('support'),
    };
    for (const [what, step] of Object.entries(others))
      expect(ledTo(run('promises', [...begun, step, due])), what).toEqual([]);
  });

  test('who comes later waits like any other, also after Back', () => {
    const { known, older, names, below, support } = answersTo({
      ...{ typed: 'promises', strangers: ['promises'] },
    });
    const all = [known, older, names, below, { isDue: true }];
    const late = ends('promises', [...all, support]);
    expect(late?.first).toEqual(post(52));
    expect(namesOf(late?.waiting)).toEqual(['promises']);
    const back = run('promises', [...all, support], place('member', 'promises', 'support'));
    expect(back.map(({ first }) => first).slice(-3)).toEqual([null, post(52), post(52)]);
  });
});

test('one letter that leads somewhere: the posts come once she asks for them, below whoever stands there', () => {
  const { known, older, names, support } = answersTo({
    ...{ typed: 'r', names: ['reed-9'], others: ['rain'], strangers: ['rex'] },
  });
  const here = [known, older, names];
  const wish: Step = { asksAtOnce: true };
  const found: Step = { below: () => ({ typed: 'r', found: POSTS }) };
  const steps = [...here, { isDue: true }, support, found, wish];
  const [owed, waited, came, unasked, asked] = run('r', steps).slice(-5);
  const places = ['releases', 'refunds'];
  // While somebody can still bring a row above it, the way to them is not there.
  expect(owed).toMatchObject({ asks: false, below: 'unasked', above: null, first: RELEASES });
  expect(waited).toMatchObject({ above: 0, first: RELEASES });
  // Whoever is late does not push it away from under her hand.
  expect(rowsIn(came)).toEqual([places, ['reed-9'], ['rain', 'rex']]);
  expect(unasked).toMatchObject({ below: 'unasked', above: 0 });
  // The posts stand below them all.
  expect(asked).toMatchObject({ asks: true, below: POSTS, above: 2 });
  expect(rowsIn(asked)).toEqual(rowsIn(came));
  expect(asked && litIn(asked)).toEqual(RELEASES);
  // Nobody owes a row any more.
  expect(ends('r', [...here, support])).toMatchObject({ below: 'unasked', above: 2 });

  // Until they are there nothing is shown for them, and whoever comes then waits.
  const early = [...here, { isDue: true }, wish];
  expect(ends('r', early)).toMatchObject({ asks: true, below: null, above: 0 });
  const behind = ends('r', [...early, support]);
  expect([namesOf(behind?.late), namesOf(behind?.waiting)]).toEqual([[], ['rain', 'rex']]);
  // It is said once, and not of the next letter.
  const next: Step = { typed: 're', asksAtOnce: false };
  const again: Step = { typed: 'r' };
  expect(ends('r', [...steps, next, again])).toMatchObject({ asks: false, below: 'unasked' });
});

test('an arrow leads to the way to the posts, Enter takes it, and the first of them is lit', () => {
  const { known, older, names, support } = answersTo({ typed: 'r', names: ['reed-9'] });
  const goal: Goal = { kind: 'search' };
  const reach: Step = { act: { type: 'reach', goal } };
  const steps = [known, older, names, support, reach, enter()];
  expect(run('r', steps).map(litIn).slice(-3)).toEqual([RELEASES, goal, goal]);
  expect(ledTo(run('r', steps))).toEqual([goal]);
  const wish: Step = { asksAtOnce: true };
  const lit = (...more: Step[]) => {
    const light = ends('r', [...steps, wish, ...more]);
    return light && litIn(light);
  };
  expect(lit({ below: () => ({ typed: 'r', found: POSTS }) })).toEqual(post(52));
  expect(lit({ below: () => ({ typed: 'r', found: [] }) })).toEqual(RELEASES);
});

test('one letter that the address says asks for posts at once', () => {
  const { known, older, names, support, below } = answersTo({ typed: 'r' });
  const lights = run('r', [{ asksAtOnce: true }, known, older, names, support, below]);
  expect(lights.slice(1).map(({ asks }) => asks)).toEqual(Array(6).fill(true));
  expect(lights.at(-1)).toMatchObject({ below: POSTS, first: RELEASES });
  // Without letters nobody searches.
  expect(ends('', [{ asksAtOnce: true }, known])?.asks).not.toBe(true);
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

test('a swarm that lets her in no more takes its rows and the light with it', () => {
  const names = (rows: readonly Place[] | null | undefined) => rows?.map(({ name }) => name);
  const {
    known,
    older,
    names: called,
    below,
    support,
  } = answersTo({
    typed: 'pro',
    names: ['pro-1'],
    others: ['promises'],
    strangers: ['pro-9'],
  });
  const all = [known, older, called, support];
  const nothing = { topics: null, names: null, hasLine: false };
  const ways: Record<string, Step> = {
    'she has signed out': { without: ['support'] },
    // Its name still leads to its door.
    'it refuses her': { support: nothing },
    'it lets in somebody else': { support: { ...nothing, hasLine: true } },
  };
  const promises = place('topic', 'promises', 'support');
  expect(ends('pro', all)).toMatchObject({ shown: [promises], first: promises });
  for (const [way, gone] of Object.entries(ways)) {
    const light = ends('pro', [...all, gone]);
    expect(names(light?.shown), way).toEqual([]);
    expect(names(light?.called), way).toEqual(['pro-1']);
    // Its topics had not come yet.
    const early: Step = { support: { names: support.support.names } };
    expect(names(ends('pro', [known, older, called, early, gone])?.called)).toEqual(['pro-1']);
    // An Enter that waited is not for what is lit next.
    const waited = [known, called, support, enter(), gone, older, below];
    expect(ledTo(run('pro', waited)), way).toEqual([]);
    const reach: Step = { act: { type: 'reach', goal: promises } };
    expect(ledTo(run('pro', [...all, reach, gone, enter()])), way).not.toContainEqual(promises);
  }

  // Without its line, or asked anew, it has still said so.
  for (const same of [drops('support'), { support: { older: null } }]) {
    const light = ends('pro', [...all, same]);
    expect(names(light?.shown)).toEqual(['promises']);
    expect(light?.first).toEqual(promises);
  }
  // One that comes in is like one that answers late.
  const without: Step = { without: ['support'] };
  const come: Step = { ...support, without: [] };
  const light = ends('pro', [without, known, older, called, come]);
  expect(names(light?.shown)).toEqual(['promises']);
  expect(names(light?.called)).toEqual(['pro-1', 'pro-9']);
  expect(light?.first).toEqual(place('member', 'pro-1'));
});

test('after Back the list waits for the row she left, but only as long as it can come', () => {
  const says = (swarm: string, typed: string, topics: string[], names: string[] = []): Step => ({
    [swarm]: {
      topics: topics.map((name) => topicIn(name, swarm)),
      hasAllTopics: true,
      names: { typed, found: names },
    },
  });
  const all = { ...SWARMS, office: { ...NOBODY, swarm: 'office', isOpen: false } };
  const road = place('topic', 'road', 'support');
  const six = ['roa', 'rob', 'roc', 'rod', 'roe', 'rof'];
  const [here, none]: [Step, Step] = [
    says('platform', 'ro', six, ['rolf']),
    { below: () => ({ typed: 'ro', found: [] }) },
  ];
  const [five, last] = [six.slice(0, 5), [...six.slice(0, 4), 'road']];
  const at = (...steps: Step[]) => run('ro', steps, road, all).at(-1);
  // Nothing stands before it is there, and then all of it does as she knows it.
  expect(rowsIn(at(here, none))).toEqual([[], undefined, undefined]);
  const back = at(here, none, says('support', 'ro', ['road']));
  expect(rowsIn(back)).toEqual([last, ['rolf'], []]);

  const table: [string, Step[]][] = [
    ['its swarm has answered without it', [says('support', 'ro', [])]],
    ['its swarm has gone', [{ without: ['support'] }]],
    ['its swarm has no line', [drops('support')]],
    ['it has waited for long enough', [{ isDue: true }]],
  ];
  for (const [when, steps] of table)
    // Office owes its answer all the while.
    expect(rowsIn(at(here, none, ...steps)), when).toEqual([five, ['rolf'], []]);
  // With another letter she looks for something else.
  const next = [
    { typed: 'roa' },
    says('platform', 'roa', six),
    { below: () => ({ typed: 'roa', found: [] }) },
  ];
  expect(rowsIn(at(here, none, ...next))).toEqual([['roa'], [], []]);
  // It comes after all, and no longer takes the light.
  const late = at(here, none, { isDue: true }, says('support', 'ro', ['road']));
  expect(rowsIn(late)).toEqual([five, ['rolf'], ['road']]);
  expect(late && litIn(late)).toEqual(place('topic', 'roa'));
  // What stands does not go again when its swarm is back.
  expect(rowsIn(at(here, drops('support'), returns('support'), none))).toEqual([
    five,
    ['rolf'],
    [],
  ]);
  // A post comes with the members, once all of them are known or late.
  const left = run('ro', [here], post(40), all).at(-1);
  expect(rowsIn(left)).toEqual([[], undefined, undefined]);
  const posts: Step = { below: () => ({ typed: 'ro', found: POSTS }) };
  const came = run('ro', [here, posts, { isDue: true }], post(40), all).at(-1);
  expect(rowsIn(came)).toEqual([five, ['rolf'], []]);
  expect(came && litIn(came)).toEqual(post(40));
  // Without Back nobody waits.
  expect(rowsIn(run('ro', [here, none], null, all).at(-1))).toEqual([five, ['rolf'], []]);
});

test('when a swarm goes, the rows of the others stay as they stand', () => {
  const { known, older, names, support } = answersTo({
    ...{ typed: 're', older: 're', names: ['reed-9'] },
    ...{ others: ['replies'], strangers: ['rex'] },
  });
  const search: Step = { below: () => ({ typed: 're', found: [{ kind: 'search' }] }) };
  const office: Step = {
    office: { topics: [topicIn('recipes', 'office')], names: { typed: 're', found: ['reg'] } },
  };
  const all = { ...SWARMS, office: { ...NOBODY, swarm: 'office', isOpen: false } };
  const steps = [known, names, support, search, older, office];
  const places = ['releases', 'refunds'];
  expect(rowsIn(run('re', steps, null, all).at(-1))).toEqual([
    [...places, 'replies'],
    ['reed-9', 'rex'],
    ['re', 'reg'],
  ]);
  const light = run('re', [...steps, { without: ['support'] }], null, all).at(-1);
  // What has room now comes at the end like all that is late.
  expect(rowsIn(light)).toEqual([places, ['reed-9'], ['re', 'reg', 'recipes']]);
  expect(light).toMatchObject({ first: RELEASES });
  // An arrow had led to one of the gone swarm: not to what moves up into its place.
  const rex = place('member', 'rex', 'support');
  const reach: Step = { act: { type: 'reach', goal: rex } };
  const reached = run('re', [...steps, reach, { without: ['support'] }, enter()], null, all);
  expect(reached.map(litIn).slice(-3)).toEqual([rex, RELEASES, RELEASES]);
  expect(ledTo(reached)).toEqual([RELEASES]);
  // And what of it had come late goes with it.
  const slow = [known, names, search, older, { isDue: true }, support];
  expect(rowsIn(run('re', slow, null, all).at(-1))).toEqual([
    places,
    ['reed-9'],
    ['re', 'replies', 'rex'],
  ]);
  const left = run('re', [...slow, { without: ['support'] }], null, all).at(-1);
  expect(rowsIn(left)).toEqual([places, ['reed-9'], ['re']]);
});
