// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

const MOST_STEPS = 200;

/** `other` always is a step of its own: a paste, a name taken by Tab, a file put in. */
export type Kind = 'typed' | 'deleted' | 'other';

/** The caret stood elsewhere before a step than after the last one, so a step keeps both. */
type Step<Moment> = { before: Moment; after: Moment };

/** What was written, step by step. The browser's own undo knows one field only, and loses words when
 * the text is cut in two or joined. A moment is all that has to come back, the caret with it. */
export class History<Moment> {
  #past: Step<Moment>[] = [];
  #now: Moment;
  #next: Step<Moment>[] = [];
  #kind: Kind = 'other';

  constructor(now: Moment) {
    this.#now = now;
  }

  get now(): Moment {
    return this.#now;
  }

  /** Something has changed. Letters that follow each other are one step, until one `begins` another. */
  did(now: Moment, kind: Kind, begins = false): void {
    const last = this.#past.at(-1);
    if (last && kind !== 'other' && kind === this.#kind && !begins) last.after = now;
    else this.#past = [...this.#past, { before: this.#now, after: now }].slice(-MOST_STEPS);
    this.#now = now;
    this.#next = [];
    this.#kind = kind;
  }

  /** Only the caret has moved: what is typed from here is another step, and undo comes back here. */
  moved(now: Moment): void {
    this.#now = now;
    this.#kind = 'other';
  }

  back(): Moment | null {
    return this.#go(this.#past, this.#next, 'before');
  }

  forth(): Moment | null {
    return this.#go(this.#next, this.#past, 'after');
  }

  #go(from: Step<Moment>[], to: Step<Moment>[], side: 'before' | 'after'): Moment | null {
    const step = from.pop();
    if (!step) return null;
    to.push(step);
    this.#now = step[side];
    this.#kind = 'other';
    return this.#now;
  }
}
