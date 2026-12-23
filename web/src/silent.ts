// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board, List, Thread, Together } from './board/board';
import type { LiveSession } from './board/session.svelte';

const LIST: List = {
  rows: null,
  talksWith: null,
  waiting: 0,
  hasMore: false,
  letIn: () => {},
  more: () => {},
  news: 0,
  newRows: [],
  isNew: () => false,
  isOnlyFollowed: () => false,
  opened: () => {},
};
const THREAD: Thread = { post: null, parts: [], waiting: [], letIn: () => {} };

/** The board before the server's first word, so that the window can stand there already. Nobody can
 * do anything with it. */
export const silentBoard = (
  session: Pick<LiveSession, 'swarm' | 'offlineSince' | 'waitsForTab'>,
  me: string,
): Board => ({
  swarm: session.swarm,
  me,
  get offlineSince() {
    return session.offlineSince;
  },
  get waitsForTab() {
    return session.waitsForTab;
  },
  isCrowded: false,
  isOutdated: false,
  takesFiles: false,
  topics: null,
  busy: null,
  following: null,
  newsAround: () => null,
  unsettled: [],
  unkept: null,
  list: () => LIST,
  thread: () => THREAD,
  row: () => undefined,
  isBadlyRated: false,
  isRead: () => true,
  markRead: () => {},
  holdRead: () => () => {},
  ask: () => new Promise(() => {}),
  draft: () => {
    throw new Error('nothing is open yet');
  },
  uploads: () => {
    throw new Error('nothing is open yet');
  },
  takings: { of: () => null, take: () => Promise.resolve(), leave: () => {} },
  send: () => {
    throw new Error('nothing is open yet');
  },
});

export type Out = { readonly swarm: string; readonly since: number };

/** Those of her swarms that can't be reached while another one can. `said`: a row in the list says it
 * of them already. */
export function outIn(
  together: Pick<Together, 'boards' | 'silent'>,
  said: readonly { readonly swarm: string }[] = [],
): Out[] {
  if (offlineSinceIn(together) !== null) return [];
  return together.silent.flatMap(({ swarm, silence }) =>
    silence.type === 'unreached' && !said.some((row) => row.swarm === swarm)
      ? [{ swarm, since: silence.since }]
      : [],
  );
}

/** Since when none of her swarms can be reached, in ms. */
export function offlineSinceIn({
  boards,
  silent,
}: Pick<Together, 'boards' | 'silent'>): number | null {
  if (boards.some((board) => board.offlineSince === null)) return null;
  const since = silent.flatMap(({ silence }) =>
    silence.type === 'unreached' ? silence.since : [],
  );
  return since.length ? Math.max(...since) : null;
}
