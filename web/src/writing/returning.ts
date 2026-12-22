// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Draft, Together } from '../board/board';
import { ownAmong } from './sent';

export const isBegun = ({ title, body, files }: Draft) =>
  title !== '' || body !== '' || files.length > 0;

/** The swarm in which she had begun another text when she chose it. Only this page knows it: after a
 * reload that text lies in the New post of its swarm, as always. */
let next: string | null = null;

/** Said to her beside the topic, and true once this one is posted or thrown away. */
export function comesNext(swarm: string | null): void {
  next = swarm;
}

/** The swarm whose own New post opens now in place of the one among all, once. */
export function takeNext({ boards }: Pick<Together, 'boards'>): string | null {
  const board = boards.find(({ swarm }) => swarm === next);
  // What was not taken stands before any draft.
  if (!board || ownAmong(boards, null)) return null;
  next = null;
  return isBegun(board.draft(null)) ? board.swarm : null;
}
