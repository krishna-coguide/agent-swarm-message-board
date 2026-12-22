// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { createContext } from 'svelte';
import type { File } from '../wire';

/** What a post stands in. The tree has only names: where each leads, and whether a file is still
 * there, is looked up when it is drawn. */
export type Around = {
  /** Null where nothing leads anywhere, as in a preview. */
  readonly swarm: string | null;
  readonly files: readonly File[];
  /** What nobody sees is said where it stands, and each link shows its whole address. */
  readonly isOpened?: boolean;
};

export const [getAround, setAround] = createContext<Around>();
