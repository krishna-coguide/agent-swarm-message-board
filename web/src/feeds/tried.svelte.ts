// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { apart } from '../board/apart.svelte';
import { Registry } from '../board/shared';
import type { Follows } from '../wire';
import { Asked } from './asked.svelte';
import type { Rows } from './count';
import { isNothing } from './parts';

/** Null if the server has refused it. */
export type AskRows = (parts: Follows, signal: AbortSignal) => Promise<Rows | null>;

export type Tries = Rows | 'refused' | null;

/** A pointer passes over many words on its way to one. */
const REST_MS = 150;

/** What each choice of words would have brought. */
export class Tried {
  private readonly all = new Registry<Asked<Rows>>();

  constructor(private readonly ask: AskRows) {}

  /** Null until the answer is there. `inPassing`: only under her hand. Reactive. */
  rowsOf(parts: Follows, inPassing = false): Tries {
    // The server refuses it.
    if (isNothing(parts)) return [];
    const one = this.all.get(keyOf(parts), () =>
      apart(() => new Asked((signal) => this.ask(parts, signal))),
    );
    return one.look(inPassing ? REST_MS : 0);
  }
}

/** The same for the same words in another order. */
const keyOf = ({ topics, authors, posts, everything }: Follows) =>
  JSON.stringify([topics.toSorted(), authors.toSorted(), posts.toSorted(), everything]);
