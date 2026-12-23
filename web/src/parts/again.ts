// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Unkept } from '../board/board';

/** What she has to do once more when the page is loaded anew. */
export function again(unkept: Exclude<Unkept, 'words' | null>): string {
  if (unkept === 'new feed') return 'Make your feed again after you reload.';
  if (typeof unkept === 'string') return `Add your ${unkept} again after you reload.`;
  return `Change your ${unkept > 1 ? `${unkept} feeds` : 'feed'} again after you reload.`;
}
