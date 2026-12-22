// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Gap, Sent } from '../board/board';
import type { Item } from '../wire';

/** The comment it answers. Null if it answers the post. */
export function toComment(part: Item | Sent): number | null {
  if ('call' in part) {
    return part.call.type === 'comment' && part.call.to !== part.on ? part.call.to : null;
  }
  const { kind } = part;
  return kind.type === 'comment' && kind.to !== kind.on ? kind.to : null;
}

const MOST_STEPS = 2;

/** How far each comment is set in, null for a gap. A run begins with a comment that is not set in.
 * Below it stand, set in, the answers to it or to each other, and the run ends with the first one
 * that answers nobody in it. The order is always that of the numbers, and what has none yet comes
 * last. */
export function stepsOf(parts: readonly (Item | Gap | Sent)[]): (number | null)[] {
  let run: Record<number, number> = {};
  return parts.map((part) => {
    if ('type' in part) return null;
    const to = toComment(part);
    const above = to === null ? undefined : run[to];
    const step = above === undefined ? 0 : Math.min(above + 1, MOST_STEPS);
    const here = 'item' in part ? { [part.item]: step } : {};
    run = step ? { ...run, ...here } : here;
    return step;
  });
}

/** The steps whose line goes on past this place, to the next answer there. */
export function linesAt(steps: readonly (number | null)[], index: number): number[] {
  const here = steps.slice(0, index + 1).findLast((step) => step !== null) ?? null;
  if (here === null) return [];
  const below = steps.slice(index + 1).filter((step) => step !== null);
  return [0, 1].filter(
    (step) => step <= here && below.find((other) => other <= step + 1) === step + 1,
  );
}
