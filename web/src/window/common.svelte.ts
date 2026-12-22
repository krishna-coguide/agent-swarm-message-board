// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Together } from '../board/board';
import { nowhere, type Stood } from '../board/stood';
import { Gathered, type Placed } from './gathered.svelte';

const FEED = { type: 'swarm' } as const;
const INBOX = { type: 'inbox' } as const;

/** Where `places` has the feed, or a search. */
export const placeOf = (words: string) => `all ${words}`;

/** The page of all swarms as she left it. It outlives the page, so that whoever comes back from one of
 * them finds the same rows, at the same place, and the same post open. */
export class Common {
  readonly #together: Pick<Together, 'boards' | 'list'>;
  /** What was open last. It stays while the list grows, and when its swarm has gone nothing takes its
   * place by itself: her next letters would vote on another post. */
  last = $state.raw<Placed | null>(null);
  /** What was open when a search began. What is opened in a search does not outlast it. */
  #before: { open: Placed | null } | null = null;
  /** Changes each time something is let in. */
  round = $state(0);
  /** The feed was pressed in the side, and what waits there has not been let in yet. */
  isPressed = $state(false);
  readonly gathered: Gathered;
  readonly places: Stood['places'] = {};
  readonly kept: Stood['kept'] = nowhere().kept;

  constructor(together: Pick<Together, 'boards' | 'list'>) {
    this.#together = together;
    this.gathered = new Gathered(together, () => this.last);
  }

  get beforeSearch(): Placed | null {
    return this.#before?.open ?? null;
  }

  search(isGoingOn: boolean): void {
    if (isGoingOn) this.#before ??= { open: this.last };
    else if (this.#before) {
      this.last = this.#before.open;
      this.#before = null;
    }
  }

  /** Says how much that was. */
  letIn(words: string): number | 'many' {
    const [feed, inbox] = [this.#together.list(FEED, words), this.#together.list(INBOX, '')];
    const { waiting } = feed;
    feed.letIn();
    if (words) {
      // Also if nothing waits: what is said of the search is made anew.
      this.round += 1;
      this.places[placeOf(words)] = 0;
      return waiting;
    }
    // Only something of her own, or nothing.
    if (waiting === 0) return 0;
    this.round += 1;
    this.places[placeOf('')] = 0;
    if (inbox.waiting) inbox.letIn();
    this.gathered.again();
    return waiting;
  }
}
