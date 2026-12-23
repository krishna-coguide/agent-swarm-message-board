// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board, List } from '../board/board';
import { LIMITS } from '../board/contract';
import { nowhere, type Stood } from '../board/stood';
import type { Moving } from '../frame/moving.svelte';
import { namesInPlain } from '../markdown/lex';
import { keyOf, swarms } from '../remembered';
import { addressOf, besideAll, goTo } from '../router';
import type { Answers, Row, Source, Topic } from '../wire';
import { isUnread, rowsOf } from '../window/choice.svelte';
import { isSaidIn, type Plan, planOf, postOf, saidLast, spokenSince } from './places';
import { Typing } from './typing.svelte';

const INBOX = { type: 'inbox' } as const;
const SWARM = { type: 'swarm' } as const;
const NOBODY = { topics: [], lists: [] };
/** What is older was not said "last". In seconds. */
const LATELY = 30 * 24 * 3_600;
/** The posts that call somebody by name are looked for among so many of the Inbox. */
const FIRST_OF_INBOX = 50;

const isLately = (at: number) => Date.now() / 1_000 - at <= LATELY;

export type Said = {
  topic: Topic;
  /** Null if nothing can stand there. */
  row: Row | null;
  /** Nobody had read it here when the page was made. */
  isFresh: boolean;
};

export type Page = Pick<Plan, 'type' | 'news'> & {
  answer: Answers['topics'];
  talking: Said[];
  /** Where something was said last. */
  last: Said[];
  followsNothing: boolean;
};

/** What she finds again when she comes back. */
export type Left = {
  /** In the field. */
  words: string;
  /** How far it was scrolled. */
  place: number;
  page: Page | null;
  /** The step in the history of the browser it was made for. */
  step: string | undefined;
};

/** The page of all topics. It is made when somebody opens it or asks for what is new, never by
 * itself, and Back finds it as it was left. */
export class Topics {
  /** What stands in the field "Search" meanwhile. */
  readonly typing: Typing;
  /** Null until all of it is there. While it is made anew the one before stays. */
  #page = $state.raw<Page | null>(null);
  readonly left: Left;
  readonly #made = Promise.withResolvers<null>();
  readonly #board: Board;
  /** The latest answer, from which the page is made. */
  #answer = $state.raw<Answers['topics'] | null>(null);

  readonly #lists = $derived.by((): List[] | null => {
    const { following } = this.#board;
    if (!following) return null;
    return [
      ...following.topics.map((name) => this.#board.list({ type: 'topic', name }, '')),
      ...following.authors.map((name) => this.#board.list({ type: 'author', name }, '')),
    ];
  });
  readonly #isKnown = $derived.by(
    () =>
      this.#lists?.every(({ rows }) => rows !== null) === true &&
      this.#board.list(INBOX, '').rows !== null,
  );

  /** The items that the lists of the side call new at this moment. */
  readonly #news = $derived.by(() =>
    (this.#lists ?? []).flatMap(({ newRows }) => newRows.map(({ listed }) => listed.item)),
  );

  /** What the page is still to be made from, as soon as enough is known. */
  readonly toMake = $derived.by(() => {
    const answer = this.#answer;
    if (!answer || this.page?.answer === answer) return null;
    const isQuiet = planOf(answer.topics, NOBODY, () => false).type === 'quiet';
    // Only the quiet page says what is new for her.
    return !isQuiet || this.#isKnown ? answer : null;
  });

  /** In how many topics somebody else has spoken since the page was made. */
  readonly spoken = $derived.by(() => {
    const now = this.#board.topics?.topics;
    return this.page && now ? spokenSince(this.page.answer.topics, now, this.#board.me) : 0;
  });

  constructor(board: Board, { topics: left }: Pick<Stood, 'topics'> = nowhere()) {
    this.#board = board;
    this.left = left;
    this.#page = left.page;
    this.#answer = left.page?.answer ?? null;
    if (left.page) this.#made.resolve(null);
    const hrefOf = (source: Source, words: string) =>
      addressOf(board.swarm, { source, words, item: null });
    const shown = () =>
      this.page && {
        ...this.page.answer,
        talking: this.page.talking.map(({ topic }) => topic),
        news: this.page.news.map(({ topic }) => topic),
      };
    this.typing = new Typing(board, shown, this.#made.promise, left, {
      open: (name) => goTo(hrefOf({ type: 'topic', name }, ''), 'push'),
      // What this swarm does not have another one may.
      search: (words) =>
        goTo(swarms().length > 1 ? besideAll(words) : hrefOf(SWARM, words), 'push'),
    });
  }

  get page(): Page | null {
    return this.#page;
  }

  /** How many of them are still new, by the same lists as the numbers in the side. */
  newIn(rows: Row[]): number {
    return rows.filter(({ listed }) => this.#news.includes(listed.item)).length;
  }

  /** More are new in the topic, or without one in all she follows, than anybody has counted. */
  isMany(topic?: string): boolean {
    const names = this.#board.following?.topics ?? [];
    const lists = this.#lists ?? [];
    const asked = topic === undefined ? lists : lists.filter((_, at) => names[at] === topic);
    return asked.some(({ news }) => news === 'many');
  }

  /** Whether it is the first time today. */
  arrive(): boolean {
    const key = keyOf(this.#board.swarm, this.#board.me, 'topics');
    const today = new Intl.DateTimeFormat('en-GB').format();
    const isFirst = localStorage.getItem(key) !== today;
    try {
      if (isFirst) localStorage.setItem(key, today);
    } catch {
      // The browser has no room. Then it is the first time once more.
    }
    return isFirst;
  }

  /** `step` is the same again when somebody comes Back to it. `isHere`: she has it before her, and presses
   * "All topics" once more. */
  open(step: string | undefined, moving: Moving, isHere: boolean): void {
    if (this.#answer && step !== undefined && step === this.left.step) return;
    this.left.step = step;
    const isSought = this.typing.words !== '';
    if (isSought) this.typing.hear('');
    // Then she only wants to see them all again, and nothing else may move.
    if (!isSought || !isHere) void this.again(moving);
  }

  /** The side shows the same topics, so both come from one answer. */
  async again(moving: Moving): Promise<void> {
    await moving.again();
    this.#answer = moving.answerOf(this.#board) ?? this.#answer;
  }

  /** Asks for the posts, one after the other: which one stands at a topic depends on those above it.
   * Taken back by the signal it begins anew the next time. */
  async make(answer: Answers['topics'], signal: AbortSignal): Promise<void> {
    const following = { topics: this.#board.following?.topics ?? [], lists: this.#lists ?? [] };
    const followsNothing = following.lists.length === 0;
    const { type, news, ...plan } = planOf(answer.topics, following, (row) => this.#calls(row));
    // The few topics of a new swarm all stand there.
    const lately = type === 'few' ? plan.last : plan.last.filter(({ last }) => isLately(last));
    const standing = news.flatMap(({ shown }) => shown.map(({ listed }) => listed.item));
    // In a swarm so new that no list follows, the name stands there without a post too.
    const speaks = ({ row }: Said) => row !== null || type === 'few';
    try {
      const talking = await this.#postsAt(plan.talking, standing, signal);
      const isMixed = type === 'few' || (type === 'quiet' && followsNothing);
      let last =
        type === 'quiet' && followsNothing
          ? await this.#lastOfAll(answer.topics, talking, standing, signal)
          : await this.#postsAt(lately, standing, signal);
      if (isMixed) last = last.toSorted((a, b) => this.#rankOf(a) - this.#rankOf(b));
      this.left.place = 0;
      this.#page = {
        ...{ answer, type, news, followsNothing },
        talking: talking.filter(speaks),
        last: last.filter(speaks),
      };
      this.left.page = this.#page;
      this.#made.resolve(null);
    } catch (reason) {
      // She has left the page, or it is made anew already.
      if (!signal.aborted) throw reason;
    }
  }

  async #postsAt(topics: Topic[], standing: number[], signal: AbortSignal): Promise<Said[]> {
    const all: Said[] = [];
    for (const topic of topics) {
      const source = { type: 'topic', name: topic.name } as const;
      const rows = await this.#rows(source, null, signal);
      if (!isSaidIn(rows, topic)) rows.push(...(await this.#older(topic, source, signal)));
      const row = postOf(rows, standing);
      if (row) standing.push(row.listed.item);
      all.push(this.#said(topic, row));
    }
    return all;
  }

  /** The post that something was last said on, if it is not among the newest: then the last item is
   * a comment on it. */
  async #older(topic: Topic, source: Source, signal: AbortSignal): Promise<Row[]> {
    const room = LIMITS.room_min_chars;
    const answer = await this.#board.ask({ type: 'read', item: topic.last_item, room }, signal);
    if (answer.type !== 'read' || answer.item.kind.type !== 'comment') return [];
    const { on } = answer.item.kind;
    const rows = await this.#rows(source, on + 1, signal);
    return rows.filter(({ listed }) => listed.item === on);
  }

  /** For somebody who follows nothing: the posts of the whole swarm, each topic once. */
  async #lastOfAll(
    topics: Topic[],
    above: Said[],
    standing: number[],
    signal: AbortSignal,
  ): Promise<Said[]> {
    const rows = await this.#rows(SWARM, null, signal);
    const all: Said[] = [];
    for (const row of rows.toSorted((a, b) => saidLast(b) - saidLast(a))) {
      if (!isLately(saidLast(row))) break;
      const topic = topics.find(({ name }) => name === row.listed.topics[0]);
      const stands = [...above, ...all].some((said) => said.topic === topic);
      if (topic && !stands && postOf([row], standing)) all.push(this.#said(topic, row));
    }
    return all;
  }

  async #rows(source: Source, before: number | null, signal: AbortSignal): Promise<Row[]> {
    const answer = await this.#board.ask({ type: 'feed', source, words: null, before }, signal);
    signal.throwIfAborted();
    return answer.type === 'feed' ? answer.rows : [];
  }

  #said(topic: Topic, row: Row | null): Said {
    return { topic, row, isFresh: row !== null && isUnread(this.#board, row) };
  }

  /** What calls her by name stands first, then what she has not read. */
  #rankOf({ row, isFresh }: Said): number {
    if (!row || !isFresh) return 2;
    return this.#calls(row) ? 0 : 1;
  }

  #calls({ listed }: Row): boolean {
    const inbox = this.#board.list(INBOX, '');
    // Also one that waits there.
    const isInInbox = [...inbox.newRows, ...rowsOf(inbox).slice(0, FIRST_OF_INBOX)].some(
      (row) => row.listed.item === listed.item,
    );
    const title = listed.kind.type === 'post' ? listed.kind.title : '';
    const names = [title, listed.opening ?? ''].flatMap(namesInPlain);
    return isInInbox && names.some(({ name }) => name === this.#board.me);
  }
}
