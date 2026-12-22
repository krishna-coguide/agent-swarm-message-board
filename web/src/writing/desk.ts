import type { Board, Draft, Placeless, Together } from '../board/board';
import type { Uploads } from '../board/uploads.svelte';

/** What New post writes on, and where that goes. It stays the same as long as New post stands there:
 * what she sees belongs to it, whatever becomes of its place. */
export type Desk = {
  readonly draft: Draft;
  readonly uploads: Uploads;
  /** Where its place can be chosen. Null in a swarm. */
  readonly together: Together | null;
  /** `draft` again, if it was begun while no swarm was open. */
  readonly placeless: Placeless | null;
  /** Of the swarm it goes to. Null without one, and until that has let her in. */
  readonly board: Board | null;
  /** Who writes, as long as no swarm says it. */
  readonly me: string;
  readonly takesFiles: boolean;
  readonly isOutdated: boolean;
  readonly unkept: Board['unkept'];
};

export const inSwarm = (board: Board): Desk => ({
  board,
  me: board.me,
  together: null,
  placeless: null,
  get draft() {
    return board.draft(null);
  },
  get uploads() {
    return board.uploads(null);
  },
  get takesFiles() {
    return board.takesFiles;
  },
  get isOutdated() {
    return board.isOutdated;
  },
  get unkept() {
    return board.unkept;
  },
});

export const amongAll = (together: Together, me: string): Desk => ({
  me,
  together,
  placeless: together.draft,
  draft: together.draft,
  uploads: together.uploads,
  get board() {
    return together.draftBoard;
  },
  // One server has all of them.
  get takesFiles() {
    return together.boards.some(({ takesFiles }) => takesFiles);
  },
  get isOutdated() {
    return together.boards.some(({ isOutdated }) => isOutdated);
  },
  get unkept() {
    return together.unkept;
  },
});
