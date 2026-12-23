// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { isIn, isOf, type Mark, type Named } from './named';
import { Wants } from './wants';

/** With more new pages than this the list starts anew instead. */
export const MAX_NEW_PAGES = 4;

/** Newest first. */
export type Rows<T> = {
  /** `gone`: nobody has the name the list is about. Null until the first answer. */
  shown: T[] | 'gone' | null;
  waiting: T[];
  /** Where older rows go on. Null at the end. */
  next: number | null;
  /** More is new than was loaded. Then `waiting` says nothing, and only starting anew goes on. */
  many: boolean;
};

/** `lost`: the connection went away before the answer came. */
export type AskPage<T> = (
  before: number | null,
) => Promise<{ rows: T[]; next: number | null } | 'gone' | 'lost'>;

/** Keeps the rows like the server's, one question at a time. */
export class ListKeeper<T extends Named> {
  private written: { mark: Mark; shown: () => void }[] = [];
  private readonly wants = new Wants({
    startAnew: () => startAnew(this.list, this.ask),
    refresh: () => this.refresh(),
    more: () => loadMore(this.list, this.ask),
  });

  constructor(
    private readonly list: Rows<T>,
    private readonly ask: AskPage<T>,
    private readonly isOurs: (row: T) => boolean,
    private readonly isAlone?: () => boolean,
  ) {}

  /** On each new connection, once `watch` is on its way. */
  connected(): void {
    this.wants.want('refresh');
  }

  /** The server has something new. What it is only `refresh` says, or a gap would go unseen. */
  knock(): void {
    if (!this.list.many) this.wants.want('refresh');
  }

  /** The reader's own post is stored. Calls back in the step in which its row comes, or once the list
   * has asked in vain. */
  wrote(mark: Mark, shown: () => void): void {
    this.written.push({ mark, shown });
    this.wants.want('refresh');
  }

  letIn(): void {
    if (!this.list.many) return letIn(this.list);
    this.wants.want('startAnew');
    // For what comes while the answer is under way, when a knock is not heard yet.
    this.wants.want('refresh');
  }

  more(): void {
    this.wants.want('more');
  }

  private async refresh(): Promise<'done' | 'lost'> {
    const asked = [...this.written];
    const result = await refresh(this.list, this.ask, this.isOurs, this.isAlone);
    const rows = Array.isArray(this.list.shown) ? this.list.shown : [];
    const { written } = this;
    // One that was stored after the question can be in the answer all the same.
    const isOver = (one: (typeof written)[number]) =>
      result === 'lost' || asked.includes(one) || rows.some(isOf(one.mark));
    this.written = written.filter((one) => !isOver(one));
    for (const { shown } of written.filter(isOver)) shown();
    return result;
  }
}

/**
 * Brings the list to what the server has without moving what is shown: a new row waits, and a row
 * that the server no longer has goes. It reads from the top down to a row that is held, for from
 * there on nothing can be missing. Before the last answer nothing changes.
 */
export async function refresh<T extends Named>(
  list: Rows<T>,
  ask: AskPage<T>,
  isOurs: (row: T) => boolean,
  /** Nothing of another list stands between these rows, so into an empty list they come at once. */
  isAlone: () => boolean = () => true,
): Promise<'done' | 'lost'> {
  const loaded: T[] = [];
  let next: number | null = null;
  for (let pages = 0; pages < MAX_NEW_PAGES; pages += 1) {
    const page = await ask(next);
    if (page === 'lost') return 'lost';
    if (page === 'gone') {
      Object.assign(list, { shown: 'gone', waiting: [], next: null, many: false });
      return 'done';
    }
    loaded.push(...page.rows);
    next = page.next;
    const shown = Array.isArray(list.shown) ? list.shown : [];
    const held = [...shown, ...list.waiting];
    const oldest = shown.at(-1)?.item ?? Infinity;
    const end = next === null ? 0 : (loaded.at(-1)?.item ?? 0);
    if (page.rows.some((row) => isIn(held, row))) {
      const stays = (row: T) => row.item < end || isIn(loaded, row);
      const fresh = loaded.filter((row) => row.item > oldest && !isIn(held, row));
      const news = [...list.waiting.filter(stays), ...fresh];
      list.shown = inOrder([...shown.filter(stays), ...news.filter(isOurs)]);
      list.waiting = inOrder(news.filter((row) => !isOurs(row)));
      list.many = false;
      return 'done';
    }
    const isEmpty = Array.isArray(list.shown) && held.length === 0;
    if (isEmpty && next === null && !isAlone()) {
      list.shown = loaded.filter(isOurs);
      list.waiting = loaded.filter((row) => !isOurs(row));
      list.many = false;
      return 'done';
    }
    if (end <= oldest) {
      // Nothing was held, or nothing of it is there any more.
      Object.assign(list, { shown: loaded, waiting: [], next, many: false });
      return 'done';
    }
  }
  list.many = true;
  return 'done';
}

async function startAnew<T extends Named>(
  list: Rows<T>,
  ask: AskPage<T>,
): Promise<'done' | 'lost'> {
  const anew: Rows<T> = { shown: null, waiting: [], next: null, many: false };
  const result = await refresh(anew, ask, () => true);
  if (result === 'done') Object.assign(list, anew);
  return result;
}

async function loadMore<T extends Named>(list: Rows<T>, ask: AskPage<T>): Promise<'done' | 'lost'> {
  if (list.next === null) return 'done';
  const page = await ask(list.next);
  if (page === 'lost') return 'lost';
  if (page !== 'gone' && Array.isArray(list.shown)) {
    list.shown = [...list.shown, ...page.rows];
    list.next = page.next;
  }
  return 'done';
}

function letIn<T extends Named>(list: Rows<T>): void {
  if (!Array.isArray(list.shown) || list.waiting.length === 0) return;
  list.shown = inOrder([...list.shown, ...list.waiting]);
  list.waiting = [];
}

const inOrder = <T extends Named>(rows: T[]) => rows.sort((a, b) => b.item - a.item);
