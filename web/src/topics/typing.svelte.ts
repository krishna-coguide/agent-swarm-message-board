// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { tick } from 'svelte';
import type { Board } from '../board/board';
import { asksPosts, type Goal, isSameGoal, rowsOf } from '../jump/light';
import { begins, isSame, type Place, places as placesFor } from '../jump/places';
import type { Jump } from '../jump/search.svelte';
import { isForInput } from '../parts/keys';
import type { Topic } from '../wire';

/** What the page shows while somebody types. */
type Shown = {
  readonly topics: readonly Topic[];
  /** Where something is new for her. */
  readonly news: readonly string[];
};

export type Standing = 'above' | 'register';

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
  /** Where the name that Enter opens is lit on the page: it can stand there twice, in the register too. Each
   * name asks for it, so it is said only when it changes. */
  litAt = $state<`${Standing} ${string}` | null>(null);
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
  /** Of another swarm. */
  readonly elsewhere = $derived.by(
    () => this.#topics.find(({ swarm }) => swarm !== this.board.swarm) ?? null,
  );
  /** A member who came once the light had gone elsewhere. */
  readonly late = $derived.by(() => this.drawn.late.find(({ kind }) => kind === 'member') ?? null);
  /** Those of the page's list that fit. Hundreds of names ask for it, so it hangs on no answer. */
  readonly #fitting = $derived.by((): readonly string[] => {
    const { swarm } = this.board;
    const topics = this.shown()?.topics.map(({ name, posts }) => ({ name, posts, swarm })) ?? [];
    const found = placesFor(this.words, { hers: [], pages: [], topics });
    return found.map(({ name }) => name);
  });
  /** All topics of this swarm that fit. */
  readonly hits = $derived.by((): readonly string[] => [
    ...this.#fitting,
    ...this.#beside.map(({ name }) => name),
  ]);
  /** What the arrows go through where no list stands under the field: each name of the page once. */
  readonly ways = $derived.by((): readonly Goal[] | null => {
    if (!this.onPage) return null;
    const { swarm } = this.board;
    const ways: Goal[] = [
      ...this.onPage.map((name): Place => ({ kind: 'topic', name, swarm })),
      ...this.rows.filter(this.#isApart),
    ];
    // Nobody gets less for it that no list stands there.
    const rest = (this.#found?.rows ?? []).filter(
      (row) => !ways.some((way) => isSameGoal(way, row)),
    );
    return [...ways, ...rest];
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
  /** All that is found, in the order in which it stands where there is no list. What came late stands at the
   * end, or it would push away what is under her hand. */
  readonly rows = $derived.by((): readonly Place[] => {
    const places = this.#found?.places ?? [];
    const isTopic = ({ kind }: Place) => kind === 'topic';
    const [others, topics] = [places.filter((one) => !isTopic(one)), places.filter(isTopic)];
    return [...others, ...topics, ...this.drawn.members, ...this.drawn.late];
  });
  /** One of those who stand beside the field in any case. */
  readonly #isApart = (place: Place): boolean =>
    [this.elsewhere, this.beside, this.late].some((one) => one !== null && isSame(one, place));
  /** They, and where Enter leads if nothing else says it. */
  readonly apart = $derived.by((): readonly Place[] => {
    const { unsaid } = this;
    const isLed = (place: Place) => unsaid !== null && isSame(unsaid, place);
    const isOnPage = unsaid !== null && this.isUnsaid(unsaid.name) && !this.#isApart(unsaid);
    if (!unsaid || isOnPage) return this.rows.filter(this.#isApart);
    const stands = this.rows.filter((place) => this.#isApart(place) || isLed(place));
    return stands.some(isLed) ? stands : [...stands, unsaid];
  });
  /** That is what the letters now in the field have found. */
  readonly isDrawn = $derived.by(() => this.drawn.words === this.words.trim());
  readonly canSearch = $derived.by(() => this.board.offlineSince === null);
  /** The search will be offered in any case, whatever anybody answers. */
  readonly willSearch = $derived.by(
    () => this.canSearch && asksPosts({ typed: this.words, place: null }) === true,
  );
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

  /** Not state: where Enter led last, and for which letters. */
  #led: { words: string; goal: Goal } | null = null;
  /** Where Enter leads, or led when the caret went to what stands beside the field: that may not change under
   * her hand. */
  readonly led = $derived.by((): Goal | null => {
    const { words } = this;
    const jump = this.jump();
    const { lit, isInField } = jump;
    if (lit || isInField || this.#led?.words !== words) this.#led = lit && { words, goal: lit };
    const goal = this.#led?.goal ?? null;
    return goal && 'swarm' in goal && !jump.isHers(goal.swarm) ? null : goal;
  });
  /** That, if the field cannot say all of it: it has to stand somewhere else. */
  readonly unsaid = $derived.by((): Place | null => {
    const goal = this.led;
    if (!goal || !('name' in goal)) return null;
    const isElsewhere = goal.kind !== 'swarm' && goal.swarm !== this.board.swarm;
    return isElsewhere || !begins(goal.name, this.words) ? goal : null;
  });
  /** Of a topic of this page. */
  isUnsaid(name: string): boolean {
    const { unsaid } = this;
    return unsaid?.kind === 'topic' && unsaid.swarm === this.board.swarm && unsaid.name === name;
  }

  /** Of a topic of this page. One that is too old for its list can stand there with something new. */
  isHit(name: string): boolean {
    const hasNews = () => this.shown()?.news.includes(name) === true;
    return this.#fitting.includes(name) || (hasNews() && this.hits.includes(name));
  }
  /** Only where she sees it. Elsewhere the field says where Enter goes. */
  isLitAt(name: string, at: Standing): boolean {
    return this.litAt === `${at} ${name}`;
  }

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
    this.#led = null;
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
