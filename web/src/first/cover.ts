// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Attachment } from 'svelte/attachments';
import type { Tile } from './ways';

/** Something that stood in the room, as a picture of it. */
export type Old = { tile: Tile; copy: HTMLElement };

export function tileOf(element: Element): Tile {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x, y, width, height };
}

/** To be taken before the room goes. */
export function copyOf(element: HTMLElement): Old {
  const copy = element.cloneNode(true) as HTMLElement;
  copy.inert = true;
  // They would begin anew, and what has long been there would come once more.
  for (const part of copy.querySelectorAll<HTMLElement>('*')) part.style.animation = 'none';
  Object.assign(copy.style, { position: 'absolute', inset: '0', margin: '0', background: 'none' });
  return { tile: tileOf(element), copy };
}

/** Puts it where it was, or a mere place where that is. */
export const at =
  (tile: Tile, copy?: HTMLElement): Attachment<HTMLElement> =>
  (box) => {
    const { x, y, width, height } = tile;
    const [left, top] = [`${x}px`, `${y}px`];
    Object.assign(box.style, { left, top, width: `${width}px`, height: `${height}px` });
    if (copy) box.append(copy);
  };
