// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { ROWS } from './rows';

const REST_MS = 300;

/** The hand that searches, beside any list that shows what is found. Made with the page. */
export class Searching {
  /** What was searched when the hand last rested. */
  rested = $state('');
  readonly #words: () => string;
  /** Enter in the field opens the first of what is found, also if it is still on its way. */
  #isEntered = $derived.by(() => {
    void this.#words();
    return false;
  });

  /** The only word that is searched, small. Empty if there are several. Whoever looks it up begins anew
   * only for another word, and not each time the address changes. */
  readonly word = $derived.by(() => {
    const typed = this.#words().trim().toLowerCase();
    return /\s/.test(typed) ? '' : typed;
  });

  constructor(words: () => string, isShown: () => boolean) {
    this.#words = words;
    $effect(() => {
      const now = words();
      const timer = setTimeout(() => (this.rested = now), REST_MS);
      return () => clearTimeout(timer);
    });
    $effect(() => {
      // Whoever only has such a name comes when typing rests.
      void this.rested;
      if (this.#isEntered && isShown()) this.#open();
    });
  }

  enter(): void {
    this.#isEntered = true;
  }

  #open(): void {
    const first = document.querySelector<HTMLElement>(`.rows ${ROWS}`);
    // By now she does something else.
    const isElsewhere = !document.activeElement?.matches('search input');
    if (!first && !isElsewhere) return;
    this.#isEntered = false;
    if (!first || isElsewhere) return;
    first.focus();
    first.click();
  }
}
