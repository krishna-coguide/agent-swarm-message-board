// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Attachment } from 'svelte/attachments';
import { on } from 'svelte/events';

/** What it is for, also if it is drawn anew meanwhile. Of a button the words can change, and no two of them
 * stand there. */
function wayIn(rows: HTMLElement, { target }: Event): string | null {
  const way = target instanceof Element ? target.closest('a, button') : null;
  if (!way || !rows.contains(way)) return null;
  return way instanceof HTMLAnchorElement ? way.href : 'button';
}

/** On what holds rows that an answer can change, also while she presses: a press is for the row on which it
 * went down. The browser gives that of a finger to whatever lies there when it is let go. One that went
 * down beside the rows counts, because Safari gives it to the nearest, and so does a key, which has no
 * press before it. */
export const onlyWhatLayThere: Attachment<HTMLElement> = (rows) => {
  let pressed: string | null = null;
  const capture = { capture: true };
  const ends = [
    on(window, 'pointerdown', (event) => (pressed = wayIn(rows, event)), capture),
    // She rolls the page, and no click comes of it.
    on(window, 'pointercancel', () => (pressed = null), capture),
    on(
      rows,
      'click',
      (event) => {
        const isOther = pressed !== null && wayIn(rows, event) !== pressed;
        // It is used up, or it would be held against a click without a press.
        pressed = null;
        if (!isOther || event.detail === 0) return;
        event.preventDefault();
        event.stopPropagation();
      },
      capture,
    ),
  ];
  return () => ends.forEach((end) => end());
};
