// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Row } from '../wire';
import { wordsOf } from './found';

/** With more words the sentence stands alone. */
const MOST_WORDS = 5;

/** What stands in the place of the results if nothing has all the words. */
export type Apart = {
  /** The words that are nowhere, or else all of them, as they were typed. */
  head: string;
  line: string;
  /** What has the other words, by these words. */
  groups: { name: string; rows: readonly Row[] }[];
};

/** Asks for each word by itself, one after the other. `find` gives null until there is an answer,
 * and so does this. */
export function apartOf(
  search: string,
  find: (words: string) => readonly Row[] | null,
): Apart | null {
  const typed = wordsOf(search);
  const words = typed.filter(
    (word, at) => typed.findIndex((other) => other.toLowerCase() === word.toLowerCase()) === at,
  );
  const nowhere = 'In no post and no comment';
  if (words.length === 1) return { head: search.trim(), line: nowhere, groups: [] };

  const never = `No post or comment has ${words.length > 2 ? 'all of them' : 'both'}`;
  const groups: Apart['groups'] = [];
  const missing: string[] = [];
  for (const word of words.length > MOST_WORDS ? [] : words) {
    const rows = find(word);
    if (!rows) return null;
    if (rows.length) groups.push({ name: word, rows });
    else missing.push(word);
  }
  if (!missing.length) return { head: search.trim(), line: never, groups };

  const head = missing.join(' ');
  if (groups.length < 2) return { head, line: nowhere, groups };
  const name = groups.map((group) => group.name).join(' ');
  const rows = find(name);
  if (!rows) return null;
  return { head, line: nowhere, groups: rows.length ? [{ name, rows }] : groups };
}
