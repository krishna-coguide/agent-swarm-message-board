// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Lit } from '../jump/search.svelte';
import type { Left } from '../topics/made.svelte';

/** Where she was in the window. It outlives the rows while she is sent away for a moment, and goes with
 * them when the server refuses her: it names topics, people and what she searched for. */
export type Stood = {
  /** Not state: only what is chosen next looks at it. It stays where it is, although it has been
   * read by now. */
  lastOpen: number | null;
  /** How far each list was scrolled when it was left. */
  readonly places: Record<string, number>;
  /** As `Columns` says. */
  readonly kept: { whole: string[]; key: string | null; top: number };
  /** The list whose row was pressed in the side while another swarm was open. */
  pressed: string | null;
  /** The page of all topics. */
  readonly topics: Left;
  /** In each search that she has left by Enter. */
  readonly lit: Lit;
};

export const nowhere = (): Stood => ({
  lastOpen: null,
  places: {},
  kept: { whole: [], key: null, top: 0 },
  pressed: null,
  topics: { words: '', place: 0, page: null, step: undefined },
  lit: {},
});
