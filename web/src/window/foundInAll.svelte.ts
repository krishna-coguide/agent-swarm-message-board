// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { untrack } from 'svelte';
import type { Board, PlacedRow } from '../board/board';
import { FromEach, PATIENCE_MS } from '../board/fromEach.svelte';
import type { LiveTogether } from '../board/together.svelte';
import { swarms } from '../remembered';
import type { Topic } from '../wire';
import { Names } from '../writing/told.svelte';
import { apartOf } from './apart';
import { Searching } from './searching.svelte';
import { topicsNear } from './slip';

const FEED = { type: 'swarm' } as const;

type Member = { readonly board: Board; readonly name: string };
type PlacedTopic = { readonly board: Board; readonly topic: Topic };

/** Whose names begin with a word, in each swarm. */
class Called {
  readonly #boards: () => readonly Board[];
  readonly #names: FromEach<string[]>;
  /** All have answered, or have taken too long. From then on nobody comes in above what she reads. */
  #isSeen = $state(false);
  #patience: ReturnType<typeof setTimeout> | undefined;

  /** Null until it is seen. */
  readonly members = $derived.by((): readonly Member[] | null => {
    if (!this.#isSeen) return null;
    return this.#boards().flatMap((board) =>
      (this.#names.of(board) ?? []).map((name) => ({ board, name })),
    );
  });

  constructor(
    readonly word: string,
    boards: () => readonly Board[],
  ) {
    this.#boards = boards;
    this.#names = new FromEach(
      boards,
      // Without its names the posts are worth reading all the same.
      (board, signal) =>
        new Names((call, end) => board.ask(call, end)).find(word, signal).catch(() => []),
      () => !this.#isSeen,
      () => {},
      () => !this.#isSeen,
    );
  }

  /** In an effect, once there are rows, or it is known that there are none. */
  follow(): void {
    this.#names.follow();
    if (this.#isSeen) return;
    const heard = this.#boards().filter(({ offlineSince }) => offlineSince === null);
    if (heard.every((board) => this.#names.hasAnswered(board))) this.#isSeen = true;
    else if (heard.some((board) => this.#names.hasAnswered(board)))
      this.#patience ??= setTimeout(() => (this.#isSeen = true), PATIENCE_MS);
  }

  /** Nothing stands there now, so whoever comes in still finds a place. */
  wait(): void {
    clearTimeout(this.#patience);
    this.#patience = undefined;
    this.#isSeen = false;
  }

  close(): void {
    clearTimeout(this.#patience);
    this.#names.close();
  }
}

/** What a search through all swarms has found, and what it may say of it. Made with the page. */
export class FoundInAll {
  readonly #together: LiveTogether;
  readonly #words: () => string;
  readonly #round: () => number;
  readonly searching: Searching;
  #called = $state.raw<Called | null>(null);

  /** Every swarm that she is signed in to, also in a browser that keeps nothing. */
  readonly #all = $derived.by(() => {
    const { boards, silent } = this.#together;
    const names = [boards, silent, swarms()].flatMap((some) => some.map(({ swarm }) => swarm));
    return names.filter((name, at) => names.indexOf(name) === at).sort();
  });
  readonly #silent = $derived.by(() => this.#together.silent.map(({ swarm }) => swarm));
  readonly #rows = $derived.by(() => {
    const words = this.#words();
    return words ? this.#together.list(FEED, words).rows : null;
  });
  readonly #hasRows = $derived.by(() => (this.#rows?.length ?? 0) > 0);
  readonly #unanswered = $derived.by(() => this.#unansweredFor(this.#words()));
  /** Those that nobody hears, and that have not answered. One that has and drops afterwards was
   * searched. */
  readonly missing = $derived.by(() =>
    this.#unanswered.filter((swarm) => this.#silent.includes(swarm)),
  );
  /** Somebody still owed an answer when the first rows stood there. Then the line has its place from
   * the start, or it would push down what she reads. */
  readonly #wasOwed = $derived.by(() => {
    void [this.#words(), this.#round()];
    return this.#hasRows && untrack(() => this.#unanswered.length > 0);
  });
  readonly hasLine = $derived.by(() => this.#hasRows && (this.#wasOwed || this.missing.length > 0));

  readonly #isNowhere = $derived.by(
    () => this.#words() !== '' && this.#settled(this.#words())?.length === 0,
  );
  readonly apart = $derived.by(() => {
    if (!this.#isNowhere || this.isOffline) return null;
    return apartOf(this.#words(), (words) => (this.isRested ? this.#settled(words) : null));
  });
  /** The only word, if it is nowhere. It can still be the name of somebody or something. */
  readonly lone = $derived.by(() => (this.apart ? this.searching.word : ''));
  /** Whose names begin with the only word. */
  readonly members = $derived.by(() => {
    const { word } = this.searching;
    if (!word) return [];
    return this.#called?.word === word ? this.#called.members : null;
  });
  readonly #topics = $derived.by(() =>
    this.#together.boards.flatMap((board) =>
      (board.topics?.topics ?? []).map((topic): PlacedTopic => ({ board, topic })),
    ),
  );
  readonly topics = $derived.by(() =>
    this.lone ? this.#topics.filter(({ topic }) => topic.name.startsWith(this.lone)) : [],
  );
  /** One slip away, if nobody and nothing is called so. */
  readonly topicsNear = $derived.by((): PlacedTopic[] => {
    if (!this.lone || this.members?.length || this.topics.length) return [];
    return this.#together.boards.flatMap((board) =>
      topicsNear(this.lone, board.topics?.topics ?? []).map((topic) => ({ board, topic })),
    );
  });

  /** She has stopped typing. */
  readonly isRested = $derived.by(() => this.searching.rested === this.#words());
  /** Nobody can be asked. */
  readonly isOffline = $derived.by(() => {
    const silent = this.#together.isTooOld ? this.#unanswered : this.missing;
    return this.#words() !== '' && silent.length === this.#all.length;
  });
  /** One of them is only out of reach, and is searched once it is back. */
  readonly isDropped = $derived.by(() =>
    this.#together.silent.some(
      ({ swarm, silence }) => silence.type === 'unreached' && this.missing.includes(swarm),
    ),
  );
  get isTooOld(): boolean {
    return this.#together.isTooOld;
  }

  /** Null while something is on its way. Together, or the members would push down what she is about to
   * press. */
  readonly groups = $derived.by(
    (): readonly { name: string; rows: readonly PlacedRow[] }[] | null => {
      if (!this.#rows || !this.members || this.isOffline) return null;
      if (this.#hasRows) return [{ name: '', rows: this.#rows }];
      return this.#isNowhere && this.apart ? this.apart.groups : null;
    },
  );
  readonly head = $derived.by(() => {
    if (this.apart) return this.apart.head;
    if (this.isOffline) return this.#words();
    return !this.groups && this.isRested ? 'Searching' : 'Results';
  });

  /** `round`: another one each time something is let in. */
  constructor(together: LiveTogether, words: () => string, round: () => number) {
    this.#together = together;
    this.#words = words;
    this.#round = round;
    this.searching = new Searching(words, () => this.groups !== null);
    $effect(() => {
      const { word } = this.searching;
      if (!word) return;
      const called = untrack(() => new Called(word, () => together.boards));
      this.#called = called;
      return () => called.close();
    });
    $effect(() => {
      if (this.#hasRows || this.#isNowhere) this.#called?.follow();
      else this.#called?.wait();
    });
  }

  #unansweredFor(words: string): string[] {
    const { boards } = this.#together;
    const hasAnswered = (swarm: string) =>
      boards.some((board) => board.swarm === swarm && board.list(FEED, words).rows !== null);
    return words ? this.#all.filter((swarm) => !hasAnswered(swarm)) : [];
  }

  /** Null as long as anybody who can be heard still owes an answer: the list of all goes on without one
   * that is late, but that something is nowhere only all of them can say. */
  #settled(words: string): readonly PlacedRow[] | null {
    const isOwed = this.#unansweredFor(words).some((swarm) => !this.#silent.includes(swarm));
    return isOwed ? null : this.#together.list(FEED, words).rows;
  }
}
