// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { SvelteMap } from 'svelte/reactivity';
import type { Refused } from '../../src/feeds/carryOut';
import type { Rows } from '../../src/feeds/count';
import { Offered } from '../../src/feeds/offered.svelte';
import { NOTHING } from '../../src/feeds/parts';
import type { Outcome, Press } from '../../src/feeds/press';
import { Shaping } from '../../src/feeds/shaping.svelte';
import type { Pressed } from '../../src/feeds/smallLine';
import type { Follows, Topic } from '../../src/wire';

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

/** She follows all there is. */
const ALL: Follows = {
  ...NOTHING,
  topics: ['releases', 'customers', 'payments', 'refunds', 'pricing', 'incidents', LONG],
  authors: ['heron', 'kestrel-care', 'moss', 'pip', 'tern-lead', NIGHT],
};
const TOPICS: Topic[] = ALL.topics.map((name, at) => ({
  name,
  posts: 9,
  last_item: 99 - at,
  last: 99 - at,
  hours: [],
  recent_authors: [],
}));

const now = () => Math.floor(Date.now() / 1000);

function rowsOf({ topics, authors }: Follows): Rows {
  const rows = [...topics, ...authors].flatMap((name, word) => {
    const [all, today] = BROUGHT[name] ?? [2, 1];
    const post = (item: number, ago: number) => ({
      listed: {
        item: word * 100 + item,
        author: 'moss',
        topics: [name],
        posted_at: now() - ago,
        kind: { type: 'post', title: `What is new about ${name}` },
      },
    });
    return [
      ...Array.from({ length: all }, (_, at) => post(at, at < today ? 60 : 3 * 86_400)),
      post(99, 10 * 86_400),
    ];
  });
  return rows.toSorted((a, b) => b.listed.posted_at - a.listed.posted_at) as unknown as Rows;
}

type Found = { members?: string[]; older?: boolean };

/** An open sentence, and all that is around it. */
export class Opened {
  readonly feeds = new SvelteMap<string, Follows>();
  isOffline = $state.raw(false);
  running = $state.raw<Pressed | null>(null);
  wants = $state.raw<Follows>({ ...NOTHING, topics: ['releases'], authors: ['heron'] });
  called = $state.raw('');
  from = $state.raw<Follows>(NOTHING);
  topics = $state.raw(TOPICS);
  /** The feed that was opened last, of those with a number. */
  latest = $state.raw(20);
  /** How often what stands below the sentence was pressed. */
  below = 0;
  /** Her letters that are looked for, where the tests give the answers. */
  readonly looks = new SvelteMap<string, (found: Found) => void>();
  private readonly answers = new SvelteMap<string, PromiseWithResolvers<Found>>();
  readonly pressed: Press[] = [];
  /** What the server says to the next press. Without one it says nothing. */
  answer: ((press: Press) => Outcome | Refused) | null = (press) =>
    press.type === 'end'
      ? { type: 'ended', brings: press.saw }
      : { type: 'done', follows: press.wants, isBack: false };
  readonly shaping: Shaping;
  readonly offered = new Offered(this, () => this.shaping);

  constructor(
    name: Case,
    words: { topics: string[]; authors: string[] } | null,
    private readonly holds: boolean,
  ) {
    const { topics, authors, called = null } = { called: undefined, ...CASES[name], ...words };
    this.wants = { ...NOTHING, topics, authors };
    if (called) this.feeds.set(called, this.wants);
    if (name === 'nineteen')
      for (let at = 1; at <= 19; at++) this.feeds.set(`feed-${at}`, this.wants);
    this.shaping = new Shaping(this, this, called);
  }

  readonly lacksNames = false;

  get fitsNothing(): boolean {
    return this.offered.fitsNothing;
  }

  get best(): Follows | null {
    return this.offered.best;
  }

  get known() {
    const { topics, holds } = this;
    return { me: 'dana', topics, hasTopics: true, hasOlder: holds, following: ALL, heard: [] };
  }

  membersFrom = async (start: string) =>
    this.holds
      ? ((await this.look(start)).members ?? [])
      : ALL.authors.filter((name) => name.startsWith(start));
  hasTopic = async (name: string) => (await this.look(name)).older ?? false;

  /** One answer for both. */
  private look(letters: string): Promise<Found> {
    const known = this.answers.get(letters) ?? Promise.withResolvers<Found>();
    this.answers.set(letters, known);
    this.looks.set(letters, known.resolve);
    return known.promise;
  }

  /** The last one has never been opened here, nor has one without a number. */
  openedAt = (name: string): number | null => {
    const at = Number(name.split('-')[1]);
    return !at || at === 19 ? null : now() - Math.abs(at - this.latest) * 86_400;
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
