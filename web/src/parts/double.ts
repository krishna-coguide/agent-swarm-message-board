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
