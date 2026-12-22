// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { unturned } from '../markdown/hidden';
import type { Item, Listed } from '../wire';
import { laidIn } from './laid';

/** What somebody said: the title of a post, or the comment. */
export const wordsOf = ({ kind, body }: Item | Listed): string =>
  kind.type === 'post' ? kind.title : (body ?? '');

/** The same on one line. If it is nothing but pictures, what the first one shows. */
export function spokenIn(item: Item): string {
  const { sentence, text, files } = laidIn(item);
  return unturned(sentence || text || files[0]?.words || files[0]?.file.name || '');
}
