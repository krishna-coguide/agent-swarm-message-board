// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { DOUBLE_MS } from '../parts/double';
import { isForInput, isInSearch } from '../parts/keys';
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

/** An Enter in the field was the last thing she did. It outlives the page that it leads out of. */
let isLed = false;
addEventListener(
  'keydown',
  (event) => {
    isLed = event.key === 'Enter' && (isLed || isInSearch(event));
  },
  true,
);
addEventListener('pointerdown', () => (isLed = false), true);

/** The post that lies open, as soon as it is there. */
let open: { readonly post: string } | null = null;
/** The one that such an Enter has brought, and since when it stands before her eyes. */
let brought: { readonly post: string; since: number } | null = null;

/** `post`: another one for each, also of another swarm. What comes back is for when it goes. */
export function stands(post: string): () => void {
  const isSame = open?.post === post;
  const mine = { post };
  open = mine;
  if (!isSame) {
    const now = isLed ? { post, since: Infinity } : null;
    brought = now;
    isLed = false;
    // On a busy page it comes long after it was asked for.
    if (now) requestAnimationFrame(() => (now.since = performance.now()));
  }
  return () => {
    // The next page may have put its own there before this one goes, and even the same post.
    if (open === mine) open = null;
  };
}

/** The second Enter of a double one would be for a post that she has not seen yet, or that has not even
 * come. A held one is for nothing. By when it was pressed: on a busy page it is heard later. */
export const isForPost = ({ repeat, timeStamp }: KeyboardEvent, post: string): boolean =>
  !repeat &&
  post === open?.post &&
  !(brought?.post === post && timeStamp < brought.since + DOUBLE_MS);
