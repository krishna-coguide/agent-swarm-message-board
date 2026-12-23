// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { createContext, getContext, setContext } from 'svelte';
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

/** Whoever has a post read says what goes with the moment in which its text comes in. */
type LetIn = (draw: () => void) => void;
const LET_IN = Symbol('letIn');
export const setLetIn = (letIn: LetIn) => setContext(LET_IN, letIn);
export const getLetIn = () => getContext<LetIn | undefined>(LET_IN) ?? ((draw) => draw());
