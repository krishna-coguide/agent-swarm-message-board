// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { untrack } from 'svelte';
import type { Board } from './board';

/** So long after the first answer the others are not held up any more by a swarm that is silent. */
export const PATIENCE_MS = 1_000;

type Answer<T> = { readonly board: Board; readonly answer: T };

/** What each of several swarms answers to one question. In the first moment each finds its place, and
 * after that it changes only when it is asked again: nothing may move under the hand of somebody who
 * reads. One that is late holds nobody up, and waits for the next time, unless nothing stands there. */
export class FromEach<T> {
  readonly #boards: () => readonly Board[];
  readonly #ask: (board: Board, signal: AbortSignal) => Promise<T | null>;
  /** Whether what stands there is as good as nothing. */
  readonly #isEmpty: () => boolean;
  /** Called with those whose answer is another one now, or that have gone. */
  readonly #changed: (boards: readonly Board[]) => void;
  readonly #isOpening: () => boolean;
  #shown = $state.raw<readonly Answer<T>[]>([]);
  /** Not state: it is only looked at when it is to be shown. */
  #prepared: readonly Answer<T>[] = [];
  #asked: readonly { readonly board: Board; readonly wait: AbortController }[] = [];
  /** When the first of them answered. */
  #begun: number | null = null;
  #answered = $state.raw<readonly Board[]>([]);

  constructor(
    boards: () => readonly Board[],
    /** Null leaves what stands there. The signal comes once nobody waits for it any more. */
    ask: (board: Board, signal: AbortSignal) => Promise<T | null>,
    isEmpty: () => boolean,
    changed: (boards: readonly Board[]) => void = () => {},
    /** What comes finds its place at once. */
    isOpening: () => boolean = () => this.#begun === null || Date.now() - this.#begun < PATIENCE_MS,
  ) {
    [this.#boards, this.#ask, this.#isEmpty, this.#changed] = [boards, ask, isEmpty, changed];
    this.#isOpening = isOpening;
  }

  /** What stands there of those that are here. */
  get all(): readonly Answer<T>[] {
    const boards = this.#boards();
    return this.#shown.filter(({ board }) => boards.includes(board));
  }

  /** Also with nothing to show. */
  hasAnswered(board: Board): boolean {
    return this.#answered.includes(board);
  }

  /** Null at first. */
  of(board: Board): T | null {
    return this.#shown.find((shown) => shown.board === board)?.answer ?? null;
  }

  async again(): Promise<void> {
    const { asked, enough } = this.#askAll();
    await enough;
    this.showPrepared();
    for (const one of asked) void one.then(() => this.#showIfEmpty());
    this.#hear(asked);
  }

  /** Asks already now, for a moment at which nobody can wait any more. */
  async prepare(): Promise<void> {
    await this.#askAll().enough;
  }

  /** What has not come yet stays as it is. */
  showPrepared(): void {
    if (this.#prepared.length > 0) this.take(this.#prepared);
  }

  /** Called when a swarm has come or gone. */
  follow(): void {
    const boards = this.#boards();
    const isHere = ({ board }: { board: Board }) => boards.includes(board);
    for (const asked of this.#asked) if (!isHere(asked)) asked.wait.abort();
    this.#asked = this.#asked.filter(isHere);
    this.#prepared = this.#prepared.filter(isHere);
    // Nothing of a swarm that lets her in no more stays in the page.
    untrack(() => {
      const gone = this.#shown.filter((shown) => !isHere(shown));
      const answered = this.#answered.filter((board) => boards.includes(board));
      // Whoever calls this looks at them.
      if (answered.length < this.#answered.length) this.#answered = answered;
      if (gone.length === 0) return;
      this.#shown = this.#shown.filter(isHere);
      this.#changed(gone.map(({ board }) => board));
    });
    const late = boards.filter((board) => !this.#isAsked(board));
    if (late.length === 0) return;
    const show = () => {
      if (untrack(this.#isOpening)) this.showPrepared();
      else this.#showIfEmpty();
    };
    const asked = untrack(() => this.#askThese(late));
    for (const one of asked) void one.then(show);
    this.#hear(asked);
  }

  /** Nobody looks at it any more. What still comes stays out. */
  close(): void {
    for (const { wait } of this.#asked) wait.abort();
    this.#prepared = [];
  }

  take(answers: readonly Answer<T>[]): void {
    const isOther = ({ board }: Answer<T>) => answers.every((other) => other.board !== board);
    this.#shown = [...this.#shown.filter(isOther), ...answers];
    this.#prepared = this.#prepared.filter(isOther);
    this.#changed(answers.map(({ board }) => board));
  }

  #askAll(): { asked: Promise<Board>[]; enough: Promise<unknown> } {
    // What a board looks at while it asks must not make this anew.
    return untrack(() => {
      this.#prepared = [];
      const boards = this.#boards();
      const asked = this.#askThese(boards);
      const reached = asked.filter((_, at) => boards[at]?.offlineSince === null);
      const all = Promise.all(reached.length > 0 ? reached : asked);
      const patience = Promise.any(asked).then(
        () => new Promise((done) => setTimeout(done, PATIENCE_MS)),
      );
      return { asked, enough: Promise.race([all, patience]) };
    });
  }

  #askThese(boards: readonly Board[]): Promise<Board>[] {
    const added = boards
      .filter((board) => !this.#isAsked(board))
      .map((board) => ({ board, wait: new AbortController() }));
    this.#asked = [...this.#asked, ...added];
    return this.#asked
      .filter(({ board }) => boards.includes(board))
      .toSorted((a, b) => boards.indexOf(a.board) - boards.indexOf(b.board))
      .map(async ({ board, wait: { signal } }) => {
        const answer = await this.#ask(board, signal);
        if (answer === null || signal.aborted) return board;
        const others = this.#prepared.filter((prepared) => prepared.board !== board);
        this.#prepared = [...others, { board, answer }];
        return board;
      });
  }

  #isAsked(board: Board): boolean {
    return this.#asked.some((asked) => asked.board === board);
  }

  /** After what else follows from an answer, or a row would come in once all stands there. */
  #hear(asked: readonly Promise<Board>[]): void {
    for (const one of asked)
      void one.then((board) => {
        this.#begun ??= Date.now();
        if (!this.#answered.includes(board)) this.#answered = [...this.#answered, board];
      });
  }

  #showIfEmpty(): void {
    if (this.#prepared.length > 0 && untrack(this.#isEmpty)) this.showPrepared();
  }
}
