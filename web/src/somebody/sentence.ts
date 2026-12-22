/** The server cuts an opening here, in the middle of a word and without a sign, and then takes a space
 * off its end. */
const OPENING_CHARS = 280;
/** Of a sentence, or of a paragraph, where the server puts the sign. */
const ENDS = /[.?!](?=\s)| (?=· )/g;
const LEAST = 12;
const MOST = 90;

/** The first words of a post or a comment. What was cut ends with a whole word. */
export function wordsIn(opening: string): { words: string; isCut: boolean } {
  const isCut = [...opening].length >= OPENING_CHARS - 1;
  return {
    words: isCut ? `${opening.replace(/( ·)?\s+\S*$/, '').replace(/ ·$/, '')}…` : opening,
    isCut,
  };
}

/** A comment too long to stand large as a whole: what of it does, and the rest. Null if it has no
 * first sentence of a fitting length. */
export function firstSentenceOf(words: string): [first: string, rest: string] | null {
  for (const { index } of words.matchAll(ENDS)) {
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
