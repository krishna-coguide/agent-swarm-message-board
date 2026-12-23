// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Together } from '../board/board';
import { leadTo } from '../frame/leads';
import { goTo } from '../router';
import { isClosed } from './says';

/** Her own words in a closed swarm, open beside a list of all swarms. Made with the page. */
export class KeptWords {
  readonly #together: Pick<Together, 'boards' | 'silent'>;
  readonly #kept: () => string | null;
  /** Null while it is not known, and if it is not closed or nothing of hers is left there. */
  readonly closed = $derived.by(
    () =>
      this.#together.silent.find(
        (one) => one.swarm === this.#kept() && one.hasWords && isClosed(one),
      ) ?? null,
  );
  /** Not state. The swarm whose words have stood there. */
  #stood: string | null = null;

  /** `kept`: the swarm that the address names. */
  constructor(together: Pick<Together, 'boards' | 'silent'>, kept: () => string | null) {
    this.#together = together;
    this.#kept = kept;
    $effect(() => {
      const swarm = kept();
      if (this.closed || !swarm) this.#stood = swarm;
      // Once they are gone nothing takes their place.
      if (this.closed || !swarm || this.#stood === swarm || !this.#isAnswered(swarm)) return;
      goTo(leadTo(swarm, { type: 'swarm' }), 'replace');
    });
  }

  /** Whether it is known by now that it is not closed, or that nothing of hers is left there. */
  #isAnswered(swarm: string): boolean {
    const { boards, silent } = this.#together;
    const silence = silent.find((one) => one.swarm === swarm)?.silence;
    if (silence) return silence.type !== 'unreached';
    return boards.some((board) => board.swarm === swarm);
  }
}
