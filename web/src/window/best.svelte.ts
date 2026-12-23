// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { untrack } from 'svelte';
import type { Board, List } from '../board/board';
import { liftOf } from '../board/ranked';
import type { Choices, Follows, Place, Row, Source } from '../wire';

/** The posts of the feed or of a topic, the best first, in the order of the server. Asked for when
 * the list is opened and when new posts are let in, never by itself: nothing may move under the hand
 * of somebody who reads. */
export class Best<From extends Source = Source> {
  readonly #board: Board;
  readonly source: From;
  readonly #list: () => List;
  isChosen = $state(false);
  /** The server gives no order. */
  isRefused = $state(false);
  #ranked = $state.raw<number[] | null>(null);
  /** What she follows in any subscription, also one made in a terminal: the server lifts it. */
  #follows = $state.raw<Follows[]>([]);
  /** The newest number that the list by time had when this order was asked for. */
  #since = $state.raw(Infinity);
  /** Where the next page begins. */
  next = $state.raw<Place | null>(null);

  /** `list` is the one it orders, if that is not the one the board has for the source now. */
  constructor(board: Board, source: From, list?: List) {
    this.#board = board;
    this.source = source;
    this.#list = () => list ?? board.list(source, '');
    // What the board looks at while it asks must not make this anew.
    untrack(() => void this.again());
  }

  /** The numbers of the posts. Null until they are known. */
  get items(): number[] | null {
    const { rows } = this.#list();
    if (!this.#ranked || !rows || rows === 'gone') return null;
    // A post that still waits behind "3 new" does not come in here by another way.
    const newest = rows[0]?.listed.item ?? 0;
    const own = rows.filter((row) => this.#isOwn(row)).map(({ listed }) => listed.item);
    return [...own, ...this.#ranked.filter((item) => item <= newest && !own.includes(item))];
  }

  /** What she has posted since stands on top until the order is made anew. */
  #isOwn({ listed: { author, item } }: Row): boolean {
    return author === this.#board.me && item > this.#since;
  }

  get #newest(): number | null {
    const { rows, waiting } = this.#list();
    if (!rows || rows === 'gone' || waiting === 'many') return null;
    return rows[0]?.listed.item ?? 0;
  }

  /** Why a post stands higher than its votes and its age say: a topic she follows, or its author. */
  reasonFor(row: Row): { topic: string } | 'author' | null {
    // Of her own on top she knows why.
    return this.#isOwn(row) ? null : liftOf(this.#follows, row);
  }

  /** One of her feeds may hold something else by now than its list. */
  get #question(): Source | Choices {
    const { follows } = this.#list();
    return follows ? { type: 'choices', ...follows } : this.source;
  }

  async again(): Promise<void> {
    const newest = this.#newest;
    // Together, or a reason would come beside a place it has not led to.
    const [follows, answer] = await Promise.all([
      this.source.type === 'swarm' ? this.#learn() : null,
      this.#board.ask({ type: 'ranked', source: this.#question, after: null }),
    ]);
    this.isRefused = answer.type !== 'ranked';
    if (answer.type !== 'ranked') return;
    if (follows) this.#follows = follows;
    this.#ranked = answer.rows.map(({ row }) => row.listed.item);
    // The first one is asked for before that list is there.
    this.#since = newest ?? this.#newest ?? Infinity;
    this.next = answer.next;
  }

  async #learn(): Promise<Follows[] | null> {
    const answer = await this.#board.ask({ type: 'subscriptions' });
    if (answer.type !== 'subscriptions') return null;
    return answer.subscriptions.map(({ follows }) => follows);
  }

  async more(): Promise<void> {
    const [before, after] = [this.#ranked, this.next];
    if (!before || !after) return;
    const answer = await this.#board.ask({ type: 'ranked', source: this.#question, after });
    // Meanwhile the order may have been made anew.
    if (answer.type !== 'ranked' || this.#ranked !== before) return;
    const items = answer.rows.map(({ row }) => row.listed.item);
    // What has sunk since the last page comes a second time.
    this.#ranked = [...before, ...items.filter((item) => !before.includes(item))];
    this.next = answer.next;
  }
}
