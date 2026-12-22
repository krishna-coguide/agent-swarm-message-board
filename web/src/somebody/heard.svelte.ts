import { untrack } from 'svelte';
import { apart } from '../board/apart.svelte';
import type { Board } from '../board/board';
import { LIMITS } from '../board/contract';
import { plainOf } from '../markdown/plain';
import type { Item } from '../wire';

/** The last word that somebody else has under a post. */
export type Word = Pick<Item, 'item' | 'author' | 'posted_at' | 'rating'> & {
  /** Without the marks, on one line. */
  words: string;
};

class Found<T> {
  value = $state.raw<T | null>(null);
}

/** What a page needs beside its rows. Each thing is asked for once, when somebody first looks, and
 * then stays as it is: nothing changes under the eyes of whoever reads. */
export class Heard {
  readonly #authors: Record<number, Found<string>> = {};
  readonly #words: Record<number, Found<Word>> = {};

  /** `left`: nobody looks any more. */
  constructor(
    readonly board: Board,
    readonly left: AbortSignal,
  ) {}

  /** Null until it is known. */
  authorOf(item: number): string | null {
    return this.#once(this.#authors, item, async () => {
      const answer = await this.#read(item, LIMITS.room_min_chars);
      return answer?.item.author ?? null;
    });
  }

  /** The last word under a post by anybody but `author`: this comment, or one to look for from
   * here on. Null until it is known. */
  wordUnder(post: number, author: string, last: { item: number } | { from: number }): Word | null {
    return this.#once(this.#words, post, async () => {
      const isOthers = (item: Item) => item.kind.type === 'comment' && item.author !== author;
      const one = 'item' in last ? await this.#read(last.item, LIMITS.room_min_chars) : null;
      // It can be the author's own, one that still waits above the list.
      const found =
        one && isOthers(one.item)
          ? one.item
          : await this.#lastFrom('from' in last ? last.from : post, isOthers);
      return found && { ...found, words: await plainOf(found.body, this.left) };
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

  #once<T>(all: Record<number, Found<T>>, item: number, find: () => Promise<T | null>): T | null {
    let found = all[item];
    if (!found) {
      const made = apart(() => new Found<T>());
      all[item] = made;
      found = made;
      untrack(find).then(
        (value) => (made.value = value),
        (reason: unknown) => {
          if (!this.left.aborted) throw reason;
        },
      );
    }
    return found.value;
  }
}
