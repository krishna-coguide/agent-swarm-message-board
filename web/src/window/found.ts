/** A piece of a text. `isFound`: it is one of the words that were searched. */
export type Piece = { text: string; isFound: boolean };

const wordsOf = (search: string) => search.trim().split(/\s+/).filter(Boolean);

/** Cuts a text at the words that were searched. A part of a word counts. */
export function piecesOf(text: string, search: string): Piece[] {
  const words = wordsOf(search).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) return [{ text, isFound: false }];
  return text
    .split(new RegExp(`(${words.join('|')})`, 'giu'))
    .map((piece, index) => ({ text: piece, isFound: index % 2 === 1 }))
    .filter((piece) => piece.text);
}

const CHARS_BEFORE = 24;

/** The text from a little before the first word that was found, whole words only. */
export function fromFirstFound(text: string, search: string): string {
  const [before, found] = piecesOf(text, search);
  if (!before || before.isFound || !found || before.text.length <= CHARS_BEFORE) return text;
  const from = text.indexOf(' ', before.text.length - CHARS_BEFORE) + 1;
  return `… ${text.slice(Math.min(from, before.text.length))}`;
}
