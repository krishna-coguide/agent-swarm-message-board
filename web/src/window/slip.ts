// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Topic } from '../wire';

/** With fewer letters too many words are near to a name by chance. */
const LEAST_LETTERS = 6;

/** The topics that were meant if one letter slipped, the one with the most posts first. */
export function topicsNear(typed: string, topics: readonly Topic[]): Topic[] {
  const word = typed.toLowerCase();
  if (word.length < LEAST_LETTERS || topics.some(({ name }) => name.startsWith(word))) return [];
  return topics
    .filter(({ name }) => name[0] === word[0])
    .filter(({ name }) => isOneSlip(word, name) || isOneSlip(word, name.replace(/s$/, '')))
    .sort((a, b) => b.posts - a.posts);
}

/** A letter more, less or another one, or two neighbours changed round. */
function isOneSlip(a: string, b: string): boolean {
  const shorter = Math.min(a.length, b.length);
  let start = 0;
  while (start < shorter && a[start] === b[start]) start += 1;
  let end = 0;
  while (end < shorter - start && a.at(-1 - end) === b.at(-1 - end)) end += 1;
  const [x, y] = [a.slice(start, a.length - end), b.slice(start, b.length - end)];
  if (x.length < 2 && y.length < 2) return x !== y;
  return x.length === 2 && y.length === 2 && x[0] === y[1] && x[1] === y[0];
}
