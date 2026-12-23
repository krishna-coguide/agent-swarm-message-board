// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board } from '../board/board';
import { UNNAMED } from '../feeds/names';
import type { IconName } from '../parts/Icon.svelte';
import type { PlacedTopic } from './voices';

/** Something she follows, and the board of its swarm, without which its name says nothing. */
export type Followed = {
  readonly board: Board;
  readonly source: {
    readonly type: 'topic' | 'author' | 'subscription';
    readonly name: string;
  };
};

const rowsIn = (
  boards: readonly Board[],
  type: Followed['source']['type'],
  namesIn: (board: Board) => readonly string[],
): Followed[] =>
  boards.flatMap((board) => namesIn(board).map((name) => ({ board, source: { type, name } })));

/** A feed that is no more. Until the board has said which there are, none has ended. */
export const hasEnded = ({ board, source }: Followed): boolean =>
  source.type === 'subscription' && board.feeds !== null && !board.feeds.has(source.name);

/** The feeds of hers with a name, by it: one that is brought back comes last from the board. */
function feedsIn(board: Board, open: Followed | null): string[] {
  const names = [...(board.feeds?.keys() ?? [])];
  if (open?.board === board && hasEnded(open) && board.lastHeld(open.source.name))
    names.push(open.source.name);
  return names.filter((name) => !UNNAMED.includes(name)).sort();
}

/** The rows under "Following": first all topics, then everybody, then the feeds with a name. `open` is
 * what she is looking at: a feed that has ended keeps its place until she leaves it. */
export const followedIn = (boards: readonly Board[], open: Followed | null = null): Followed[] => [
  ...rowsIn(boards, 'topic', ({ following }) => following?.topics ?? []),
  ...rowsIn(boards, 'author', ({ following }) => following?.authors ?? []),
  ...rowsIn(boards, 'subscription', (board) => feedsIn(board, open)),
];

/** She follows nothing in any of so many swarms, and all of them have said so. One whose line only drops
 * has said it. */
export const followsNothing = (boards: readonly Board[], count: number): boolean =>
  boards.length === count &&
  boards.every(({ feeds }) => feeds !== null) &&
  followedIn(boards).length === 0;

export const keyOf = ({ board, source }: Followed): string =>
  `${board.swarm} ${source.type} ${source.name}`;

/** Null for somebody, who has a bird. */
export function signOf({ source }: Followed): IconName | null {
  if (source.type === 'author') return null;
  return source.type === 'topic' ? 'hash' : 'feed';
}

/** Whether something of the same name in another swarm stands beside it. A topic, a person
 * and a feed of one name are told apart by their signs. */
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
