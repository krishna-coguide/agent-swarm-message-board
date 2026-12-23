// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Together } from '../board/board';
import { dayOf } from '../parts/age';
import { swarms } from '../remembered';
import type { Silent } from './says';

/** One that is only out of reach. It is often back within seconds. */
const isLoose = ({ silence }: Silent) => silence.type === 'unreached' || silence.type === 'crowded';

/** Of all her swarms not one is heard, and more is to be said than that there is no connection. */
export const isUnheard = ({ silent }: Pick<Together, 'silent'>): boolean =>
  silent.length === swarms().length && silent.some(({ silence }) => silence.type !== 'unreached');

/** `isOld`: it lets her in no more since a day before this one. She has read it by now. */
export type Stands = Silent & { readonly isOld: boolean };

/** The rows for swarms that nobody hears. One that lets her in no more has its row at once. One that is
 * only out of reach gets it when the list is made, or it would push down what she is about to press. In
 * an empty list it gets it at once, or all of them would look quiet. It goes by itself. One for each
 * time the page of all swarms is opened: that makes the list too. */
export class Standing {
  readonly #together: Pick<Together, 'silent'>;
  /** Another number each time the list is made, and null until it stands there. */
  readonly #made: () => number | null;
  /** No post stands in the list. */
  readonly #isEmpty: () => boolean;
  #last: number | null = null;
  /** Out of reach when the list was made, and not heard since: back once, its next row would come under
   * her eyes. */
  #noted: readonly string[] = [];
  /** When the list was made, in Unix seconds. By the clock, midnight would move a row. */
  #at = Date.now() / 1000;

  readonly rows = $derived.by((): readonly Stands[] => {
    const { silent } = this.#together;
    const made = this.#made();
    const isNew = made !== null && made !== this.#last;
    this.#last = made;
    if (isNew) this.#at = Date.now() / 1000;
    const isFree = isNew || this.#isEmpty();
    this.#noted = silent
      .filter((one) => isLoose(one) && (isFree || this.#noted.includes(one.swarm)))
      .map(({ swarm }) => swarm);
    const isOld = (since: number | null) =>
      since !== null &&
      since / 1000 < this.#at &&
      dayOf(since / 1000, this.#at) !== dayOf(this.#at, this.#at);
    return silent
      .filter((one) => !isLoose(one) || this.#noted.includes(one.swarm))
      .map((one) => ({ ...one, isOld: isOld(one.refusedSince) }));
  });

  /** Where the head says since when nothing can be reached (`isSaid`), no row says it once more. */
  rowsBeside(isSaid: boolean): readonly Stands[] {
    return this.rows.filter(({ silence }) => !isSaid || silence.type !== 'unreached');
  }

  constructor(
    together: Pick<Together, 'silent'>,
    made: () => number | null,
    isEmpty: () => boolean,
  ) {
    this.#together = together;
    this.#made = made;
    this.#isEmpty = isEmpty;
  }
}
