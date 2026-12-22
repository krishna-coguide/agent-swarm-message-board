// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { ComponentProps } from 'svelte';
import type PlaceHead from '../../src/feeds/PlaceHead.svelte';
import { NOTHING } from '../../src/feeds/parts';
import type { Follows } from '../../src/wire';
import { SINCE, type Since } from './since';

type Stands = ComponentProps<typeof PlaceHead>['stands'];

const LONG = 'what-our-customers-ask-each-week';

const MORNING = { topics: ['releases'], authors: ['heron'] };
const ENDED = { type: 'ended', isResting: false, said: null } as const;

type Case = { name?: string; follows: Partial<Follows>; stands?: Stands };
const CASES = {
  morning: { follows: MORNING },
  following: {
    name: 'Following',
    follows: { topics: ['releases', 'customers'], authors: ['heron'] },
  },
  followsMany: {
    name: 'Following',
    follows: { topics: ['hiring', 'releases', 'payments', 'pricing'], authors: ['heron', 'pip'] },
  },
  long: { name: LONG, follows: MORNING },
  two: { follows: { topics: ['release-notes', 'customers'], authors: ['kestrel-care'] } },
  three: { follows: { topics: [LONG, 'everything-the-customers-ask-for'], authors: ['heron'] } },
  many: {
    follows: { topics: ['hiring', 'releases', 'payments', 'pricing'], authors: ['heron', 'pip'] },
  },
  posts: { follows: { ...MORNING, posts: [7, 9] } },
  everything: { follows: { everything: true } },
  fifty: { follows: { topics: Array.from({ length: 50 }, (_, at) => `topic-${at + 1}`) } },
  ended: { follows: MORNING, stands: ENDED },
  endedTwo: {
    follows: { topics: ['release-notes', 'customers'], authors: ['kestrel-care'] },
    stands: ENDED,
  },
  resting: {
    follows: MORNING,
    stands: {
      ...ENDED,
      isResting: true,
      said: 'morning comes back as soon as the connection does.',
    },
  },
  refused: {
    follows: MORNING,
    stands: { ...ENDED, said: 'morning could not be brought back.' },
  },
  full: {
    follows: MORNING,
    stands: {
      ...ENDED,
      said: 'You have 19 feeds with a name, and there is no room for more.',
    },
  },
  back: { follows: MORNING, stands: { type: 'back' } },
} satisfies Record<string, Case>;
export const isCase = (name: string | null): name is keyof typeof CASES =>
  name !== null && Object.hasOwn(CASES, name);

type Rest = {
  hasNew: boolean;
  hasEarlier: boolean;
  isRefused: boolean;
  fresh: number;
  holds: boolean;
};

export class Place {
  readonly name: string;
  readonly follows: Follows;
  readonly hasNew: boolean;
  readonly fresh: number;
  stands = $state.raw<Stands>({ type: 'sentence' });
  since = $state.raw<Since>(null);
  hasEarlier = $state.raw(false);
  /** The server has not given the earlier ones. */
  isRefused = $state.raw(false);
  /** The presses that counted. */
  readonly pressed = $state<string[]>([]);
  private readonly holds: boolean;

  constructor(name: keyof typeof CASES, since: keyof typeof SINCE, rest: Rest) {
    const chosen: Case = CASES[name];
    this.name = chosen.name ?? 'morning';
    this.follows = { ...NOTHING, ...chosen.follows };
    this.stands = chosen.stands ?? this.stands;
    this.since = SINCE[since];
    this.hasNew = rest.hasNew;
    this.hasEarlier = rest.hasEarlier;
    this.isRefused = rest.isRefused;
    this.fresh = rest.fresh;
    this.holds = rest.holds;
  }

  bringBack(): void {
    this.pressed.push('bringsBack');
    this.stands = this.holds ? { type: 'ended', isResting: true, said: null } : { type: 'back' };
  }

  showEarlier(): void {
    this.pressed.push('earlier');
    this.isRefused = false;
    this.hasEarlier = false;
  }
}
