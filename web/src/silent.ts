// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board, List, Thread, Together } from './board/board';
import type { LiveSession } from './board/session.svelte';

const LIST: List = {
  rows: null,
  loaded: null,
  follows: null,
  isMoreRefused: false,
  talksWith: null,
  waiting: 0,
  hasMore: false,
  letIn: () => {},
  letInUnopened: () => {},
  more: () => {},
  news: 0,
  newsHere: 0,
  newRows: [],
  isNew: () => false,
  isOnlyFollowed: () => false,
  opened: () => null,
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
  feeds: null,
  lastHeld: () => null,
  presses: { of: () => null, startFrom: () => {} },
  following: null,
  newsAround: () => null,
  lastOpened: () => null,
  made: () => {},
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
