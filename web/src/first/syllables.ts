// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

/** About how many syllables somebody says: groups of vowels, and in a script without these about
 * one for every two letters. Only a beak moves by it. */
export function syllablesIn(text: string): number {
  const plain = text.normalize('NFD').toLowerCase();
  const vowels = plain.match(/[aeiouy]\p{M}*(?:[aeiouy]\p{M}*)*/gu)?.length ?? 0;
  const others = plain.match(/(?!\p{Script=Latin})\p{L}/gu)?.length ?? 0;
  return vowels + Math.ceil(others / 2);
}
