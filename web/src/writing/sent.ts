import type { Board, Sent } from '../board/board';
import { waitIn } from '../parts/busy';

export type PostSent = Sent & { call: Extract<Sent['call'], { type: 'post' }> };

export const isPost = (sent: Sent): sent is PostSent => sent.call.type === 'post';

/** What New post shows before any draft: the one she has opened, or what is not stored for certain.
 * One that goes out by itself leaves the sheet empty for the next. */
export const firstIn = ({ unsettled }: Pick<Board, 'unsettled'>, id: string | null) =>
  unsettled.filter(isPost).find((sent) => (id ? sent.id === id : !waitIn(sent.state)));
