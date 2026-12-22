import type { Board } from '../board/board';
import { LIMITS } from '../board/contract';
import { setOwner } from '../files/shown';
import type { Item } from '../wire';

/** Called by whoever draws a post or a comment with `Body`, once while it is made: a file that does
 * not come asks the server whether it is still there. */
export function ownFiles(board: () => Board, item: () => Item | null): void {
  setOwner({
    get author() {
      return item()?.author ?? '';
    },
    readAgain: () => {
      const owner = item();
      const room = LIMITS.room_min_chars;
      // The board tells everybody who shows it.
      if (owner) void board().ask({ type: 'read', item: owner.item, room });
    },
  });
}
