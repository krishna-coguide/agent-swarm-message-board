// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board, Sent } from '../board/board';
import { waitIn } from '../parts/busy';
import { swarms } from '../remembered';
import { sentPostAmong, sentPostIn } from '../router';

/** From the first line into New post: her files, and the line itself, whose caret goes on in the title. */
export type Brought = { files: File[]; line?: HTMLTextAreaElement };

export type PostSent = Sent & { call: Extract<Sent['call'], { type: 'post' }> };

export const isPost = (sent: Sent): sent is PostSent => sent.call.type === 'post';

/** One that was begun while no swarm was open is shown where it was begun. With one swarm left there is no
 * such place, and only that swarm's own New post can show it. */
export const isElsewhere = ({ from }: Pick<Sent, 'from'>) => from !== null && swarms().length > 1;

/** Where a post of hers is shown while it is not stored. */
export const placeOf = (swarm: string, sent: Pick<Sent, 'id' | 'from'>): string =>
  isElsewhere(sent) ? sentPostAmong(sent.id) : sentPostIn(swarm, sent.id);

/** What New post shows before any draft: the one she has opened, or what is not stored for certain.
 * One that goes out by itself leaves the sheet empty for the next. */
const firstIn = ({ unsettled }: Pick<Board, 'unsettled'>, id: string | null) =>
  unsettled
    .filter(isPost)
    .find((sent) => (id ? sent.id === id : !isElsewhere(sent) && !waitIn(sent.state)));

/** A post of hers and the board that it went out on. Behind it the draft may have another place by now,
 * or none. */
export type Own = { readonly board: Board; readonly sent: PostSent };

export function ownIn(board: Board, id: string | null): Own | null {
  const sent = firstIn(board, id);
  return sent ? { board, sent } : null;
}

/** The same while no swarm is open: of those that were begun so, the oldest first. */
export function ownAmong(boards: readonly Board[], id: string | null): Own | null {
  const isShown = ({ sent }: Own) =>
    id ? sent.id === id : sent.from !== null && !waitIn(sent.state);
  const all = boards.flatMap((board) =>
    board.unsettled.filter(isPost).map((sent): Own => ({ board, sent })),
  );
  return all.filter(isShown).sort((a, b) => a.sent.written - b.sent.written)[0] ?? null;
}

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
  const sent = board.send({ ...refused.call, ...topics }, null, refused.about, refused.from);
  refused.throwAway();
  return sent;
}
