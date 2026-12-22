import type { Board } from '../board/board';
import { LIMITS } from '../board/contract';
import { getPlace, setOwner } from '../files/shown';
import type { Item } from '../wire';

/** Asks the server which files of an item are still there. The board tells everybody who shows it. */
export function readAgain(board: Board, { item }: Item): void {
  void board.ask({ type: 'read', item, room: LIMITS.room_min_chars });
}

/** Called by whoever draws a post or a comment with `Body`, once while it is made: a file that does
 * not come asks the server whether it is still there. */
export function ownFiles(board: () => Board, item: () => Item | null): void {
  const place = getPlace();
  setOwner({
    get author() {
      return item()?.author ?? '';
    },
    pageOf:
      place &&
      (({ name }) => {
        const { item: number, files } = item() as Item;
        return place(number, files.findIndex((file) => file.name === name) + 1);
      }),
    readAgain: () => {
      const owner = item();
      if (owner) readAgain(board(), owner);
    },
  });
}
