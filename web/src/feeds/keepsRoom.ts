// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Attachment } from 'svelte/attachments';

const LINE_PX = 30;

/** More than was kept for it, so what stands under it would move with the next picture. */
export function isBeyondRoom(child: HTMLElement): boolean {
  const room = parseFloat(child.parentElement?.style.minHeight ?? '');
  return child.getBoundingClientRect().height > room + 0.5;
}

/** So many lines more are free below its only child, and what stands under it stays where it is while the
 * child gets longer and shorter. If that needs more, the room grows once and stays so, at this width. */
export const keepsRoom =
  (lines: number): Attachment<HTMLElement> =>
  (element) => {
    const child = element.firstElementChild;
    if (!child) return;
    let [room, wide] = [0, 0];
    const keep = () => {
      const { width, height } = child.getBoundingClientRect();
      room = width === wide ? Math.max(room, height) : height + lines * LINE_PX;
      wide = width;
      element.style.minHeight = `${room}px`;
    };
    keep();
    const watcher = new ResizeObserver(keep);
    watcher.observe(child);
    return () => {
      watcher.disconnect();
      element.style.minHeight = '';
    };
  };
