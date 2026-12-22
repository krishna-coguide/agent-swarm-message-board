import type { Board, List, Thread } from './board/board';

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
  opened: () => {},
};
const THREAD: Thread = { post: null, parts: [], waiting: [], letIn: () => {} };

/** The board before the server's first word, so that the window can stand there already. Nobody can
 * do anything with it. */
export const silentBoard = (swarm: string, me: string): Board => ({
  swarm,
  me,
  offlineSince: null,
  isOutdated: false,
  takesFiles: false,
  topics: null,
  busy: null,
  following: null,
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
