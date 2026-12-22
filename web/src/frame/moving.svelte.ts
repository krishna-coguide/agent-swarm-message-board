// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { untrack } from 'svelte';
import type { Board } from '../board/board';
import type { Answers } from '../wire';
import { liveliest } from './voices';

/** The topics that move, with the faces in them. Asked for when the feed is opened, when new posts
 * are let in and when the reader comes back to the page, and still in between: nothing may move
 * under the hand of somebody who reads. */
export class Moving {
  readonly #board: Board;
  /** Null at first. */
  answer = $state.raw<Answers['topics'] | null>(null);
  readonly topics = $derived(liveliest(this.answer?.topics ?? []));
  /** Who has spoken in a topic since, by its name. */
  #joined = $state.raw<Record<string, string[]>>({});

  /** Not state: it is only looked at when it is to be shown. */
  #prepared: Answers['topics'] | null = null;

  constructor(board: Board) {
    this.#board = board;
    // What the board looks at while it asks must not make this anew.
    untrack(() => void this.again());
  }

  async again(): Promise<void> {
    await this.prepare();
    this.showPrepared();
  }

  /** Asks already now, for a moment at which nobody can wait any more. */
  async prepare(): Promise<void> {
    this.#prepared = null;
    const answer = await this.#board.ask({ type: 'topics' });
    if (answer.type === 'topics') this.#prepared = answer;
  }

  /** If it has not come yet, all stays as it is. */
  showPrepared(): void {
    if (this.#prepared) this.#take(this.#prepared);
  }

  /** In a new swarm the first topic is seen as soon as it is there. */
  begin(): void {
    if (this.answer?.total !== 0) return;
    const { topics: known } = this.#board;
    if (known && known.total > 0) this.#take(known);
  }

  #take(answer: Answers['topics']): void {
    this.answer = answer;
    this.#prepared = null;
    this.#joined = {};
  }

  /** What somebody has just written is seen at once, and nothing else moves for it. */
  sit(name: string, topics: readonly string[]): void {
    const news = topics.filter((topic) => !this.joinedIn(topic).includes(name));
    const joined = { ...this.#joined };
    for (const topic of news) joined[topic] = [...this.joinedIn(topic), name];
    this.#joined = joined;
  }

  joinedIn(topic: string): string[] {
    return this.#joined[topic] ?? [];
  }
}
