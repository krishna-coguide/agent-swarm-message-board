// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Words } from '../board/board';
import { splitPieces } from '../parts/fileLine';

type File = Words['files'][number];

/** Her text, and between its lines the files with what she wrote to a picture. */
export type Part = string | { file: File; words: string };

export function piecesOf({ body, files }: Words): Part[] {
  const { texts, files: lines } = splitPieces(
    body,
    files.map(({ name }) => name),
  );
  const pieces = texts.flatMap((text, at): Part[] => {
    const line = lines[at];
    const file = files.find(({ name }) => name === line?.name);
    return [...(text ? [text] : []), ...(line && file ? [{ file, words: line.words ?? '' }] : [])];
  });
  // Closing the page asks for them too.
  const others = files.filter(({ name }) => lines.every((line) => line.name !== name));
  return [...pieces, ...others.map((file) => ({ file, words: '' }))];
}

/** What she typed, letter for letter. Of a file only her words, because its line she never typed. */
export function typedIn(words: Words): string {
  const texts = piecesOf(words).map((part) => (typeof part === 'string' ? part : part.words));
  const body = texts.filter((text) => text !== '').join('\n\n');
  return [words.title, body].filter((text) => text !== '').join('\n');
}

/** The same of several, with an empty line between two. */
export const allTypedIn = (all: readonly Words[]): string =>
  all
    .map(typedIn)
    .filter((text) => text !== '')
    .join('\n\n');
