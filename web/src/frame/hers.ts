// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { createContext } from 'svelte';

/** What the heads of the phone show of her, and how they lead to what is hers. */
export type Hers = {
  readonly me: string;
  /** Badly rated: her bird has no colour. */
  readonly isGrey: boolean;
  /** Null if this browser remembers only one. */
  readonly swarm: string | null;
  /** Another swarm has something new. */
  readonly hasNews: boolean;
  open: () => void;
};

/** Null where the side stands instead. */
export const [getHers, setHers] = createContext<() => Hers | null>();
