import type { Board } from '../board/board';
import type { View } from '../router';

/** The open topic, if nobody has posted in it. A new post begins with it. */
export function emptyTopicIn(board: Board, view: View | null): string | null {
  if (view?.source.type !== 'topic' || view.words) return null;
  return board.list(view.source, '').rows?.length === 0 ? view.source.name : null;
}
