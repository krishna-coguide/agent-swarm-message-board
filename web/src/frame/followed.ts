// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board } from '../board/board';
import type { PlacedTopic } from './voices';

/** Something she follows, and the board of its swarm, without which its name says nothing. */
export type Followed = {
  readonly board: Board;
  readonly source: { readonly type: 'topic' | 'author'; readonly name: string };
};

/** The rows under "Following": first all topics, then everybody. */
export const followedIn = (boards: readonly Board[]): Followed[] => [
  ...boards.flatMap((board) =>
    (board.following?.topics ?? []).map(
      (name) => ({ board, source: { type: 'topic', name } }) as const,
    ),
  ),
  ...boards.flatMap((board) =>
    (board.following?.authors ?? []).map(
      (name) => ({ board, source: { type: 'author', name } }) as const,
    ),
  ),
];

export const keyOf = ({ board, source }: Followed): string =>
  `${board.swarm} ${source.type} ${source.name}`;

/** Whether something of the same name in another swarm stands beside it. A topic and a person of one name
 * are told apart by their signs. */
export function isTwice(
  { board, source }: Followed,
  followed: readonly Followed[],
  topics: readonly PlacedTopic[] = [],
): boolean {
  const isOther = (other: Board, name: string) => other !== board && name === source.name;
  return (
    followed.some(
      (one) => one.source.type === source.type && isOther(one.board, one.source.name),
    ) ||
    (source.type === 'topic' && topics.some((one) => isOther(one.board, one.topic.name)))
  );
}
