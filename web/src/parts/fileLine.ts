/** A file between the lines of a text. */
export type FileLine = {
  name: string;
  /** What the picture shows, in the words of whoever put it there, or empty. Null if it is none. */
  words: string | null;
};

// A bracket would end the words, a backtick or the beginning of a tag would swallow the end of the
// line, and `&amp;` would be read as `&`. Whatever else has a meaning in Markdown can stay.
const MARKS = /[\\`[\]]|<(?=[!?/a-z])|&(?=#?\w+;)/gi;
const escaped = (words: string) => words.replaceAll(MARKS, '\\$&');

/** The words as they were typed, from what stands between the brackets. */
export const wordsIn = (label: string) => label.replaceAll(/\\([\\`[\]<&])/g, '$1');

export function writeFileLine({ name, words }: FileLine): string {
  const label = escaped((words ?? name).replaceAll(/\s*[\r\n\u2028\u2029]\s*/g, ' '));
  return `${words === null ? '' : '!'}[${label}](<${escaped(name)}>)`;
}

/** Null for everything that `writeFileLine` would not have written. */
export function readFileLine(line: string): FileLine | null {
  const found = /^(!?)\[(.*)\]\(<(.*)>\)$/.exec(line);
  if (!found) return null;
  const [, sign, label = '', address = ''] = found;
  const read = { name: wordsIn(address), words: sign ? wordsIn(label) : null };
  return writeFileLine(read) === line ? read : null;
}

/** A text with files between its lines: `texts` has one more than `files`, and any can be empty. */
export type Pieces = { texts: string[]; files: FileLine[] };

const GAP = '\n\n';

/** The one text that is sent. Without the empty line Markdown would take a file for a word. */
export function joinPieces({ texts, files }: Pieces): string {
  return texts
    .flatMap((text, at) => {
      const file = files[at];
      return [...(text ? [text] : []), ...(file ? [writeFileLine(file)] : [])];
    })
    .join(GAP);
}

/** Takes apart what `joinPieces` has put together. `names` are the files there are: a line for any
 * other is text, and so is a second one for the same. */
export function splitPieces(text: string, names: readonly string[]): Pieces {
  const left = new Set(names);
  const pieces: Pieces = { texts: [], files: [] };
  // What is not taken yet begins here, with the gap behind the last file.
  let start = 0;
  for (const { 0: line, index } of text.matchAll(/^!?\[.*\]\(<.*>\)$/gm)) {
    const file = readFileLine(line);
    const end = index + line.length;
    const before = textBetween(text.slice(start, index), start > 0, true);
    // A gap with nothing behind it was not put there by `joinPieces`.
    const isAlone =
      end === text.length || (text.startsWith(GAP, end) && end + GAP.length < text.length);
    if (!file || !left.has(file.name) || before === null || !isAlone) continue;
    left.delete(file.name);
    pieces.texts.push(before);
    pieces.files.push(file);
    start = end;
  }
  pieces.texts.push(textBetween(text.slice(start), start > 0, false) ?? '');
  return pieces;
}

/** Without the gaps to its neighbours. Null if they are not there. */
function textBetween(raw: string, hasBefore: boolean, hasAfter: boolean): string | null {
  const gaps = Number(hasBefore) + Number(hasAfter);
  // Nothing between two files is one gap, and nothing at either end is none.
  if (raw === GAP.repeat(Math.max(0, gaps - 1))) return '';
  if (raw.length <= GAP.length * gaps) return null;
  if (hasBefore && !raw.startsWith(GAP)) return null;
  if (hasAfter && !raw.endsWith(GAP)) return null;
  return raw.slice(hasBefore ? GAP.length : 0, hasAfter ? -GAP.length : undefined);
}
