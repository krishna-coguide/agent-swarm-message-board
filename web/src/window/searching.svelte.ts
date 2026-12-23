// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

const REST_MS = 300;

/** The hand that searches. Made with the page. */
export class Searching {
  /** What was searched when the hand last rested. */
  rested = $state('');
  readonly #words: () => string;

  /** The only word that is searched, small. Empty if there are several. */
  readonly word = $derived.by(() => {
    const typed = this.#words().trim().toLowerCase();
    return /\s/.test(typed) ? '' : typed;
  });

  constructor(words: () => string) {
    this.#words = words;
    $effect(() => {
      const now = words();
      const timer = setTimeout(() => (this.rested = now), REST_MS);
      return () => clearTimeout(timer);
    });
  }
}
