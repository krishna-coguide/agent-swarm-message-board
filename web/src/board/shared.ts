import type { Row } from '../wire';
import type { Calls } from './calls';
import type { Items } from './held.svelte';
import type { Kept } from './kept';
import type { Mark } from './named';

/** What stands on the page now and follows what the server has. */
export type Live = {
  /** On each new connection, once `watch` is on its way, and when something was missed. */
  connected(): void;
  /** The server has a new item. */
  knock(row: Row, isForInbox: boolean): void;
};

/** What the lists and discussions of one board have in common. */
export class Shared {
  readonly threads = new Set<Live>();
  readonly lists = new Set<Live>();
  private readonly written = new Set<string>();

  constructor(
    readonly calls: Calls,
    readonly items: Items,
    readonly kept: Kept,
    readonly me: string,
    /** Reactive, unlike the one in `kept`. */
    readonly isRead: (item: Mark) => boolean,
  ) {}

  /** The open discussion asks first: its answer is what somebody waits for. */
  live(): Live[] {
    return [...this.threads, ...this.lists];
  }

  /** This page has written it, so it is not new to the reader. */
  wrote(item: Mark): void {
    this.written.add(keyOf(item));
  }

  readonly isOurs = (item: Mark) => this.written.has(keyOf(item));
}

/** One of each, made when it is first asked for. */
export class Registry<Value> {
  private readonly values = new Map<string, Value>();

  get(key: string, make: () => Value): Value {
    const known = this.values.get(key);
    if (known) return known;
    const value = make();
    this.values.set(key, value);
    return value;
  }

  entries(): [string, Value][] {
    return [...this.values];
  }
}

export const keyOf = ({ item, posted_at }: Mark) => `${item} ${posted_at}`;
