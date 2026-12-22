import { createSubscriber } from 'svelte/reactivity';
import { apart } from '../board/apart.svelte';
import { Registry } from '../board/shared';
import type { Follows } from '../wire';
import type { Rows } from './count';
import { isNothing } from './parts';

/** Null if the server has refused it. */
export type AskRows = (parts: Follows, signal: AbortSignal) => Promise<Rows | null>;

export type Tries = Rows | 'refused' | null;

/** A pointer passes over many words on its way to one. */
const REST_MS = 150;

/** What each choice of words would have brought. It is asked for while somebody looks at it, and only
 * once. */
export class Tried {
  private readonly all = new Registry<One>();

  constructor(private readonly ask: AskRows) {}

  /** Null until the answer is there. `inPassing`: only under her hand. Reactive. */
  rowsOf(parts: Follows, inPassing = false): Tries {
    // The server refuses it.
    if (isNothing(parts)) return [];
    const one = this.all.get(keyOf(parts), () =>
      apart(() => new One((signal) => this.ask(parts, signal))),
    );
    return one.look(inPassing);
  }
}

class One {
  private rows = $state.raw<Tries>(null);
  private isInPassing = false;
  private readonly follow = createSubscriber(() => {
    // What was refused is asked for again when somebody comes back to it.
    if (this.rows && this.rows !== 'refused') return;
    const end = new AbortController();
    const start = async () => {
      try {
        const rows = await this.ask(end.signal);
        if (!end.signal.aborted) this.rows = rows ?? 'refused';
      } catch (reason) {
        if (!end.signal.aborted) throw reason;
      }
    };
    const clock = setTimeout(() => void start(), this.isInPassing ? REST_MS : 0);
    return () => {
      clearTimeout(clock);
      end.abort();
    };
  });

  constructor(private readonly ask: (signal: AbortSignal) => Promise<Rows | null>) {}

  look(inPassing: boolean): Tries {
    this.isInPassing = inPassing;
    this.follow();
    return this.rows;
  }
}

/** The same for the same words in another order. */
const keyOf = ({ topics, authors, posts, everything }: Follows) =>
  JSON.stringify([topics.toSorted(), authors.toSorted(), posts.toSorted(), everything]);
