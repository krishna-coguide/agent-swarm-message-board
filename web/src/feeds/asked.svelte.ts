// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { createSubscriber } from 'svelte/reactivity';

/** An answer that is asked for while somebody looks at it, and only once. */
export class Asked<Answer> {
  private answer = $state.raw<Answer | 'refused' | null>(null);
  private rest = 0;
  private readonly follow = createSubscriber(() => {
    // What was refused is asked for again when somebody comes back to it.
    if (this.answer !== null && this.answer !== 'refused') return;
    const end = new AbortController();
    const start = async () => {
      try {
        const answer = await this.ask(end.signal);
        if (!end.signal.aborted) this.answer = answer ?? 'refused';
      } catch (reason) {
        if (!end.signal.aborted) throw reason;
      }
    };
    const clock = setTimeout(() => void start(), this.rest);
    return () => {
      clearTimeout(clock);
      end.abort();
    };
  });

  /** Null if the server has refused it. */
  constructor(private readonly ask: (signal: AbortSignal) => Promise<Answer | null>) {}

  /** Without asking for it. Null also if it was refused. Reactive. */
  get known(): Answer | null {
    return this.answer === 'refused' ? null : this.answer;
  }

  /** Null until the answer is there. `rest`: so long somebody has to look first. Reactive. */
  look(rest = 0): Answer | 'refused' | null {
    this.rest = rest;
    this.follow();
    return this.answer;
  }
}
