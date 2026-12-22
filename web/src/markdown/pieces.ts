// The time to lay out a run without a space grows with its square or worse: 64 KB of `<` hold
// Chromium for more than 5 seconds, a Latin and a Hebrew letter in turn hold WebKit. In pieces
// of 500 the first takes 0.6 seconds, in pieces of 1,000 more than one.
const PIECE_LENGTH = 500;

// Lines break between the letters of these scripts, so a paragraph of them is not one run.
const RUN = /[^ \n\p{sc=Han}\p{sc=Hira}\p{sc=Kana}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmr}\p{sc=Mymr}]+/gu;

const visibleCharacters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export type Piece = { text: string; isCut: boolean };

/** The same text, with its long runs cut between two visible characters. */
export function pieces(text: string): Piece[] {
  if (text.length <= PIECE_LENGTH) return [{ text, isCut: false }];
  const result: Piece[] = [];
  let done = 0;
  for (const { 0: run, index } of text.matchAll(RUN)) {
    if (run.length <= PIECE_LENGTH) continue;
    if (index > done) result.push({ text: text.slice(done, index), isCut: false });
    done = index + run.length;
    result.push(...cut(run));
  }
  if (done < text.length) result.push({ text: text.slice(done), isCut: false });
  return result;
}

function cut(run: string): Piece[] {
  const result: Piece[] = [];
  const characters = visibleCharacters.segment(run);
  let start = 0;
  while (start < run.length) {
    const last = characters.containing(Math.min(start + PIECE_LENGTH, run.length) - 1);
    const end = last ? last.index + last.segment.length : run.length;
    result.push({ text: run.slice(start, end), isCut: true });
    start = end;
  }
  return result;
}
