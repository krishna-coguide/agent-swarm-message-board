// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Together } from '../board/board';
import { dayOf } from '../parts/age';
import { swarms } from '../remembered';
import type { Silent } from './says';

/** One that is only out of reach. It is often back within seconds. */
export const isLoose = ({ silence }: Silent) =>
  silence.type === 'unreached' || silence.type === 'crowded';

/** Of all her swarms not one is heard. One that has not answered yet may still be. */
export const areAllSilent = ({ silent }: Pick<Together, 'silent'>): boolean =>
  silent.length === swarms().length;

/** And more is to be said than that there is no connection. */
export const isUnheard = (together: Pick<Together, 'silent'>): boolean =>
  areAllSilent(together) && together.silent.some(({ silence }) => silence.type !== 'unreached');

/** `isOld`: it lets her in no more since a day before this one. She has read it by now. `back`: it is heard
 * again since then, in ms. */
export type Stands = Silent & { readonly isOld: boolean; readonly back: number | null };

/** The rows for swarms that nobody hears. One that lets her in no more has its row at once. One that is
 * only out of reach gets it when the list is made, or it would push down what she is about to press. In
 * an empty list it gets it at once, or all of them would look quiet. A row that stands stays until the
 * list is made anew, and says that its swarm is back. One for each time the page of all swarms is opened:
 * that makes the list too. */
export class Standing {
  readonly #together: Pick<Together, 'boards' | 'silent'>;
  /** Another value each time the list is made, and null until it stands there. */
  readonly #made: () => string | number | null;
  /** No post stands in the list. */
  readonly #isEmpty: () => boolean;
  /** The head says since when nothing can be reached, and no row that comes says it once more. */
  readonly #isSaid: () => boolean;
  #last: string | number | null = null;
  #stood: readonly Stands[] = [];
  /** When the list was made, in Unix seconds. By the clock, midnight would move a row. */
  #at = Date.now() / 1000;

  readonly rows = $derived.by((): readonly Stands[] => {
    const made = this.#made();
    const isNew = made !== null && made !== this.#last;
    this.#last = made;
    if (isNew) {
      this.#at = Date.now() / 1000;
      this.#stood = [];
    }
    const stay = this.#stood.flatMap((row) => this.#nowOf(row) ?? []);
    const come = this.#coming(isNew || this.#isEmpty());
    this.#stood = [...stay, ...come].sort((a, b) => (a.swarm < b.swarm ? -1 : 1));
    return this.#stood;
  });

  constructor(
    together: Pick<Together, 'boards' | 'silent'>,
    made: () => string | number | null,
    isEmpty: () => boolean,
    isSaid: () => boolean,
  ) {
    this.#together = together;
    this.#made = made;
    this.#isEmpty = isEmpty;
    this.#isSaid = isSaid;
  }

  /** Null once she has signed out of it. */
  #nowOf(row: Stands): Stands | null {
    const { boards, silent } = this.#together;
    const one = silent.find(({ swarm }) => swarm === row.swarm);
    if (one) return { ...one, isOld: row.isOld, back: null };
    if (swarms().every(({ swarm }) => swarm !== row.swarm)) return null;
    // Until it has let her in it is not known, and a page that is too old for it hears nothing.
    const isHeard = boards.some(
      ({ swarm, offlineSince, isOutdated }) =>
        swarm === row.swarm && offlineSince === null && !isOutdated,
    );
    return isHeard ? { ...row, back: row.back ?? Date.now() } : row;
  }

  /** `isFree`: nothing stands there that they could push down. */
  #coming(isFree: boolean): Stands[] {
    const isSaid = this.#isSaid();
    const comes = (one: Silent) =>
      !isLoose(one) || (isFree && !(isSaid && one.silence.type === 'unreached'));
    const isOld = (since: number | null) =>
      since !== null &&
      since / 1000 < this.#at &&
      dayOf(since / 1000, this.#at) !== dayOf(this.#at, this.#at);
    return this.#together.silent
      .filter((one) => comes(one) && !this.#stood.some(({ swarm }) => swarm === one.swarm))
      .map((one) => ({ ...one, isOld: isOld(one.refusedSince), back: null }));
  }
}
