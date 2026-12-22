// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board } from '../board/board';
import { FromEach } from '../board/fromEach.svelte';
import type { Answers } from '../wire';
import { liveliestOf } from './voices';

type Joined = { readonly board: Board; readonly topic: string; readonly name: string };

/** The topics that move, with the faces in them. Asked for when the feed is opened, when new posts
 * are let in and when the reader comes back to the page, and still in between: nothing may move
 * under the hand of somebody who reads. */
export class Moving {
  readonly #boards: () => readonly Board[];
  readonly #answers: FromEach<Answers['topics']>;
  readonly topics = $derived.by(() =>
    liveliestOf(
      this.#answers.all.flatMap(({ board, answer }) =>
        answer.topics.map((topic) => ({ board, topic })),
      ),
    ),
  );
  /** Who has spoken in a topic since. */
  #joined = $state.raw<readonly Joined[]>([]);

  constructor(boards: () => readonly Board[]) {
    this.#boards = boards;
    this.#answers = new FromEach(
      boards,
      async (board) => {
        const answer = await board.ask({ type: 'topics' });
        return answer.type === 'topics' ? answer : null;
      },
      () => this.topics.length === 0,
      (changed) => {
        this.#joined = this.#joined.filter(({ board }) => !changed.includes(board));
      },
    );
    void this.again();
  }

  again(): Promise<void> {
    return this.#answers.again();
  }

  /** Asks already now, for a moment at which nobody can wait any more. */
  prepare(): Promise<void> {
    return this.#answers.prepare();
  }

  /** What has not come yet stays as it is. */
  showPrepared(): void {
    this.#answers.showPrepared();
  }

  /** Called when a swarm has come or gone. */
  follow(): void {
    this.#answers.follow();
  }

  /** The page is left. */
  close(): void {
    this.#answers.close();
  }

  /** In a new swarm the first topic is seen as soon as it is there. */
  begin(): void {
    for (const board of this.#boards()) {
      if (this.answerOf(board)?.total !== 0) continue;
      const { topics: known } = board;
      if (known && known.total > 0) this.#answers.take([{ board, answer: known }]);
    }
  }

  /** What stands here comes from it. Null at first. */
  answerOf(board: Board): Answers['topics'] | null {
    return this.#answers.of(board);
  }

  /** What somebody has just written is seen at once, and nothing else moves for it. */
  sit(board: Board, name: string, topics: readonly string[]): void {
    const news = topics.filter((topic) => !this.joinedIn(board, topic).includes(name));
    this.#joined = [...this.#joined, ...news.map((topic) => ({ board, topic, name }))];
  }

  joinedIn(board: Board, topic: string): string[] {
    return this.#joined
      .filter((joined) => joined.board === board && joined.topic === topic)
      .map(({ name }) => name);
  }
}
