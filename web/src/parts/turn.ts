// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

// What stays in sight when a page is turned.
const LINES_KEPT_PX = 90;

/** A page further in what scrolls, or back. */
export function turnPage(box: Element, pages: 1 | -1, behavior: ScrollBehavior = 'auto'): void {
  box.scrollBy({ top: pages * (box.clientHeight - LINES_KEPT_PX), behavior });
}
