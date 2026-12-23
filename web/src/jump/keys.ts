// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { isForInput } from '../parts/keys';
import { type Act, type Goal, nextIn } from './light';

/** What a key in the field says. Null for Enter: that is said by the `submit` of the form, which does
 * not know how the key was pressed. So a held one sends none, or the page would jump again and again. */
export function actOf(event: KeyboardEvent, rows: readonly Goal[], lit: Goal | null): Act | null {
  const isAlone = !(isForInput(event) || event.ctrlKey || event.metaKey || event.altKey);
  if (event.key === 'Enter') {
    if (event.repeat || !isAlone) event.preventDefault();
    return null;
  }
  if (isForInput(event)) return null;
  const by = isAlone && ({ ArrowDown: 1, ArrowUp: -1 } as const)[event.key];
  // The caret stays where it is, also at the first row and the last.
  if (by) event.preventDefault();
  const goal = by && nextIn(rows, lit, by);
  return goal ? { type: 'reach', goal } : { type: 'other' };
}
