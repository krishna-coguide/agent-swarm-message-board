// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

/** The server cuts an opening here, in the middle of a word and without a sign, and then takes a space
 * off its end. */
const OPENING_CHARS = 280;
/** Of a sentence, or of a paragraph, where the server puts the sign. A colon announces a list or a
 * table, but the server does not say so. */
const ENDS = /[.?!:](?=\s)|\s(?=· )/g;
/** Fewer before a colon say nothing alone: "Update:". */
const LEAST_WORDS = 3;
const LEAST = 12;
const MOST = 90;

/** The first words of a post or a comment. What was cut ends with a whole word. */
export function wordsIn(opening: string): { words: string; isCut: boolean } {
  const isCut = [...opening].length >= OPENING_CHARS - 1;
  return {
    words: isCut ? `${opening.replace(/(\s·)?\s+\S*$/, '').replace(/\s·$/, '')}…` : opening,
    isCut,
  };
}

/** A comment too long to stand large as a whole: what of it does, and the rest. Null if it has no
 * first sentence of a fitting length. */
export function firstSentenceOf(words: string): [first: string, rest: string] | null {
  let start = 0;
  for (const { 0: end, index } of words.matchAll(ENDS)) {
    if (end !== ':') start = index + 1;
    else if ((words.slice(start, index).match(/[^\s·]+/g)?.length ?? 0) < LEAST_WORDS) continue;
    const first = words.slice(0, index + 1).trimEnd();
    const { length } = [...first];
    if (length > MOST) return null;
    // Not "Good." alone.
    if (length >= LEAST)
      return [
        first,
        words
          .slice(index + 1)
          .replace(/^\s*·/, '')
          .trim(),
      ];
  }
  return null;
}
