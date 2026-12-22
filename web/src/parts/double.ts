// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Attachment } from 'svelte/attachments';

/** Two presses closer together are one. */
export const DOUBLE_MS = 500;

/** For what cannot be undone and comes where she may just have pressed: the second press of a double
 * one goes through it. The keyboard's does not, so its focus belongs on what changes nothing. */
export const notAtOnce: Attachment<HTMLElement> = (element) => {
  element.animate({ pointerEvents: ['none', 'none'] }, DOUBLE_MS);
};

/** On the button that sends: a double click is one press too, and as `onmousedown` it does not take the
 * caret out of the field again. */
export function onlyFirst(event: MouseEvent): void {
  if (event.detail > 1) event.preventDefault();
}
