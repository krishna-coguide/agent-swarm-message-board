// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Attachment } from 'svelte/attachments';
import { on } from 'svelte/events';

/** Two presses closer together are one. */
export const DOUBLE_MS = 500;

/** For what comes where she may just have pressed: the pointer goes through it at first. */
export function letThrough(element: HTMLElement): void {
  element.animate({ pointerEvents: ['none', 'none'] }, DOUBLE_MS);
}

/** For what cannot be undone and comes under her hand: the second press of a double one does nothing,
 * by pointer or by key, and a key that is held down never does. */
export const notAtOnce: Attachment<HTMLElement> = (element) => {
  letThrough(element);
  return on(element, 'keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const isEarly = getComputedStyle(event.target as Element).pointerEvents === 'none';
    if (isEarly || event.repeat) event.preventDefault();
  });
};
