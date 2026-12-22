import { isIn, type Named } from './named';

/** What others have said on one followed post, the newest first, as far as it was read. */
export type Talk<T> = { readonly on: number; readonly newest: T; readonly rows: readonly T[] };

export type Talks<T> = {
  /** Null until the first answer. */
  shown: readonly Talk<T>[] | null;
  /** What the server has. The number beside the inbox goes by it. */
  latest: readonly Talk<T>[];
};

/** Comments on any of these posts, the newest first. */
export type AskComments<T> = (
  posts: readonly number[],
  before: number | null,
) => Promise<{ rows: T[]; next: number | null } | 'lost'>;

/**
 * One talk for each post on which others have said something new since the mark, however loud another
 * one is: a post that has its talk is not asked for again, and the others go on from where that page
 * ended.
 */
export async function readTalks<T extends Named>(
  posts: readonly number[],
  ask: AskComments<T>,
  me: string,
  /** Older than the mark. */
  isOld: (row: T) => boolean,
): Promise<Talk<T>[] | 'lost'> {
  const talks: Talk<T>[] = [];
  let left = posts;
  let before: number | null = null;
  while (left.length > 0) {
    const page = await ask(left, before);
    if (page === 'lost') return 'lost';
    const told = page.rows.filter((row) => row.author !== me && !isOld(row));
    for (const on of left) {
      const rows = told.filter(({ kind }) => kind.type === 'comment' && kind.on === on);
      if (rows[0]) talks.push({ on, newest: rows[0], rows });
    }
    left = left.filter((post) => talks.every(({ on }) => on !== post));
    const last = page.rows.at(-1);
    if (page.next === null || !last || isOld(last)) break;
    before = page.next;
  }
  return talks;
}

/** Nothing moves under her eyes: what is newer waits, and the row of a post that she follows no
 * longer stays until `letIn`. */
export function hear<T extends Named>(list: Talks<T>, talks: readonly Talk<T>[]): void {
  list.latest = talks;
  list.shown = (list.shown ?? talks).map((talk) => {
    const now = talks.find(({ on }) => on === talk.on);
    // After a backup the newest one can be older than the one that stands there.
    return now && now.newest.item <= talk.newest.item ? now : talk;
  });
}

export function letIn<T>(list: Talks<T>): void {
  if (list.shown) list.shown = list.latest;
}

/** The rows that stand beside those of the inbox. What is in both stands once. Below the last row
 * that is loaded older ones may be missing, so there a followed one waits for them. */
export function besides<T extends Named>(
  inbox: readonly T[],
  hasMore: boolean,
  talks: readonly Talk<T>[],
): T[] {
  const end = hasMore ? Math.min(...inbox.map(({ item }) => item)) : 0;
  return talks
    .map(({ newest }) => newest)
    .filter((row) => row.item > end && !isIn(inbox, row))
    .sort((a, b) => b.item - a.item);
}

/** Of rows that are there now, those that do not stand in the list yet. */
export function waitingIn<T extends Named>(rows: readonly T[], { shown }: Talks<T>): T[] {
  const there = (shown ?? []).map(({ newest }) => newest);
  return rows.filter((row) => !isIn(there, row));
}

/** Where a talk opens: at the first comment that is new to her. */
export const firstNewIn = <T>({ rows }: Talk<T>, isNew: (row: T) => boolean): T | undefined =>
  rows.findLast(isNew);
