// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { read } from './reader';
import type { Item } from '../wire';
import { onOneLine, wordsOf } from './words';

/** What a text says without its marks, on one line: as the opening of a row, but all of it. */
export async function plainOf(
  { body, files }: Pick<Item, 'body' | 'files'>,
  left: AbortSignal,
): Promise<string> {
  const names = files.map(({ name }) => name);
  const blocks = await read({ body, mentions: [], files: names }, left);
  return blocks ? wordsOf(blocks) : onOneLine(body);
}
