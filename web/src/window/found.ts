/** A piece of a text. `isFound`: it is one of the words that were searched. */
export type Piece = { text: string; isFound: boolean };

export const wordsOf = (search: string) => search.trim().split(/\s+/).filter(Boolean);

/** Cuts a text at the words that were searched. A part of a word counts. */
export function piecesOf(text: string, search: string): Piece[] {
  const words = wordsOf(search).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) return [{ text, isFound: false }];
  return text
    .split(new RegExp(`(${words.join('|')})`, 'giu'))
    .map((piece, index) => ({ text: piece, isFound: index % 2 === 1 }))
    .filter((piece) => piece.text);
}

export const hasFound = (text: string, search: string) =>
  piecesOf(text, search).some(({ isFound }) => isFound);

const CHARS_BEFORE = 24;
const SENTENCE_BEFORE = 40;

/** The text from the beginning of the sentence in which the first word was found, or, if that is
 * far, from a little before the word. Whole words only. */
export function fromFirstFound(text: string, search: string, most = CHARS_BEFORE): string {
  const [before, found] = piecesOf(text, search);
  if (!before || before.isFound || !found) return text;
  const at = before.text.length;
  const sentence = /.*[.!?:]\s+/s.exec(before.text)?.[0].length ?? 0;
  if (sentence && most === CHARS_BEFORE && at - sentence <= SENTENCE_BEFORE)
    return `… ${text.slice(sentence)}`;
  if (at <= most) return text;
  const from = text.indexOf(' ', at - most) + 1;
  return `… ${text.slice(Math.min(from, at))}`;
}
