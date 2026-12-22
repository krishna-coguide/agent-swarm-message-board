// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Attachment } from 'svelte/attachments';
import { followTypeface } from '../parts/typeface';

/** Makes the letters smaller until the name fits: on one line, then on two, then on three. */
export function shrunk(name: string, width: number, letters: number): Attachment<HTMLElement> {
  return (element) => {
    followTypeface();
    element.textContent = name;
    element.style.width = `${width}px`;
    for (let size = letters; size > 14; size -= 1) {
      element.style.fontSize = `${size}px`;
      element.style.lineHeight = size === 34 ? '42px' : '1.18';
      const lines = size > letters * 0.7 ? 1.3 : size > letters * 0.55 ? 2.5 : 3.6;
      if (element.scrollWidth <= width && element.offsetHeight <= size * lines) return;
    }
  };
}

/** Shows the first text that is not wider than the room for it, or the last. */
export function firstThatFits(texts: string[], width: number): Attachment<HTMLElement> {
  return (element) => {
    followTypeface();
    for (const text of texts) {
      element.textContent = text;
      if (element.offsetWidth <= width) return;
    }
  };
}
