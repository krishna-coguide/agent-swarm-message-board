// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { untrack } from 'svelte';
import type { Board, List } from '../board/board';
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
    return this.#ranked.filter((item) => item <= newest);
  }

  /** Why a post stands higher than its votes and its age say: a topic she follows, or its author. */
  reasonFor({ listed: { author, topics } }: Row): { topic: string } | 'author' | null {
    const topic = topics.find((name) => this.#follows.some((held) => held.topics.includes(name)));
    if (topic) return { topic };
    return this.#follows.some(({ authors }) => authors.includes(author)) ? 'author' : null;
  }

  /** One of her feeds may hold something else by now than its list. */
  get #question(): Source | Choices {
    const { follows } = this.#list();
    return follows ? { type: 'choices', ...follows } : this.source;
  }

  async again(): Promise<void> {
    if (this.source.type === 'swarm') void this.#learn();
    const answer = await this.#board.ask({ type: 'ranked', source: this.#question, after: null });
    this.isRefused = answer.type !== 'ranked';
    if (answer.type !== 'ranked') return;
    this.#ranked = answer.rows.map(({ row }) => row.listed.item);
    this.next = answer.next;
  }

  async #learn(): Promise<void> {
    const answer = await this.#board.ask({ type: 'subscriptions' });
    if (answer.type !== 'subscriptions') return;
    this.#follows = answer.subscriptions.map(({ follows }) => follows);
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
