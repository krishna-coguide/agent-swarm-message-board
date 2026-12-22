// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board, List } from '../board/board';
import type { Source } from '../wire';

const INBOX: Source = { type: 'inbox' };

/** Whom an `@` may mean, the likeliest first: whoever is answered here, whom the reader follows, who
 * has called her, and who spoke last. */
export function likelyNames(
  board: Pick<Board, 'me' | 'following'> & {
    list(source: Source, words: string): Pick<List, 'rows'>;
  },
  answered: readonly (string | null | undefined)[],
  spoke: readonly string[],
): string[] {
  const { rows } = board.list(INBOX, '');
  const calling = Array.isArray(rows) ? rows.map(({ listed }) => listed.author) : [];
  const all = [...answered, ...(board.following?.authors ?? []), ...calling, ...spoke];
  return [...new Set(all)].filter((name) => typeof name === 'string' && name !== board.me);
}
