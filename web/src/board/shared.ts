// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { SvelteSet } from 'svelte/reactivity';
import type { Follows, Row } from '../wire';
import type { Calls } from './calls';
import { answerChecks } from './checks';
import type { Heard } from './connection';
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
  /** Read, and still lying open. In the Inbox it stays new until she leaves it. */
  readonly held = new SvelteSet<string>();
  private readonly written = new Set<string>();

  constructor(
    readonly calls: Calls,
    readonly items: Items,
    readonly kept: Kept,
    readonly me: string,
    /** Reactive, unlike the one in `kept`. */
    readonly isRead: (item: Mark) => boolean,
    /** Reactive. The posts she follows. Null while nobody has said it, or needs to know. */
    readonly followed: () => readonly number[] | null = () => null,
    /** What one of her feeds holds now. Null while nobody has said it. */
    readonly partsOf: (feed: string) => Follows | 'gone' | null = () => null,
    /** Until when it has heard everything, in ms: now, or the moment the line broke. */
    readonly heardUntil: () => number = Date.now,
  ) {}

  /** The open discussion asks first: its answer is what somebody waits for. */
  live(): Live[] {
    return [...this.threads, ...this.lists];
  }

  /** False if it is not what was asked for. */
  heard(message: Heard): boolean {
    const expected = message.id === null ? undefined : this.calls.expected(message.id);
    switch (message.type) {
      case 'answer':
        if (!expected || !answerChecks[expected](message.answer)) return false;
        this.calls.answered(message.id, message.answer);
        return true;
      case 'refused':
        if (!expected || message.id === null) return false;
        this.calls.answered(message.id, { type: 'refused', refusal: message.refusal });
        return true;
      case 'new': {
        const { row } = message;
        this.items.hearRow(row);
        const isForInbox = this.calls.watched(message.id)?.type !== 'swarm';
        for (const live of this.live()) live.knock(row, isForInbox);
        return true;
      }
      case 'missed':
        for (const live of this.live()) live.connected();
        return true;
    }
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

  known(key: string): Value | undefined {
    return this.values.get(key);
  }

  delete(key: string): void {
    this.values.delete(key);
  }

  clear(): void {
    this.values.clear();
  }

  entries(): [string, Value][] {
    return [...this.values];
  }
}

export const keyOf = ({ item, posted_at }: Mark) => `${item} ${posted_at}`;
