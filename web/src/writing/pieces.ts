// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import {
  type FileLine,
  joinPieces,
  placesIn,
  type Pieces,
  splitPieces,
  wordsIn,
  writeFileLine,
} from '../parts/fileLine';

/** One field: what stands before, between or behind the files, or the words beside a picture. */
export type Part = {
  /** Its place among the texts, or among the files. */
  index: number;
  isWords: boolean;
  text: string;
  /** Where it begins in the one text. */
  start: number;
  /** Where each letter of the words stands behind that: there are signs between them. */
  places: number[] | null;
};

/** A place in one of the fields. */
export type Spot = { index: number; isWords: boolean; offset: number };

/** The fields in the order in which one goes through them. */
export function partsOf({ texts, files }: Pieces): Part[] {
  const parts: Part[] = [];
  let start = 0;
  for (const [index, text] of texts.entries()) {
    parts.push({ index, isWords: false, text, start, places: null });
    const file = files[index];
    if (!file) continue;
    if (text) start += text.length + 2;
    const line = writeFileLine(file);
    if (file.words !== null) {
      const label = line.slice(2, line.lastIndexOf('](<'));
      const places = placesIn(label);
      parts.push({ index, isWords: true, text: wordsIn(label), start: start + 2, places });
    }
    start += line.length;
    // Behind the last file there is no gap as long as nothing stands there.
    if (index + 2 < texts.length || texts[index + 1]) start += 2;
  }
  return parts;
}

const placeIn = ({ start, places }: Part, offset: number) => start + (places?.[offset] ?? offset);

export function placeOf(parts: Part[], { index, isWords, offset }: Spot): number {
  const part = parts.find((part) => part.index === index && part.isWords === isWords);
  return part ? placeIn(part, offset) : 0;
}

/** Inside the signs of a file there is no place to write, so it is the next one behind them. */
export function spotAt(parts: Part[], place: number): Spot {
  const part = parts.find((part) => placeIn(part, part.text.length) >= place) ?? parts.at(-1);
  if (!part) return { index: 0, isWords: false, offset: 0 };
  const { index, isWords, text, start, places } = part;
  const offset = places ? places.findIndex((other) => start + other >= place) : place - start;
  return { index, isWords, offset: Math.min(Math.max(offset, 0), text.length) };
}

/** With other words in one field. */
export function changed({ texts, files }: Pieces, part: Part, text: string): Pieces {
  return part.isWords
    ? { texts, files: files.with(part.index, { ...at(files, part.index), words: text }) }
    : { texts: texts.with(part.index, text), files };
}

/** Puts words, and the files whose lines are among them, in the place of what stands between two
 * places, which are both between the files. The other place is where the caret is then. */
export function replaced(
  { texts, files }: Pieces,
  from: Spot,
  to: Spot,
  words: string,
  names: readonly string[],
): [Pieces, Spot] {
  const others = [...files.slice(0, from.index), ...files.slice(to.index)];
  const free = names.filter((name) => !others.some((file) => file.name === name));
  // What was cut out with a file begins or ends with the gap beside it.
  const put = splitPieces(words, free);
  const inside =
    put.files.length > 0
      ? put
      : splitPieces(words.replace(/^\n\n(?=!?\[)|(?<=>\))\n\n$/g, ''), free);
  const middle = inside.files.length > 0 ? [...inside.texts] : [words];
  const above = at(texts, from.index).slice(0, from.offset);
  const below = at(texts, to.index).slice(to.offset);
  const isOnlyFiles =
    !words && from.index < to.index && above === texts[from.index] && below === texts[to.index];
  middle[0] = above + at(middle, 0);
  const offset = at(middle, middle.length - 1).length;
  middle[middle.length - 1] += (isOnlyFiles ? seam(above, below) : '') + below;
  return [
    {
      texts: [...texts.slice(0, from.index), ...middle, ...texts.slice(to.index + 1)],
      files: [...files.slice(0, from.index), ...inside.files, ...files.slice(to.index)],
    },
    { index: from.index + middle.length - 1, isWords: false, offset },
  ];
}

/** What stands between two texts when the file between them goes. If it had cut a line in two, that
 * is whole again, and no two others run together. */
const seam = (above: string, below: string) =>
  !above || !below || /\s$/.test(above) || /^\s/.test(below) ? '' : '\n\n';

/** Both sides of the file become one. What was written beside a picture stays, in its place. */
export function without({ texts, files }: Pieces, index: number): [Pieces, Spot] {
  const [above, below] = [at(texts, index), at(texts, index + 1)];
  const { words } = at(files, index);
  const upTo = [above, words].filter(Boolean).join('\n\n');
  const between = words ? below && '\n\n' : seam(above, below);
  return [
    { texts: texts.toSpliced(index, 2, upTo + between + below), files: files.toSpliced(index, 1) },
    { index, isWords: false, offset: upTo.length },
  ];
}

/** Where a place in a text is once something else in it has changed: behind that, if it was in it. */
export function placeAfter(before: string, after: string, place: number): number {
  let same = 0;
  while (same < place && before[same] === after[same]) same += 1;
  if (same === place) return place;
  let rest = 0;
  while (rest < before.length - place && before.at(-1 - rest) === after.at(-1 - rest)) rest += 1;
  return Math.max(same, after.length - rest);
}

/** From the words of a picture on it is the place below that picture, and below all that lie directly
 * under it. */
export function belowFiles({ texts, files }: Pieces, spot: Spot): Spot {
  if (!spot.isWords) return spot;
  let index = spot.index + 1;
  while (files[index] && !texts[index]?.trim()) index += 1;
  return { index, isWords: false, offset: 0 };
}

/** Between her lines, where the caret stands: behind a word that it stands in, and without the empty
 * lines that she has made room with. The spot is where she goes on. */
export function enclosed(
  { texts, files }: Pieces,
  { index, offset }: Spot,
  put: FileLine[],
): [Pieces, Spot] {
  const text = at(texts, index);
  const rest = /\S$/.test(text.slice(0, offset)) ? /^\S*/.exec(text.slice(offset)) : null;
  const seam = offset + (rest?.[0].length ?? 0);
  const above = text.slice(0, seam).replace(/\n+$/, '');
  const below = text.slice(seam).replace(/^\n+/, '');
  const between = Array.from({ length: put.length - 1 }, () => '');
  const spot =
    put[0]?.words === null
      ? { index: index + put.length, isWords: false, offset: 0 }
      : { index, isWords: true, offset: 0 };
  return [
    {
      texts: texts.toSpliced(index, 1, above, ...between, below),
      files: files.toSpliced(index, 0, ...put),
    },
    spot,
  ];
}

export { joinPieces, splitPieces };

function at<T>(list: readonly T[], index: number): T {
  const found = list[index];
  if (found === undefined) throw new Error(`There is no ${index} of ${list.length}.`);
  return found;
}
