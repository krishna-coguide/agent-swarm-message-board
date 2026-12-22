// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { untrack } from 'svelte';
import { apart } from '../board/apart.svelte';
import type { Board } from '../board/board';
import { LIMITS } from '../board/contract';
import { plainOf } from '../markdown/plain';
import type { Item } from '../wire';

/** The last word that somebody else has under a post. */
export type Word = Pick<Item, 'item' | 'author' | 'posted_at' | 'rating' | 'files'> & {
  /** Without the marks, on one line. */
  words: string;
};

class Found {
  word = $state.raw<Word | null>(null);
}

/** The last words under the posts of a page. Each is asked for once, when somebody first looks, and
 * then stays as it is until another one is looked for: nothing changes under the eyes of whoever
 * reads. */
export class Heard {
  readonly #words: Record<string, Found> = {};

  /** `left`: nobody looks any more. */
  constructor(
    readonly board: Board,
    readonly left: AbortSignal,
  ) {}

  /** The last word under a post by anybody but `author`: this comment, or one to look for from
   * here on. Null until it is known. */
  wordUnder(
    post: number,
    author: string,
    last: { item: number } | { from: number; last: number },
  ): Word | null {
    return this.#once(`${post} ${JSON.stringify(last)}`, async () => {
      const isOthers = (item: Item) => item.kind.type === 'comment' && item.author !== author;
      const one = 'item' in last ? await this.#read(last.item, LIMITS.room_min_chars) : null;
      // It can be the author's own, one that still waits above the list.
      const found =
        one && isOthers(one.item)
          ? one.item
          : await this.#lastFrom('from' in last ? last.from : post, isOthers);
      return found && { ...found, words: await plainOf(found, this.left) };
    });
  }

  async #lastFrom(from: number, isOthers: (item: Item) => boolean): Promise<Item | null> {
    let last: Item | null = null;
    for (let next: number | null = from; next !== null;) {
      const answer = await this.#read(next, LIMITS.room_max_chars);
      if (!answer) break;
      last = [answer.item, ...answer.comments].findLast(isOthers) ?? last;
      next = answer.next;
    }
    return last;
  }

  async #read(item: number, room: number) {
    const answer = await this.board.ask({ type: 'read', item, room }, this.left);
    return answer.type === 'read' ? answer : null;
  }

  #once(key: string, find: () => Promise<Word | null>): Word | null {
    let found = this.#words[key];
    if (!found) {
      const made = apart(() => new Found());
      this.#words[key] = made;
      found = made;
      untrack(find).then(
        (word) => (made.word = word),
        (reason: unknown) => {
          if (!this.left.aborted) throw reason;
        },
      );
    }
    return found.word;
  }
}
