// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { untrack } from 'svelte';
import type { Board, List, MergedList, PlacedRow, Silence } from '../board/board';
import type { LiveTogether } from '../board/together.svelte';
import { swarms } from '../remembered';
import type { Source } from '../wire';
import { type Below, isSameGoal, rowsOf as rowsIn } from '../jump/light';
import { isSame as isSamePlace, type Place } from '../jump/places';
import type { About } from '../jump/Places.svelte';
import type { Jump } from '../jump/search.svelte';
import { type Apart, apartOf } from './apart';
import { rowsOf } from './choice.svelte';
import type { Placed } from './gathered.svelte';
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

/** `board`: null until somebody is let in there. */
export const inOne = (
  swarm: string,
  board: () => Board | null,
  source: () => Source,
): Searched => ({
  names: [swarm],
  get boards() {
    return [board() ?? []].flat();
  },
  get silent() {
    const since = board()?.offlineSince ?? null;
    return since === null ? [] : [{ swarm, silence: { type: 'unreached', since } as const }];
  },
  get isTooOld() {
    return board()?.isOutdated ?? false;
  },
  list: (words) => {
    const at = board();
    const list = at?.list(source(), words);
    return {
      get rows() {
        return (at && list?.rows && rowsOf(list).map((row) => ({ board: at, row }))) ?? null;
      },
      get waiting() {
        return list?.waiting ?? 0;
      },
      get hasMore() {
        return list?.hasMore ?? false;
      },
      letIn: () => list?.letIn(),
      more: async () => list?.more(),
    };
  },
  hasAnswered: (board, words) => board.list(source(), words).rows !== null,
  has: (one, words) => hasItem(one.board.list(source(), words), one),
  isInAll: false,
});

const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const countOf = ({ length }: readonly string[]) =>
  `${NUMBERS[length - 1] ?? length} ${length === 1 ? 'swarm' : 'swarms'}`;
/** By name, unless they are too many, and last counted. */
const formsOf = (names: readonly string[]) =>
  names.length > 2 ? [countOf(names)] : [names.join(' and '), countOf(names)];
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

type Group = { readonly name: string; readonly rows: readonly PlacedRow[] };

/** What was found for some letters, all of it at one moment. The places stand there before. */
export type Stands = {
  readonly typed: string;
  readonly head: string;
  readonly members: readonly Place[];
  /** The posts. Each group by the words it has, without a name if it has all. */
  readonly groups: readonly Group[];
  readonly apart: Pick<Apart<PlacedRow>, 'head' | 'line'> | null;
  /** Nowhere is not said of a word that is still being typed. */
  readonly isSaid: boolean;
  /** What begins with the only word, if no post has it, and has no row above. */
  readonly others: readonly Place[];
  /** One slip away, if nothing at all is called so. */
  readonly near: readonly Place[];
  /** Those that nobody hears, and that have not answered. One that has and drops afterwards was searched. */
  readonly missing: readonly string[];
  /** Those that can still answer. */
  readonly owing: readonly string[];
  /** For the letters before: her press opens it, but Enter and the arrows go by the letters in the field. */
  readonly isOld: boolean;
};

export const goalOf = ({ board, row }: PlacedRow): Below => ({
  kind: 'post',
  item: row.listed.item,
  swarm: board.swarm,
});

type Around = {
  readonly searched: () => Searched;
  readonly words: () => string;
  /** Says where the letters lead, and whether they ask for posts at all. */
  readonly jump: () => Jump;
  readonly about: (place: Place) => About;
};

/** What a search has found, and what it may say of it. Made with the page. */
export class Hits {
  readonly #around: Around;
  readonly #searching: Searching;

  readonly #silent = $derived.by(() => this.searched.silent.map(({ swarm }) => swarm));
  // From here on: only looked at if posts are asked for, or this would ask for them.
  readonly #rows = $derived.by(() => {
    const words = this.words;
    return words ? this.searched.list(words).rows : null;
  });
  readonly #unanswered = $derived.by(() => this.#unansweredFor(this.words));
  /** Those that have not said yet whom they have. */
  readonly #nameless = $derived.by(() =>
    this.searched.names.filter(
      (swarm) => !this.#silent.includes(swarm) && this.jump.owesNames(swarm),
    ),
  );
  /** Not while somebody can still be called so. */
  readonly #isNowhere = $derived.by(
    () =>
      this.words !== '' && this.#nameless.length === 0 && this.#settled(this.words)?.length === 0,
  );
  readonly #apart = $derived.by(() => {
    if (!this.#isNowhere) return null;
    return apartOf(this.words, (words) => (this.#isRested ? this.#settled(words) : null));
  });
  readonly #groups = $derived.by((): readonly Group[] | null => {
    if (this.#rows?.length) return [{ name: '', rows: this.#rows }];
    return this.#apart?.groups ?? null;
  });
  // To here.

  /** The posts, for the light. Null as long as something can still come and nothing is found. */
  readonly below = $derived.by((): readonly Below[] | null => {
    const all = this.#groups?.flatMap(({ rows }) => rows.map(goalOf)) ?? null;
    // With three words one can stand under two of them.
    return all?.filter((goal, at) => all.findIndex((one) => isSameGoal(one, goal)) === at) ?? null;
  });

  /** Nowhere may be said. */
  readonly #isSaid = $derived.by(() => {
    const last = this.#before;
    const wasSaid = Boolean(last?.apart && last.isSaid && this.words.startsWith(last.typed));
    return !this.#searching.word || wasSaid || this.#isRested;
  });
  /** One slip away, for the light: it stands there with the sentence. */
  readonly near = $derived.by((): readonly Place[] | null => {
    const { word } = this.#searching;
    if (!word || !this.#isNowhere) return [];
    const near = this.#near(word);
    return near.length > 0 && !this.#isSaid ? null : near;
  });

  readonly #missing = $derived.by((): readonly string[] => {
    if (this.jump.asksPosts)
      return this.#unanswered.filter((swarm) => this.#silent.includes(swarm));
    void this.words;
    // For places and members only as it was with the letter.
    return untrack(() => this.#silent);
  });
  readonly #owing = $derived.by(() => {
    if (!this.jump.asksPosts) return [];
    const [unanswered, nameless] = [this.#unanswered, this.#nameless];
    return this.searched.names.filter(
      (swarm) =>
        nameless.includes(swarm) || (unanswered.includes(swarm) && !this.#silent.includes(swarm)),
    );
  });
  /** All of it has come, or nobody waits any longer. */
  readonly #isThere = $derived.by(() => {
    const { list, asksPosts } = this.jump;
    if (!list?.members || this.isOffline) return false;
    return (
      list.below !== null || (asksPosts === true && this.#rows !== null && this.#owing.length > 0)
    );
  });
  readonly #now = $derived.by((): Stands | null => {
    const { list, asksPosts } = this.jump;
    if (!this.#isThere || !list?.members) return null;
    const [missing, owing] = [this.#missing, this.#owing];
    const apart = asksPosts ? this.#apart : null;
    const { word } = this.#searching;
    const others = apart && word ? this.jump.others : [];
    const hasRows = list.rows.length > 0;
    return {
      typed: this.words,
      head: apart?.head ?? (hasRows ? 'Results' : 'Searching'),
      members: list.members,
      groups: (asksPosts && this.#groups) || [],
      apart: apart && { head: apart.head, line: apart.line },
      isSaid: this.#isSaid,
      others,
      near: apart ? rowsIn(list.below).filter((goal) => 'name' in goal) : [],
      missing,
      owing,
      isOld: false,
    };
  });
  /** Not state: what stood there is only looked at until the next has come. */
  #before: Stands | null = null;
  /** Between a letter and the answer the members and posts of the letters before. Null if there is
   * nothing yet. */
  readonly stands = $derived.by((): Stands | null => {
    if (!this.words) return null;
    if (this.#now) this.#before = this.#now;
    else if (this.#before?.apart && !this.words.startsWith(this.#before.typed)) {
      // Longer words are nowhere either. Of others that is not known yet.
      this.#before = null;
    } else if (this.#before) {
      const { boards, names } = this.searched;
      const isHere = (swarm: string) => boards.some((board) => board.swarm === swarm);
      const places = this.jump.list?.places ?? [];
      this.#before = {
        ...this.#before,
        // One who is among the places now would stand there twice.
        members: this.#before.members.filter(
          (one) => isHere(one.swarm) && !places.some((place) => isSamePlace(place, one)),
        ),
        groups: this.#before.groups.map(({ name, rows }) => ({
          name,
          rows: rows.filter(({ board }) => boards.includes(board)),
        })),
        others: this.#before.others.filter(({ swarm }) => isHere(swarm)),
        near: this.#before.near.filter(({ swarm }) => isHere(swarm)),
        missing: this.#before.missing.filter((swarm) => names.includes(swarm)),
        owing: this.#before.owing.filter((swarm) => names.includes(swarm)),
        isOld: true,
      };
    }
    return this.#before;
  });

  /** The posts are on their way, and nothing stands in their place yet: one letter asks for none. */
  readonly isAwaited = $derived.by(() => {
    if (!this.words || !this.jump.asksPosts || this.isOffline) return false;
    if (!this.stands) return true;
    const { isOld, apart, groups } = this.stands;
    return isOld && !apart && groups.every(({ rows }) => rows.length === 0);
  });

  /** What stands below the sentence, besides what is near. */
  readonly others = $derived.by((): readonly Place[] => {
    const { stands } = this;
    return stands?.isSaid && stands.apart && !stands.isOld ? stands.others : [];
  });

  /** Who was not searched, the longest first. Never why: that stands at the side. */
  readonly saysMissing = $derived.by((): readonly string[] => {
    const names = this.stands?.missing ?? this.#missing;
    if (names.length === 0) return [];
    const verb = names.length === 1 ? "wasn't" : "weren't";
    return formsOf(names).map((who) => `${who} ${verb} searched`);
  });
  /** The same for the line above the rows: the first one that has room. What will not come any more is said
   * before what still may. */
  readonly lines = $derived.by((): readonly string[] => {
    const owing = this.stands?.owing ?? [];
    const still = owing.length ? formsOf(owing) : [];
    const missing = this.saysMissing;
    if (!missing.length) return still.map((who) => `Still searching ${who}`);
    // The name of a swarm keeps its small letter.
    const said = missing.map((form, at) => (at === missing.length - 1 ? capital(form) : form));
    return still.length ? [`${said[0]}, still searching ${still[0]}`, ...said] : said;
  });
  /** The shortest form of these, without a name. */
  readonly shortLine = $derived.by(() => {
    if (!this.lines.length) return null;
    return this.saysMissing.length ? 'Not all searched' : 'Still searching';
  });
  /** The line above the rows keeps its place all through a search, or they would move for what comes into it.
   * Only where nothing stands below does the sentence of `apart` take that place, and has the whole width.
   * Inside a swarm only the sentence in it goes (`OneOrAll`). */
  readonly keepsLine = $derived.by(() => {
    if (this.isOffline) return false;
    const { list } = this.jump;
    const hasPlaces = (list?.places.length ?? 0) + (this.stands?.members.length ?? 0) > 0;
    return hasPlaces || !(this.stands?.isSaid && this.stands.apart);
  });
  /** Beside that sentence there is room for what is new, but only above posts can something wait. */
  readonly keepsCorner = $derived.by(
    () =>
      this.keepsLine ||
      (!this.isOffline && Boolean(this.stands?.groups.some(({ rows }) => rows.length > 0))),
  );

  /** She has stopped typing. */
  readonly #isRested = $derived.by(() => this.#searching.rested === this.words);
  /** Nobody hears her. */
  readonly isUnheard = $derived.by(() => {
    const { isTooOld, names } = this.searched;
    return isTooOld || names.every((name) => this.#silent.includes(name));
  });
  /** Nobody can be asked, or not any more for what is still to be known. */
  readonly isOffline = $derived.by(() => {
    if (!this.words) return false;
    const { isTooOld, names } = this.searched;
    if (!this.jump.asksPosts) return this.#missing.length === names.length;
    const silent = isTooOld ? this.#unanswered : this.#missing;
    return silent.length === names.length || (this.isUnheard && this.#isNowhere && !this.#apart);
  });
  /** One of them is only out of reach, and is searched once it is back. */
  readonly isDropped = $derived.by(() =>
    this.searched.silent.some(({ silence }) => silence.type === 'unreached'),
  );
  get words(): string {
    return this.#around.words();
  }
  get searched(): Searched {
    return this.#around.searched();
  }
  get jump(): Jump {
    return this.#around.jump();
  }
  get about(): Around['about'] {
    return this.#around.about;
  }
  get isTooOld(): boolean {
    return this.searched.isTooOld;
  }
  /** Exactly the rows that come in when she lets them. */
  readonly waiting = $derived.by((): number | 'many' => {
    const { asksPosts, list } = this.jump;
    if (!this.words || !asksPosts || !this.stands || this.stands.isOld) return 0;
    const { waiting } = this.searched.list(this.words);
    return waiting === 'many' ? waiting : waiting + (list?.waiting.length ?? 0);
  });

  readonly head = $derived.by(() => {
    if (this.isOffline) return this.words;
    const isEmpty = !this.jump.list?.places.length;
    return this.stands?.head ?? (isEmpty && this.#isRested ? 'Searching' : 'Results');
  });

  constructor(around: Around) {
    this.#around = around;
    this.#searching = new Searching(around.words);
    // Another search begins with nothing, also if nobody has looked in between.
    $effect.pre(() => {
      if (!this.words) this.#before = null;
    });
  }

  /** Also if it is not asked, or she is on a page that searches nothing. */
  hasAnswered(board: Board): boolean {
    const { words, searched } = this;
    return !words || !searched.boards.includes(board) || searched.hasAnswered(board, words);
  }

  #near(word: string): Place[] {
    return this.searched.boards.flatMap((board) =>
      topicsNear(word, board.topics?.topics ?? []).map(({ name }) => ({
        kind: 'topic' as const,
        name,
        swarm: board.swarm,
      })),
    );
  }

  #unansweredFor(words: string): string[] {
    const searched = this.searched;
    const hasAnswered = (swarm: string) =>
      searched.boards.some((board) => board.swarm === swarm && searched.hasAnswered(board, words));
    return words ? searched.names.filter((swarm) => !hasAnswered(swarm)) : [];
  }

  /** Null as long as anybody who can be heard still owes an answer: the list of all goes on without one
   * that is late, but that something is nowhere only all of them can say. */
  #settled(words: string): readonly PlacedRow[] | null {
    const isOwed = this.#unansweredFor(words).some((swarm) => !this.#silent.includes(swarm));
    return isOwed ? null : this.searched.list(words).rows;
  }
}
