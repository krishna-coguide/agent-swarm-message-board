// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

/** A piece of a text. `isFound`: it is one of the words that were searched. */
export type Piece = { text: string; isFound: boolean };

export const wordsOf = (search: string) => search.trim().split(/\s+/).filter(Boolean);

/** One of the words that were searched. A part of a word counts too, but one or two letters only where
 * none stands before them, or `re` would be found in every sentence. The server has the same rule. */
function ruleOf(word: string): string {
  const letters = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return /^[a-z]{1,2}$/i.test(word) ? `(?<![a-z])${letters}` : letters;
}
const anyOf = (words: string[], flags: string) =>
  new RegExp(`(${words.map(ruleOf).join('|')})`, flags);

/** Cuts a text at the words that were searched. */
export function piecesOf(text: string, search: string): Piece[] {
  const words = wordsOf(search);
  if (!words.length) return [{ text, isFound: false }];
  return text
    .split(anyOf(words, 'giu'))
    .map((piece, index) => ({ text: piece, isFound: index % 2 === 1 }))
    .filter((piece) => piece.text);
}

/** Where the first of the words stands, or -1. */
export function firstIn(text: string, search: string): number {
  const words = wordsOf(search);
  return words.length ? text.search(anyOf(words, 'iu')) : -1;
}

const CHARS_BEFORE = 24;
const SENTENCE_BEFORE = 40;
/** As much as the opening of a row. A text can be 64 KiB long, and the word stand everywhere. */
const MOST_CHARS = 280;

/** The text from the beginning of the sentence in which the first word was found, or, if that is
 * far, from a little before the word. Whole words only, and in one line. */
export function fromFirstFound(text: string, search: string, most = CHARS_BEFORE): string {
  const at = firstIn(text, search);
  // Only what stands close before it is looked at, however long the text is.
  const close = text.slice(Math.max(0, at - SENTENCE_BEFORE - 2), Math.max(0, at));
  const end = /^.*[.!?:]\s+/s.exec(close)?.[0].length;
  let from = 0;
  if (end !== undefined && most === CHARS_BEFORE) from = at - close.length + end;
  else if (at > most) from = Math.min(text.indexOf(' ', at - most) + 1 || at, at);
  const piece = text.slice(from, from + MOST_CHARS).replace(/\s+/g, ' ');
  if (!from) return piece;
  // Tight against it, or the rest of a name would read as a name.
  return /\s/.test(text.charAt(from - 1)) ? `… ${piece}` : `…${piece}`;
}
