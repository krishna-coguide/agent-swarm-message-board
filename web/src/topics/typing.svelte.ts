// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { tick } from 'svelte';
import type { Board } from '../board/board';
import { type Goal, rowsOf } from '../jump/light';
import { isSame, type Place, places as placesFor } from '../jump/places';
import type { Jump } from '../jump/search.svelte';
import { isForInput } from '../parts/keys';
import type { Topic } from '../wire';

/** What the page shows while somebody types. */
type Shown = {
  readonly topics: readonly Topic[];
  /** Where something is new for her. */
  readonly news: readonly string[];
};

/** What stands below the places, all of it at once. */
type Drawn = {
  readonly words: string;
  readonly members: readonly Place[];
  readonly canSearch: boolean;
  /** What came after that. */
  readonly late: readonly Place[];
  /** Nothing was found, no place either. What is late takes the place of nothing. */
  readonly isNone: boolean;
  /** `isNowhere` at that moment. */
  readonly wasNowhere: boolean;
};
const NOTHING: Drawn = {
  ...{ words: '', members: [], canSearch: false, late: [] },
  ...{ isNone: false, wasNowhere: false },
};

/** The one field "Search" while Topics is open: what of this page is found. Where Enter leads says the
 * `Jump`, here as everywhere. */
export class Typing {
  words = $state('');
  /** What is found and out of sight, and the way there. */
  away = $state.raw<{ says: string; arrow: '↑' | '↓'; show: () => void } | null>(null);
  /** With the field at the head of the page: what is found, in the order in which it stands there. */
  onPage = $state.raw<readonly string[] | null>(null);
  /** Brings a topic of the page into sight. Null while no page stands there. */
  show: ((name: string) => void) | null = null;

  readonly #found = $derived.by(() => this.jump().list);
  readonly #topics = $derived.by(() =>
    [...(this.#found?.places ?? []), ...(this.#found?.late ?? [])].filter(
      ({ kind }) => kind === 'topic',
    ),
  );
  /** Of this swarm, and not among those that the page has: too old for its list, or younger than it. */
  readonly #beside = $derived.by(() => {
    const shown = this.shown();
    if (!shown) return [];
    return this.#topics
      .filter(({ swarm }) => swarm === this.board.swarm)
      .filter(({ name }) => shown.topics.every((topic) => topic.name !== name));
  });
  /** The first of those that stand nowhere on the page: whoever follows it can have something new there. */
  readonly beside = $derived.by(
    () => this.#beside.find(({ name }) => !this.shown()?.news.includes(name)) ?? null,
  );
  /** All topics of this swarm that fit. */
  readonly hits = $derived.by((): readonly string[] => {
    const { swarm } = this.board;
    const topics = this.shown()?.topics.map(({ name, posts }) => ({ name, posts, swarm })) ?? [];
    const found = placesFor(this.words, { hers: [], pages: [], topics });
    return [...found, ...this.#beside].map(({ name }) => name);
  });
  /** What the arrows go through where no list stands under the field: each name of the page once. */
  readonly ways = $derived.by((): readonly Goal[] | null => {
    if (!this.onPage) return null;
    const { swarm } = this.board;
    const others = this.#topics.filter((topic) => topic.swarm !== swarm);
    return [
      ...this.onPage.map((name): Place => ({ kind: 'topic', name, swarm })),
      ...others,
      ...(this.beside ? [this.beside] : []),
    ];
  });
  /** Not state: what was drawn last below the places. */
  #drawn: Drawn = NOTHING;
  /** While that of the new letters is on its way, that of the letters before stands on. */
  readonly drawn = $derived.by((): Drawn => {
    const [found, words] = [this.#found, this.words.trim()];
    if (!words || !found) return (this.#drawn = NOTHING);
    const { below, late, members, places } = found;
    if (!members || !below) {
      const stays = (one: Place) =>
        this.jump().isHers(one.swarm) && !places.some((place) => isSame(place, one));
      const { members, late, isNone, ...rest } = this.#drawn;
      return (this.#drawn = {
        ...{ ...rest, isNone: isNone && places.length === 0 },
        ...{ members: members.filter(stays), late: late.filter(stays) },
      });
    }
    return (this.#drawn = {
      ...{ words, members, late },
      canSearch: rowsOf(below).some(({ kind }) => kind === 'search'),
      isNone: places.length + members.length === 0,
      wasNowhere: words === this.#drawn.words ? this.#drawn.wasNowhere : this.isNowhere,
    });
  });
  readonly canSearch = $derived.by(() => this.board.offlineSince === null);
  /** Nothing fits, and nobody can say yet that no topic is called so. */
  readonly isUnsure = $derived.by(
    () => this.hits.length === 0 && (!this.shown() || !this.#found?.knows),
  );
  /** No topic of this swarm fits, and that is known. */
  readonly saysNone = $derived.by(() => this.hits.length === 0 && !this.isUnsure);
  /** In none of her swarms is a topic called so. Else that is only known of this one. */
  readonly isNowhere = $derived.by(
    () => this.#found?.knows === 'everywhere' && this.#topics.length === 0,
  );
  /** The topic of this swarm that Enter opens. */
  readonly lit = $derived.by(() => {
    const goal = this.jump().lit;
    return goal?.kind === 'topic' && goal.swarm === this.board.swarm ? goal.name : null;
  });

  get swarm(): string {
    return this.board.swarm;
  }

  constructor(
    private readonly board: Board,
    /** Null until the page is there. */
    private readonly shown: () => Shown | null,
    private readonly left: { words: string },
    private readonly jump: () => Jump,
  ) {
    this.words = left.words;
  }

  hear(words: string): void {
    this.words = words;
    this.left.words = words;
  }

  /** Nobody looks at it any more. */
  forget(): void {
    this.#drawn = NOTHING;
  }

  /** Before the `Jump` hears it. */
  press(event: KeyboardEvent): void {
    if (isForInput(event)) return;
    if (event.key === 'Escape') {
      this.hear('');
      if (event.target instanceof HTMLElement) event.target.blur();
    } else if (this.onPage && ['ArrowDown', 'ArrowUp'].includes(event.key)) void this.#goAlong();
  }

  /** Only where no list stands under the field: else the page stands still. */
  async #goAlong(): Promise<void> {
    await tick();
    if (this.lit !== null) this.show?.(this.lit);
  }
}
