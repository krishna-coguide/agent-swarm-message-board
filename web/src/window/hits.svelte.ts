// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { untrack } from 'svelte';
import type { Board, List, MergedList, PlacedRow, Silence } from '../board/board';
import { apart } from '../board/apart.svelte';
import { FromEach, PATIENCE_MS } from '../board/fromEach.svelte';
import type { LiveTogether } from '../board/together.svelte';
import { swarms } from '../remembered';
import type { Source, Topic } from '../wire';
import { Names } from '../writing/told.svelte';
import { apartOf } from './apart';
import { rowsOf } from './choice.svelte';
import type { Placed } from './gathered.svelte';
import type { Met } from './met';
import { Searching } from './searching.svelte';
import { topicsNear } from './slip';

const FEED = { type: 'swarm' } as const;

/** What is searched: one swarm, or all of hers. */
export type Searched = {
  /** Everybody who has to answer. */
  readonly names: readonly string[];
  readonly boards: readonly Board[];
  /** Those that nobody hears. */
  readonly silent: readonly { readonly swarm: string; readonly silence: Silence }[];
  readonly isTooOld: boolean;
  list(words: string): Pick<MergedList, 'rows' | 'waiting' | 'hasMore' | 'letIn' | 'more'>;
  hasAnswered(board: Board, words: string): boolean;
  /** Also if its row does not stand there yet. */
  has(one: Placed, words: string): boolean;
  /** Each row says its swarm. */
  readonly isInAll: boolean;
};

const hasItem = (list: List, { item }: Placed) =>
  rowsOf(list).some(({ listed }) => listed.item === item);

export const inAll = (together: LiveTogether): Searched => ({
  /** Also in a browser that keeps nothing. */
  get names() {
    const { boards, silent } = together;
    const all = [boards, silent, swarms()].flatMap((some) => some.map(({ swarm }) => swarm));
    return all.filter((name, at) => all.indexOf(name) === at).sort();
  },
  get boards() {
    return together.boards;
  },
  get silent() {
    return together.silent;
  },
  get isTooOld() {
    return together.isTooOld;
  },
  list: (words) => together.list(FEED, words),
  hasAnswered: (board, words) => board.list(FEED, words).rows !== null,
  has: (one, words) => hasItem(one.board.list(FEED, words), one),
  isInAll: true,
});

export const inOne = (board: () => Board, source: () => Source): Searched => ({
  get names() {
    return [board().swarm];
  },
  get boards() {
    return [board()];
  },
  get silent() {
    const { offlineSince: since, swarm } = board();
    return since === null ? [] : [{ swarm, silence: { type: 'unreached', since } as const }];
  },
  get isTooOld() {
    return board().isOutdated;
  },
  list: (words) => {
    const list = board().list(source(), words);
    return {
      get rows() {
        return list.rows && rowsOf(list).map((row) => ({ board: board(), row }));
      },
      get waiting() {
        return list.waiting;
      },
      get hasMore() {
        return list.hasMore;
      },
      letIn: () => list.letIn(),
      more: () => list.more(),
    };
  },
  hasAnswered: (board, words) => board.list(source(), words).rows !== null,
  has: (one, words) => hasItem(one.board.list(source(), words), one),
  isInAll: false,
});

export type Member = { readonly board: Board; readonly name: string };
type PlacedTopic = { readonly board: Board; readonly topic: Topic };

const membersOf = (board: Board, names: readonly string[] | null): Member[] =>
  (names ?? []).map((name) => ({ board, name }));

/** Whose names begin with a word, in each swarm. */
class Called {
  readonly #boards: () => readonly Board[];
  readonly #names: FromEach<string[]>;
  /** Those that have said which posts have the word. Each is asked for names only then: a line answers one
   * question after the other, and the posts are what she looks for. */
  readonly #heard = $derived.by(() => this.#boards().filter(this.hasPosts));
  /** From then on nobody comes in above what she reads. */
  #isSeen = $state(false);
  #patience: ReturnType<typeof setTimeout> | undefined;

  /** Null until it is seen. What comes later is not shown any more. */
  readonly members = $derived.by((): readonly Member[] | null => {
    if (!this.#isSeen) return null;
    return this.#boards().flatMap((board) => membersOf(board, this.namesIn(board)));
  });

  constructor(
    readonly word: string,
    boards: () => readonly Board[],
    private readonly hasPosts: (board: Board) => boolean,
  ) {
    this.#boards = boards;
    this.#names = new FromEach(
      () => (this.#isSeen ? this.#boards().filter((board) => this.namesIn(board)) : this.#heard),
      // Without its names the posts are worth reading all the same.
      (board, signal) =>
        new Names((call, end) => board.ask(call, end)).find(word, signal).catch(() => []),
      () => !this.#isSeen,
      () => {},
      () => !this.#isSeen,
    );
  }

  /** In an effect. `isListed`: the posts stand there. Who is late with them is not waited for once more,
   * and the clock runs from the first that has said all, so that there is one wait and not one after the
   * other. */
  follow(isListed: boolean): void {
    // Also once they are seen: whoever has gone goes from here too.
    this.#names.follow();
    if (this.#isSeen) return;
    const heard = this.#heard.filter(({ offlineSince }) => offlineSince === null);
    const complete = heard.filter((board) => this.#names.hasAnswered(board));
    if (isListed && complete.length === heard.length) this.#isSeen = true;
    else if (complete.length > 0)
      this.#patience ??= setTimeout(() => (this.#isSeen = true), PATIENCE_MS);
  }

  /** Null if it has not said them in time. */
  namesIn(board: Board): readonly string[] | null {
    return this.#names.of(board);
  }

  close(): void {
    clearTimeout(this.#patience);
    this.#names.close();
  }
}

/** What a search has found, and what it may say of it. Made with the list. */
export class Hits {
  readonly #searched: () => Searched;
  readonly #words: () => string;
  readonly #round: () => number;
  readonly searching: Searching;
  /** Whoever goes back a letter waits for nobody, nor who comes Back to it. */
  readonly #met: () => Met;
  readonly #called = $derived.by(() => {
    const { word } = this.searching;
    const searched = this.#searched();
    // Not again when a swarm comes or goes: what stands there would go away until all have answered.
    const isKnown = ({ boards }: Searched) =>
      boards.length > 0 && boards.every((board) => this.#met().of(board, word));
    if (!word || untrack(() => isKnown(searched))) return null;
    return apart(
      () =>
        new Called(
          word,
          () => this.#searched().boards,
          (board) => this.#searched().hasAnswered(board, this.#words()),
        ),
    );
  });

  readonly #silent = $derived.by(() => this.#searched().silent.map(({ swarm }) => swarm));
  readonly #rows = $derived.by(() => {
    const words = this.#words();
    return words ? this.#searched().list(words).rows : null;
  });
  readonly #hasRows = $derived.by(() => (this.#rows?.length ?? 0) > 0);
  readonly #unanswered = $derived.by(() => this.#unansweredFor(this.#words()));
  /** Those that nobody hears, and that have not answered. One that has and drops afterwards was
   * searched. */
  readonly missing = $derived.by(() =>
    this.#unanswered.filter((swarm) => this.#silent.includes(swarm)),
  );
  /** Those that can still answer. */
  readonly owing = $derived.by(() =>
    this.#unanswered.filter((swarm) => !this.#silent.includes(swarm)),
  );
  /** Posts, or only who is called so. */
  readonly #hasFound = $derived.by(
    () => this.#rows !== null && (this.#hasRows || Boolean(this.members?.length)),
  );
  /** Somebody still owed an answer when the first rows stood there. Then the line has its place from
   * the start, or it would push down what she reads. */
  readonly #atFirst = $derived.by(() => {
    void [this.#words(), this.#round()];
    if (!this.#hasFound) return null;
    return untrack(() => ({ missing: this.missing.length, owing: this.owing.length }));
  });
  readonly hasLine = $derived.by(() => {
    // Looked at in any case: it is decided when it is first asked for.
    const atFirst = this.#atFirst;
    if (this.owing.length > 0) return true;
    return atFirst !== null && atFirst.missing + atFirst.owing + this.missing.length > 0;
  });
  /** What it says changes while something stands below it. */
  readonly isLineLow = $derived.by(() => {
    const atFirst = this.#atFirst;
    return this.owing.length > 0 || Boolean(atFirst?.owing);
  });

  readonly #isNowhere = $derived.by(
    () => this.#words() !== '' && this.#settled(this.#words())?.length === 0,
  );
  readonly #parts = $derived.by(() => {
    if (!this.#isNowhere) return null;
    return apartOf(this.#words(), (words) => (this.isRested ? this.#settled(words) : null));
  });
  readonly apart = $derived.by(() => (this.isOffline ? null : this.#parts));
  /** The only word, if it is nowhere. It can still be the name of somebody or something. */
  readonly lone = $derived.by(() => (this.apart ? this.searching.word : ''));
  /** Whose names begin with the only word. */
  readonly members = $derived.by(() => {
    const { word } = this.searching;
    if (!word) return [];
    if (this.#called) return this.#called.members;
    const { boards } = this.#searched();
    return boards.flatMap((board) => membersOf(board, this.#met().of(board, word)));
  });
  readonly #topics = $derived.by(() =>
    this.#searched().boards.flatMap((board) =>
      (board.topics?.topics ?? []).map((topic): PlacedTopic => ({ board, topic })),
    ),
  );
  readonly topics = $derived.by(() =>
    this.lone ? this.#topics.filter(({ topic }) => topic.name.startsWith(this.lone)) : [],
  );
  /** One slip away, if nobody and nothing is called so. */
  readonly topicsNear = $derived.by((): PlacedTopic[] => {
    if (!this.lone || this.members?.length || this.topics.length) return [];
    return this.#searched().boards.flatMap((board) =>
      topicsNear(this.lone, board.topics?.topics ?? []).map((topic) => ({ board, topic })),
    );
  });

  /** She has stopped typing. */
  readonly isRested = $derived.by(() => this.searching.rested === this.#words());
  /** Nobody hears her. */
  readonly isUnheard = $derived.by(() => {
    const { isTooOld, names } = this.#searched();
    return isTooOld || names.every((name) => this.#silent.includes(name));
  });
  /** Nobody can be asked, or not any more for what is still to be known. */
  readonly isOffline = $derived.by(() => {
    if (this.#words() === '') return false;
    const { isTooOld, names } = this.#searched();
    const silent = isTooOld ? this.#unanswered : this.missing;
    return silent.length === names.length || (this.isUnheard && this.#isNowhere && !this.#parts);
  });
  /** One of them is only out of reach, and is searched once it is back. */
  readonly isDropped = $derived.by(() =>
    this.#searched().silent.some(({ silence }) => silence.type === 'unreached'),
  );
  get isTooOld(): boolean {
    return this.#searched().isTooOld;
  }

  /** Null while something is on its way. Together, or the members would push down what she is about to
   * press. */
  readonly groups = $derived.by(
    (): readonly { name: string; rows: readonly PlacedRow[] }[] | null => {
      if (!this.#rows || !this.members || this.isOffline) return null;
      if (this.#hasRows) return [{ name: '', rows: this.#rows }];
      // Nothing is found yet, and nobody waits any longer.
      if (this.owing.length > 0) return [];
      return this.#isNowhere && this.apart ? this.apart.groups : null;
    },
  );
  readonly head = $derived.by(() => {
    if (this.apart) return this.apart.head;
    if (this.isOffline) return this.#words();
    const stands = this.groups && (this.groups.length > 0 || Boolean(this.members?.length));
    return !stands && this.isRested ? 'Searching' : 'Results';
  });

  /** `round`: another one each time something is let in. */
  constructor(searched: () => Searched, words: () => string, round: () => number, met: () => Met) {
    this.#searched = searched;
    this.#words = words;
    this.#round = round;
    this.#met = met;
    this.searching = new Searching(words, () => this.groups !== null);
    $effect(() => {
      const called = this.#called;
      return () => called?.close();
    });
    $effect(() => this.#called?.follow(this.#rows !== null));
    $effect(() => {
      const called = this.#called;
      if (!called?.members) return;
      for (const board of this.#searched().boards) {
        const names = called.namesIn(board);
        if (names) this.#met().keep(board, called.word, names);
      }
    });
  }

  #unansweredFor(words: string): string[] {
    const searched = this.#searched();
    const hasAnswered = (swarm: string) =>
      searched.boards.some((board) => board.swarm === swarm && searched.hasAnswered(board, words));
    return words ? searched.names.filter((swarm) => !hasAnswered(swarm)) : [];
  }

  /** Null as long as anybody who can be heard still owes an answer: the list of all goes on without one
   * that is late, but that something is nowhere only all of them can say. */
  #settled(words: string): readonly PlacedRow[] | null {
    const isOwed = this.#unansweredFor(words).some((swarm) => !this.#silent.includes(swarm));
    return isOwed ? null : this.#searched().list(words).rows;
  }
}
