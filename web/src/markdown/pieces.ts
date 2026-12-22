import { Turns } from './turns';

// The time to lay out a run without a space grows with its square or worse: 64 KB of `<` hold
// Chromium for more than 5 seconds, a Latin and a Hebrew letter in turn hold WebKit. In pieces
// of 250 the first takes 0.3 seconds, in pieces of 1,000 more than one.
const PIECE_LENGTH = 250;

// Shorter runs, such as a signed address, stay whole: a cut ends the line and the underline.
export const LONG_RUN = 500;

// Lines break between the letters of these scripts, so a paragraph of them is not one run.
const RUN = /[^ \n\p{sc=Han}\p{sc=Hira}\p{sc=Kana}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmr}\p{sc=Mymr}]+/gu;
// Not a dot: it would also stop at line ends that a browser does not know, such as U+2028.
const LINE = /[^\n]+/g;

const visibleCharacters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export type Piece = { text: string; isCut: boolean };

/** The same text, with its long runs and its lines with too many turns cut into pieces. */
export function pieces(text: string): Piece[] {
  if (text.length <= LONG_RUN) return [{ text, isCut: false }];
  const result: Piece[] = [];
  let done = 0;
  for (const { start, end } of slowParts(text)) {
    if (start > done) result.push({ text: text.slice(done, start), isCut: false });
    result.push(...cut(text.slice(start, end)));
    done = end;
  }
  if (done < text.length) result.push({ text: text.slice(done), isCut: false });
  return result;
}

function slowParts(text: string): { start: number; end: number }[] {
  return [...text.matchAll(LINE)].flatMap(({ 0: line, index: lineStart }) => {
    const turns = new Turns();
    turns.add(line);
    if (turns.areTooMany) return [{ start: lineStart, end: lineStart + line.length }];
    return [...line.matchAll(RUN)]
      .filter(({ 0: run }) => run.length > LONG_RUN)
      .map(({ 0: run, index }) => ({
        start: lineStart + index,
        end: lineStart + index + run.length,
      }));
  });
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
