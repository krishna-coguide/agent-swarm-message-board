// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board, Sent } from '../board/board';
import { waitIn } from '../parts/busy';

/** From the first line into New post: her files, and the line itself, whose caret goes on in the title. */
export type Brought = { files: File[]; line?: HTMLTextAreaElement };

export type PostSent = Sent & { call: Extract<Sent['call'], { type: 'post' }> };

export const isPost = (sent: Sent): sent is PostSent => sent.call.type === 'post';

/** What New post shows before any draft: the one she has opened, or what is not stored for certain.
 * One that goes out by itself leaves the sheet empty for the next. */
export const firstIn = ({ unsettled }: Pick<Board, 'unsettled'>, id: string | null) =>
  unsettled.filter(isPost).find((sent) => (id ? sent.id === id : !waitIn(sent.state)));

/** The server took a post for one of its topics to be meant otherwise. It goes out with these,
 * whatever has been written in the draft meanwhile. Null if another tab has decided already, or it
 * would be there twice. The refused one is dropped last, so that it is never nowhere. */
export function sendWith(
  board: Board,
  refused: PostSent,
  topics: { topics: string[]; new_topics?: string[] },
): Sent | null {
  refused.look();
  if (!board.unsettled.includes(refused)) return null;
  const sent = board.send({ ...refused.call, ...topics }, null, refused.about);
  refused.throwAway();
  return sent;
}
