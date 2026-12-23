// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { untrack } from 'svelte';
import { SvelteSet } from 'svelte/reactivity';
import type { Board, MergedList, PlacedRow, Together } from '../board/board';
import { once } from '../board/once.svelte';
import { nowhere, type Stood } from '../board/stood';
import { type Remembered, swarms } from '../remembered';
import { isLoose } from '../unheard/standing.svelte';
import { Gathered, isSame, type Placed, placedOf } from './gathered.svelte';

const FEED = { type: 'swarm' } as const;
const INBOX = { type: 'inbox' } as const;

/** Where `places` has the feed, or a search. */
export const placeOf = (words: string) => `all ${words}`;
/** And the feed read best first. */
export const BEST_PLACE = 'best';

const isHere = ({ boards }: Pick<Together, 'boards'>, one: Placed | null | undefined): boolean =>
  boards.some((board) => board === one?.board);

const hasListed = (board: Board | undefined, source: typeof FEED | typeof INBOX): boolean =>
  board !== undefined && board.list(source, '').rows !== null;

const notListed = (
  { boards }: Pick<Together, 'boards'>,
  source: typeof FEED | typeof INBOX,
): readonly Remembered[] =>
  swarms().filter(
    ({ swarm }) =>
      !hasListed(
        boards.find((board) => board.swarm === swarm),
        source,
      ),
  );

/** One of her swarms has not said yet what it has, and nothing is known to be wrong with it. An empty
 * list of all of them says nothing until then. */
export const isAwaited = (
  together: Pick<Together, 'boards' | 'silent'>,
  source: typeof FEED | typeof INBOX,
): boolean =>
  notListed(together, source).some(
    ({ swarm }) => !together.silent.some((one) => one.swarm === swarm),
  );

/** One of them is late or out of reach, and brings its calls by itself once it is there. One that lets
 * her in no more does not. */
const mayBringCalls = (together: Pick<Together, 'boards' | 'silent'>): boolean =>
  notListed(together, INBOX).some(
    ({ swarm }) => !together.silent.some((one) => one.swarm === swarm && !isLoose(one)),
  );

/** Nobody has ever called her by name or answered her, in any swarm. False as long as one of them has
 * not said so. One that has and drops its line then takes nothing away. */
export function isNeverCalled(together: Pick<Together, 'boards' | 'list'>): boolean {
  const { boards } = together;
  const known = swarms().map(({ swarm }) => boards.find((board) => board.swarm === swarm));
  const hasAnswered = [...boards, ...known].every((board) => hasListed(board, INBOX));
  return hasAnswered && together.list(INBOX, '').rows?.length === 0;
}

const keyOf = ({ board, item }: Placed) => `${board.swarm} ${board.me} ${item}`;

/** Those of others that are there now and were not there before. */
export const othersSince = (before: readonly PlacedRow[], now: readonly PlacedRow[]) =>
  now.filter(
    (one) =>
      one.row.listed.author !== one.board.me &&
      !before.some((other) => isSame(placedOf(other), placedOf(one))),
  );

/** The Inbox of all swarms as she left it. It is the same one beside each of them. Whoever only looked for
 * something, or comes back, finds it as it stood, though she has read some of it meanwhile. */
export class CommonInbox {
  readonly #together: Pick<Together, 'boards' | 'silent' | 'list'>;
  /** What was open last. */
  last = $state.raw<Placed | null>(null);
  /** Whatever was open, by `keyOf`. Its row stays, also if she went on before it was read. */
  readonly #opened = new SvelteSet<string>();
  // Not state: both are decided when they are first asked for, and stay.
  #news: readonly Placed[] | null = null;
  /** In which list. A swarm that has come while nobody looked has made it anew. */
  #list: MergedList | null = null;
  /** What the swarms had brought by then. */
  #brought: readonly Placed[] = [];
  #mayGrow = false;
  #first: Placed | null = null;
  /** Changes each time something is let in. */
  round = $state(0);
  /** It was pressed in the side, and what waits there has not been let in yet. */
  isPressed = $state(false);
  readonly places: Stood['places'] = {};

  constructor(
    together: Pick<Together, 'boards' | 'silent' | 'list'>,
    /** The same as beside the feed: one post is open at a time. */
    readonly kept: Stood['kept'],
  ) {
    this.#together = together;
  }

  /** Which rows were new when the list was made. What has been read meanwhile stays where it is. */
  get news(): readonly Placed[] {
    void this.round;
    const list = this.#together.list(INBOX, '');
    const { rows } = list;
    // One that has no row yet is not made.
    if (!rows?.length) return [];
    // If nothing is left but what waits, nothing stands there that it could move.
    if (this.#list !== list || list.brought.every((one) => this.isWaiting(one))) this.#news = null;
    this.#list = list;
    this.#news ??= untrack(() => {
      this.#brought = list.brought.map(placedOf);
      this.#mayGrow = mayBringCalls(this.#together);
      return list.brought.filter((one) => list.isNew(one)).map(placedOf);
    });
    return this.#news;
  }

  /** Not all of her swarms had brought their calls by then, and older ones may still come. */
  get mayGrow(): boolean {
    void this.news;
    return this.#mayGrow;
  }

  /** Also what is new of a swarm that was late or away and belongs below others: there nobody would look
   * for it. It stands nowhere until it is let in. */
  get waiting(): number | 'many' {
    void this.news;
    const list = this.#together.list(INBOX, '');
    if (list.waiting === 'many') return 'many';
    return list.waiting + list.brought.filter((one) => this.isWaiting(one)).length;
  }

  /** Beside `waiting`, which counts only what is new. */
  get waitingRead(): number {
    return this.#together.list(INBOX, '').waitingRead;
  }

  /** Beside those of `news`, which decides what was there before. What she has opened does not wait. */
  isWaiting(one: PlacedRow): boolean {
    const { board, row } = one;
    return (
      this.#together.list(INBOX, '').isNew(one) &&
      !this.#opened.has(keyOf(placedOf(one))) &&
      !this.#brought.some((other) => other.board === board && other.item >= row.listed.item)
    );
  }

  /** What it opens with: the newest of what is new in any case, for that she came. Beside anything else
   * that comes, goes or is read she stays where she is. Null until there is a row. */
  get first(): Placed | null {
    const list = this.#together.list(INBOX, '');
    const { rows } = list;
    if (!rows?.length) return this.#first;
    this.#first ??= untrack(() => {
      const { last } = this;
      // Her next letters would vote on another post.
      if (last && document.activeElement?.closest('.post form')) return last;
      const places = list.brought.map(placedOf);
      const call = list.brought.find((one) => list.isNew(one));
      if (call) return placedOf(call);
      return places.find((one) => isSame(one, last)) ?? places[0] ?? null;
    });
    return this.#first;
  }

  opens(one: Placed): void {
    this.last = one;
    this.#opened.add(keyOf(one));
  }

  /** She came for what is new. */
  begin(): void {
    this.#opened.clear();
    this.#news = null;
    this.#first = null;
  }

  /** She has pressed it, and the swarm of what it opened with has gone. By itself nothing takes its
   * place, but now the first of the others opens. */
  forgetGone(): void {
    if (!isHere(this.#together, this.#first)) this.#first = null;
  }

  /** Null if nothing waited. `newest`: the newest that was not there before: after too many none, because
   * the list only begins to load. `first`: if nothing was new, the uppermost row that has come in. */
  letIn(): { newest: Placed | null; first: Placed | null } | null {
    const list = this.#together.list(INBOX, '');
    const chosen = this.#list === list ? this.#news : null;
    const { waiting, waitingRead, news: before } = this;
    const stood = list.rows ?? [];
    list.letIn();
    if (waiting === 0 && waitingRead === 0) {
      // Not chosen yet, it is chosen from what is there now.
      this.#news = chosen;
      return null;
    }
    const makeAnew = () => {
      this.#news = null;
      this.round += 1;
    };
    makeAnew();
    this.places[INBOX.type] = 0;
    // What stands there is the old list until the new one has come.
    if (waiting === 'many') {
      const isThere = () => (list.waiting === 'many' ? null : true);
      void once(isThere, new AbortController().signal).then(makeAnew);
      return { newest: null, first: null };
    }
    const isNew = (one: Placed) => !before.some((other) => isSame(one, other));
    const first = waiting ? null : othersSince(stood, list.rows ?? [])[0];
    return { newest: this.news.find(isNew) ?? null, first: first ? placedOf(first) : null };
  }
}

/** The page of all swarms as she left it. It outlives the page, so that whoever comes back from one of
 * them finds the same rows, at the same place, and the same post open. */
export class Common {
  readonly #together: Pick<Together, 'boards' | 'silent' | 'list' | 'best'>;
  /** What was open last. It stays while the list grows, and when its swarm has gone nothing takes its
   * place by itself: her next letters would vote on another post. Null if nothing may, and undefined
   * until something has been open: then the first one opens. */
  last = $state.raw<Placed | null | undefined>();
  /** What was open when a search began. What is opened in a search does not outlast it. */
  #before: { open: Placed | null | undefined } | null = null;
  /** Changes each time something is let in. */
  round = $state(0);
  /** The feed was pressed in the side, and what waits there has not been let in yet. */
  isPressed = $state(false);
  /** She has chosen to read the feed best first. */
  isBest = $state(false);
  /** What stood there when she chose it while another order was on its way. As long as that is so, the
   * list stands as it was. */
  heldOver = $state.raw<object | null>(null);
  readonly gathered: Gathered;
  readonly inbox: CommonInbox;
  readonly places: Stood['places'] = {};
  readonly kept: Stood['kept'] = nowhere().kept;

  constructor(together: Pick<Together, 'boards' | 'silent' | 'list' | 'best'>) {
    this.#together = together;
    this.gathered = new Gathered(together, () => this.last ?? null);
    this.inbox = new CommonInbox(together, this.kept);
  }

  get beforeSearch(): Placed | null {
    return this.#before?.open ?? null;
  }

  search(isGoingOn: boolean): void {
    if (isGoingOn) this.#before ??= { open: this.last };
    else if (this.#before) {
      this.last = this.#before.open;
      this.#before = null;
    }
  }

  /** As in the Inbox. What was open when a search began comes back after the press. */
  forgetGone(): void {
    if (!isHere(this.#together, this.last)) this.last = undefined;
    if (this.#before && !isHere(this.#together, this.#before.open))
      this.#before = { open: undefined };
  }

  /** Says how much that was. */
  letIn(words: string): number | 'many' {
    const feed = this.#together.list(FEED, words);
    const { waiting, rows } = feed;
    feed.letIn();
    if (words) {
      // Also if nothing waits: what is said of the search is made anew.
      this.round += 1;
      this.places[placeOf(words)] = 0;
      return waiting;
    }
    // While nobody looked at it nothing was counted, and has come in all the same.
    const count = waiting || (rows ? othersSince(rows, feed.rows ?? []).length : 0);
    // Only something of her own, or nothing.
    if (count === 0) return 0;
    this.round += 1;
    this.places[placeOf('')] = 0;
    this.inbox.letIn();
    this.gathered.again();
    // After the list by time, which says what waits no more.
    this.#together.best.again();
    this.places[BEST_PLACE] = 0;
    return count;
  }
}
