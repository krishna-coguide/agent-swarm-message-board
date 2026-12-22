// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { onDestroy } from 'svelte';
import { on } from 'svelte/events';
import type { Board } from '../board/board';
import { LIMITS } from '../board/contract';
import { getPlace, setOwner } from '../files/shown';
import type { File, Item } from '../wire';

/** Asks the server which files of an item are still there. The board tells everybody who shows it. */
export function readAgain(board: Board, { item }: Item): void {
  void board.ask({ type: 'read', item, room: LIMITS.room_min_chars });
}

/** Called by whoever draws a post or a comment with `Body`, once while it is made: a file that does
 * not come asks the server whether it is still there, and its author can take it back. */
export function ownFiles(board: () => Board, item: () => Item | null): void {
  const place = getPlace();
  const again = () => {
    const owner = item();
    if (owner) readAgain(board(), owner);
  };
  // Nobody says when a file is taken back or expires, so it is asked when she comes back.
  const stop = on(document, 'visibilitychange', () => {
    const isThere = item()?.files.some(({ state }) => state === 'there');
    if (isThere && document.visibilityState === 'visible') again();
  });
  let leave = () => {};
  onDestroy(() => {
    stop();
    leave();
  });
  setOwner({
    get author() {
      return item()?.author ?? '';
    },
    get swarm() {
      return board().swarm;
    },
    get isOffline() {
      return board().offlineSince !== null;
    },
    pageOf:
      place &&
      (({ name }) => {
        const { item: number, files } = item() as Item;
        return place(number, files.findIndex((file) => file.name === name) + 1);
      }),
    readAgain: again,
    get takeBack() {
      const { me, takings } = board();
      const mine = item();
      if (mine?.author !== me) return undefined;
      return ({ file }: File) => {
        void takings.take(mine, file);
        leave = () => takings.leave(mine);
      };
    },
    taking: ({ file }) => {
      const owner = item();
      return owner && board().takings.of(owner, file);
    },
  });
}
