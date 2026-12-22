// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Together } from '../board/board';
import type { Silent } from './says';

/** One that is only out of reach. It is often back within seconds. */
const isLoose = ({ silence }: Silent) => silence.type === 'unreached' || silence.type === 'crowded';

/** The rows for swarms that nobody hears. One that lets her in no more has its row at once. One that is
 * only out of reach gets it when the list is made, or it would push down what she is about to press. It
 * goes by itself. One for each time the page of all swarms is opened: that makes the list too. */
export class Standing {
  readonly #together: Pick<Together, 'silent'>;
  /** Another number each time the list is made, and null until it stands there. */
  readonly #made: () => number | null;
  #last: number | null = null;
  /** Out of reach when the list was made, and not heard since: back once, its next row would come under
   * her eyes. */
  #noted: readonly string[] = [];

  readonly rows = $derived.by(() => {
    const { silent } = this.#together;
    const made = this.#made();
    const isNew = made !== null && made !== this.#last;
    this.#last = made;
    this.#noted = silent
      .filter((one) => isLoose(one) && (isNew || this.#noted.includes(one.swarm)))
      .map(({ swarm }) => swarm);
    return silent.filter((one) => !isLoose(one) || this.#noted.includes(one.swarm));
  });

  constructor(together: Pick<Together, 'silent'>, made: () => number | null) {
    this.#together = together;
    this.#made = made;
  }
}
