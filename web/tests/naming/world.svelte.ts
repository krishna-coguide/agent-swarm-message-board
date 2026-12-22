import { SvelteMap } from 'svelte/reactivity';
import type { Refused } from '../../src/feeds/carryOut';
import type { Rows } from '../../src/feeds/count';
import { isNothing, isSame, NOTHING, without } from '../../src/feeds/parts';
import type { Outcome, Press } from '../../src/feeds/press';
import { Shaping } from '../../src/feeds/shaping.svelte';
import type { Pressed } from '../../src/feeds/smallLine';
import type { Follows } from '../../src/wire';

const LONG = 'everything-the-customers-ask-for';

const NIGHT = 'the-one-who-answers-in-the-night';

/** What stands there at first, and what she has done by then. */
const CASES = {
  made: { topics: ['releases'], authors: ['heron'] },
  two: { topics: ['releases', 'customers'], authors: ['heron'] },
  one: { topics: ['releases'], authors: [] },
  morning: { topics: ['refunds', 'releases'], authors: ['heron'], called: 'morning' },
  long: { topics: ['refunds', 'releases'], authors: ['heron'], called: LONG },
  nineteen: { topics: ['releases', 'customers'], authors: ['heron'] },
};
export type Case = keyof typeof CASES;
export const isCase = (name: string | null): name is Case => name !== null && name in CASES;

/** How many each word has brought in the last seven days, and how many of them today. */
const BROUGHT: Record<string, [number, number]> = {
  releases: [5, 3],
  heron: [6, 5],
  refunds: [31, 0],
  customers: [3, 0],
};

const NAMES: Follows[] = [
  ...['releases', 'customers', 'payments', 'refunds', 'pricing', 'incidents', LONG].map((name) => ({
    ...NOTHING,
    topics: [name],
  })),
  ...['heron', 'kestrel-care', 'moss', 'pip', 'tern-lead', NIGHT].map((name) => ({
    ...NOTHING,
    authors: [name],
  })),
];

const now = () => Math.floor(Date.now() / 1000);

function rowsOf({ topics, authors }: Follows): Rows {
  const rows = [...topics, ...authors].flatMap((name, word) => {
    const [all, today] = BROUGHT[name] ?? [2, 1];
    const post = (item: number, ago: number) =>
      ({ listed: { item: word * 100 + item, posted_at: now() - ago } }) as Rows[0];
    return [
      ...Array.from({ length: all }, (_, at) => post(at, at < today ? 60 : 3 * 86_400)),
      post(99, 10 * 86_400),
    ];
  });
  return rows.toSorted((a, b) => b.listed.posted_at - a.listed.posted_at);
}

/** An open sentence, and all that is around it. */
export class Opened {
  readonly feeds = new SvelteMap<string, Follows>();
  isOffline = $state.raw(false);
  running = $state.raw<Pressed | null>(null);
  wants = $state.raw<Follows>({ ...NOTHING, topics: ['releases'], authors: ['heron'] });
  called = $state.raw('');
  readonly pressed: Press[] = [];
  /** What the server says to the next press. Without one it says nothing. */
  answer: ((press: Press) => Outcome | Refused) | null = (press) =>
    press.type === 'end'
      ? { type: 'ended', brings: press.saw }
      : { type: 'done', follows: press.wants, isBack: false };
  readonly shaping: Shaping;

  constructor(name: Case, words: { topics: string[]; authors: string[] } | null) {
    const { topics, authors, called = null } = { called: undefined, ...CASES[name], ...words };
    this.wants = { ...NOTHING, topics, authors };
    if (called) this.feeds.set(called, this.wants);
    if (name === 'nineteen')
      for (let at = 1; at <= 19; at++) this.feeds.set(`feed-${at}`, this.wants);
    this.shaping = new Shaping(this, this, called);
  }

  /** The names below the sentence while she chooses. */
  get names(): Follows[] {
    const typed = this.shaping.choosing?.typed ?? '';
    const left = NAMES.filter((part) => !isNothing(without(part, this.wants)));
    const fitting = left.filter(({ topics, authors }) =>
      [...topics, ...authors].some((name) => name.startsWith(typed)),
    );
    return fitting.length > 0 ? fitting : left;
  }

  get fitsNothing(): boolean {
    const typed = this.shaping.choosing?.typed ?? '';
    return !NAMES.some(({ topics, authors }) =>
      [...topics, ...authors].some((name) => name.startsWith(typed)),
    );
  }

  beside = (by: 1 | -1): Follows | null => {
    if (this.fitsNothing) return null;
    const { hand } = this.shaping;
    const at = hand?.type === 'adds' ? this.names.findIndex((part) => isSame(part, hand.part)) : -1;
    return this.names[Math.max(0, at + by)] ?? null;
  };

  ask = (parts: Follows): Promise<Rows> => Promise.resolve(rowsOf(parts));

  carryOut = async (press: Press): Promise<Outcome | Refused> => {
    this.pressed.push(press);
    if (!this.answer) return new Promise(() => {});
    const outcome = this.answer(press);
    if (outcome.type === 'ended') this.feeds.delete(press.name);
    if (outcome.type === 'done') this.feeds.set(press.name, outcome.follows);
    return outcome;
  };

  change({ wants, called }: { wants?: Follows; called?: string }): void {
    if (wants) this.wants = wants;
    if (called !== undefined) this.called = called;
  }
}
