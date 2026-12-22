import { untrack } from 'svelte';
import type { Board } from './board';

/** The others are not held up for longer by a swarm that does not answer. */
const PATIENCE_MS = 1_000;

type Answer<T> = { readonly board: Board; readonly answer: T };

/** What each of several swarms answers to one question. In the first moment each finds its place, and
 * after that it changes only when it is asked again: nothing may move under the hand of somebody who
 * reads. One that is late holds nobody up, and waits for the next time, unless nothing stands there. */
export class FromEach<T> {
  readonly #boards: () => readonly Board[];
  readonly #ask: (board: Board) => Promise<T | null>;
  /** Whether what stands there is as good as nothing. */
  readonly #isEmpty: () => boolean;
  /** Called with those whose answer is another one now, or that have gone. */
  readonly #changed: (boards: readonly Board[]) => void;
  #shown = $state.raw<readonly Answer<T>[]>([]);
  /** Not state: it is only looked at when it is to be shown. */
  #prepared: readonly Answer<T>[] = [];
  #asked: readonly Board[] = [];
  readonly #begun = Date.now();

  constructor(
    boards: () => readonly Board[],
    /** Null leaves what stands there. */
    ask: (board: Board) => Promise<T | null>,
    isEmpty: () => boolean,
    changed: (boards: readonly Board[]) => void = () => {},
  ) {
    [this.#boards, this.#ask, this.#isEmpty, this.#changed] = [boards, ask, isEmpty, changed];
  }

  /** What stands there of those that are here. */
  get all(): readonly Answer<T>[] {
    const boards = this.#boards();
    return this.#shown.filter(({ board }) => boards.includes(board));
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
    this.#asked = this.#asked.filter((board) => boards.includes(board));
    this.#prepared = this.#prepared.filter(isHere);
    // Nothing of a swarm that lets her in no more stays in the page.
    untrack(() => {
      const gone = this.#shown.filter((shown) => !isHere(shown));
      if (gone.length === 0) return;
      this.#shown = this.#shown.filter(isHere);
      this.#changed(gone.map(({ board }) => board));
    });
    const late = boards.filter((board) => !this.#asked.includes(board));
    if (late.length === 0) return;
    const show = () => {
      const isOpening = Date.now() - this.#begun < PATIENCE_MS;
      if (isOpening) this.showPrepared();
      else this.#showIfEmpty();
    };
    for (const one of untrack(() => this.#askThese(late))) void one.then(show);
  }

  take(answers: readonly Answer<T>[]): void {
    const isOther = ({ board }: Answer<T>) => answers.every((other) => other.board !== board);
    this.#shown = [...this.#shown.filter(isOther), ...answers];
    this.#prepared = this.#prepared.filter(isOther);
    this.#changed(answers.map(({ board }) => board));
  }

  #askAll(): { asked: Promise<void>[]; enough: Promise<unknown> } {
    // What a board looks at while it asks must not make this anew.
    return untrack(() => {
      this.#prepared = [];
      const boards = this.#boards();
      const asked = this.#askThese(boards);
      const reached = asked.filter((_, at) => boards[at]?.offlineSince === null);
      const patience = new Promise((done) => setTimeout(done, PATIENCE_MS));
      const all = Promise.all(reached.length > 0 ? reached : asked);
      return { asked, enough: Promise.race([all, patience.then(() => Promise.any(asked))]) };
    });
  }

  #askThese(boards: readonly Board[]): Promise<void>[] {
    this.#asked = [...this.#asked.filter((board) => !boards.includes(board)), ...boards];
    return boards.map(async (board) => {
      const answer = await this.#ask(board);
      if (answer === null || !this.#asked.includes(board)) return;
      const others = this.#prepared.filter((prepared) => prepared.board !== board);
      this.#prepared = [...others, { board, answer }];
    });
  }

  #showIfEmpty(): void {
    if (untrack(this.#isEmpty)) this.showPrepared();
  }
}
