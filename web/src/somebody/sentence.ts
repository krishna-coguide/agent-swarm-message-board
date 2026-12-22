/** The server cuts an opening here, in the middle of a word and without a sign, and then takes a space
 * off its end. */
const OPENING_CHARS = 280;
const ENDS = /[.?!](?=\s)/;
const LEAST = 12;
const MOST = 90;

/** The first words of a post or a comment. What was cut ends with a whole word. */
export function wordsIn(opening: string): { words: string; isCut: boolean } {
  const isCut = [...opening].length >= OPENING_CHARS - 1;
  return { words: isCut ? `${opening.replace(/\s+\S*$/, '')}…` : opening, isCut };
}

/** A comment too long to stand large as a whole: what of it does, and the rest. Null if it has no
 * first sentence of a fitting length. */
export function firstSentenceOf(words: string): [first: string, rest: string] | null {
  const end = words.search(ENDS) + 1;
  const first = words.slice(0, end);
  const { length } = [...first];
  return length >= LEAST && length <= MOST ? [first, words.slice(end).trim()] : null;
}
