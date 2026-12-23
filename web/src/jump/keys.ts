// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { type Act, type Goal, nextIn } from './light';

/** What a key in the field says. Null for Enter: that is said by the `submit` of the form, which does
 * not know that the key is held. So a held one sends none, or the page would jump again and again. */
export function actOf(event: KeyboardEvent, rows: readonly Goal[], lit: Goal | null): Act | null {
  if (event.isComposing) return null;
  if (event.key === 'Enter') {
    if (event.repeat) event.preventDefault();
    return null;
  }
  const by = ({ ArrowDown: 1, ArrowUp: -1 } as const)[event.key];
  // The caret stays where it is, also at the first row and the last.
  if (by) event.preventDefault();
  const goal = by && nextIn(rows, lit, by);
  return goal ? { type: 'reach', goal } : { type: 'other' };
}
