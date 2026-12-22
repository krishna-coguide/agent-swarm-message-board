// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Draft } from '../board/board';
import type { Listed } from '../wire';
import { splitPieces } from './fileLine';

/** What a row says in one line. A comment can be nothing but files, and then says how many. */
export function saidIn({ kind, opening, files }: Listed): string {
  if (kind.type === 'post') return kind.title;
  if (opening) return opening;
  return files ? countOf(files) : 'A comment without words';
}

const countOf = (files: number) => `${files} ${files === 1 ? 'file' : 'files'}`;

/** What stands in a draft, without the lines of its files: her words, or how many files there are. */
export function begunIn({ body, files }: Pick<Draft, 'body' | 'files'>): string {
  const { texts, files: lines } = splitPieces(
    body,
    files.map(({ name }) => name),
  );
  const words = texts.flatMap((text, at) => [lines[at - 1]?.words, text]).filter(Boolean);
  return words.join(' ') || (lines.length ? countOf(lines.length) : '');
}
