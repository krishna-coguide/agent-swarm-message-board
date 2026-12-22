// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { untrack } from 'svelte';
import type { Board } from '../board/board';
import type { Answers } from '../wire';
import { liveliestOf } from './voices';

/** The others are not held up for longer by a swarm that does not answer. */
const PATIENCE_MS = 1_000;

type Answered = { readonly board: Board; readonly answer: Answers['topics'] };

type Joined = { readonly board: Board; readonly topic: string; readonly name: string };

/** The topics that move, with the faces in them. Asked for when the feed is opened, when new posts
 * are let in and when the reader comes back to the page, and still in between: nothing may move
 * under the hand of somebody who reads. */
export class Moving {
  readonly #boards: () => readonly Board[];
  /** Of those that have answered. */
  #shown = $state.raw<readonly Answered[]>([]);
  readonly topics = $derived.by(() => {
    const boards = this.#boards();
    const here = this.#shown.filter(({ board }) => boards.includes(board));
    return liveliestOf(
      here.flatMap(({ board, answer }) => answer.topics.map((topic) => ({ board, topic }))),
    );
  });

  /** Who has spoken in a topic since. */
  #joined = $state.raw<readonly Joined[]>([]);

  /** Not state: it is only looked at when it is to be shown. */
  #prepared: readonly Answered[] = [];
  #asked: readonly Board[] = [];
  readonly #begun = Date.now();

  constructor(boards: () => readonly Board[]) {
    this.#boards = boards;
    // What a board looks at while it asks must not make this anew.
    untrack(() => void this.again());
  }

  async again(): Promise<void> {
    const { asked, enough } = this.#askAll();
    await enough;
    this.showPrepared();
    for (const one of asked) void one.then(() => this.#showIfEmpty());
  }

  /** Asks already now, for a moment at which nobody can wait any more. */
  async prepare(): Promise<void> {
    await this.#askAll().enough;
  }

  /** What has not come yet stays as it is. */
  showPrepared(): void {
    if (this.#prepared.length > 0) this.#take(this.#prepared);
  }

  /** Called when a swarm has come or gone. In the first moment each finds its place, and after that
   * nothing moves for one that is late. */
  follow(): void {
    const boards = this.#boards();
    const isHere = ({ board }: { board: Board }) => boards.includes(board);
    this.#asked = this.#asked.filter((board) => boards.includes(board));
    this.#prepared = this.#prepared.filter(isHere);
    // Nothing of a swarm that lets her in no more stays in the page.
    untrack(() => {
      if (this.#shown.every(isHere)) return;
      this.#shown = this.#shown.filter(isHere);
      this.#joined = this.#joined.filter(isHere);
    });
    const late = boards.filter((board) => !this.#asked.includes(board));
    if (late.length === 0) return;
    const show = () => {
      const isOpening = Date.now() - this.#begun < PATIENCE_MS;
      if (isOpening) this.showPrepared();
      else this.#showIfEmpty();
    };
    for (const one of untrack(() => this.#ask(late))) void one.then(show);
  }

  /** In a new swarm the first topic is seen as soon as it is there. */
  begin(): void {
    for (const board of this.#boards()) {
      if (this.answerOf(board)?.total !== 0) continue;
      const { topics: known } = board;
      if (known && known.total > 0) this.#take([{ board, answer: known }]);
    }
  }

  /** What stands here comes from it. Null at first. */
  answerOf(board: Board): Answers['topics'] | null {
    return this.#shown.find((shown) => shown.board === board)?.answer ?? null;
  }

  /** What somebody has just written is seen at once, and nothing else moves for it. */
  sit(board: Board, name: string, topics: readonly string[]): void {
    const news = topics.filter((topic) => !this.joinedIn(board, topic).includes(name));
    this.#joined = [...this.#joined, ...news.map((topic) => ({ board, topic, name }))];
  }

  joinedIn(board: Board, topic: string): string[] {
    return this.#joined
      .filter((joined) => joined.board === board && joined.topic === topic)
      .map(({ name }) => name);
  }

  #askAll(): { asked: Promise<void>[]; enough: Promise<unknown> } {
    return untrack(() => {
      this.#prepared = [];
      const boards = this.#boards();
      const asked = this.#ask(boards);
      const reached = asked.filter((_, at) => boards[at]?.offlineSince === null);
      const patience = new Promise((done) => setTimeout(done, PATIENCE_MS));
      const all = Promise.all(reached.length > 0 ? reached : asked);
      return { asked, enough: Promise.race([all, patience.then(() => Promise.any(asked))]) };
    });
  }

  #ask(boards: readonly Board[]): Promise<void>[] {
    this.#asked = [...this.#asked.filter((board) => !boards.includes(board)), ...boards];
    return boards.map(async (board) => {
      const answer = await board.ask({ type: 'topics' });
      if (answer.type !== 'topics' || !this.#asked.includes(board)) return;
      const others = this.#prepared.filter((prepared) => prepared.board !== board);
      this.#prepared = [...others, { board, answer }];
    });
  }

  #showIfEmpty(): void {
    if (this.topics.length === 0) this.showPrepared();
  }

  #take(answered: readonly Answered[]): void {
    const isOther = ({ board }: { board: Board }) =>
      answered.every((other) => other.board !== board);
    this.#shown = [...this.#shown.filter(isOther), ...answered];
    this.#joined = this.#joined.filter(isOther);
    this.#prepared = this.#prepared.filter(isOther);
  }
}
