// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board, Draft, Placeless, Together } from '../board/board';
import type { Uploads } from '../board/uploads.svelte';
import { swarms } from '../remembered';

/** What New post writes on, and where that goes. It stays the same as long as New post stands there:
 * what she sees belongs to it, whatever becomes of its place. */
export type Desk = {
  readonly draft: Draft;
  readonly uploads: Uploads;
  /** Where its place can be chosen. Null in a swarm. */
  readonly together: Together | null;
  /** `draft` again, if it was begun while no swarm was open. */
  readonly placeless: Placeless | null;
  /** What was begun without a place, and waits until this one has gone because only this swarm is left. Null
   * where that has a New post of its own. */
  readonly waiting: Draft | null;
  /** Of the swarm it goes to. Null without one, and until that has let her in. */
  readonly board: Board | null;
  /** Who writes, as long as no swarm says it. */
  readonly me: string;
  /** Null until a swarm has let her in. */
  readonly takesFiles: boolean | null;
  /** A swarm from which a file of the draft can be shown now. */
  homeOf: (file: string) => string | null;
  readonly isOutdated: boolean;
  readonly unkeptByUpdate: Board['unkeptByUpdate'];
};

export const inSwarm = (board: Board, together: Together): Desk => ({
  board,
  me: board.me,
  together: null,
  placeless: null,
  get waiting() {
    return swarms().length > 1 ? null : together.draft;
  },
  get draft() {
    return board.draft(null);
  },
  get uploads() {
    return board.uploads(null);
  },
  get takesFiles() {
    return board.takesFiles;
  },
  homeOf: () => board.swarm,
  get isOutdated() {
    return board.isOutdated;
  },
  get unkeptByUpdate() {
    return board.unkeptByUpdate;
  },
});

export const amongAll = (together: Together, me: string): Desk => ({
  me,
  together,
  placeless: together.draft,
  waiting: null,
  draft: together.draft,
  uploads: together.uploads,
  get board() {
    return together.draftBoard;
  },
  // One server has all of them.
  get takesFiles() {
    const { boards } = together;
    return boards.length > 0 ? boards.some(({ takesFiles }) => takesFiles) : null;
  },
  // One that has refused her gives none.
  homeOf: (file) => {
    const homes = together.draft.homesOf(file);
    return homes.find((home) => together.boards.some(({ swarm }) => swarm === home)) ?? null;
  },
  get isOutdated() {
    return together.isTooOld || together.boards.some(({ isOutdated }) => isOutdated);
  },
  get unkeptByUpdate() {
    return together.unkeptByUpdate;
  },
});
