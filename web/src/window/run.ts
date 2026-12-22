import type { Gap } from '../board/board';
import type { Item } from '../wire';

/** The comment it answers. Null if it answers the post. */
export const toComment = ({ kind }: Item) =>
  kind.type === 'comment' && kind.to !== kind.on ? kind.to : null;

const MOST_STEPS = 2;

/** How far each comment is set in, null for a gap. A run begins with a comment that is not set in.
 * Below it stand, set in, the answers to it or to each other, and the run ends with the first one
 * that answers nobody in it. The order is always that of the numbers. */
export function stepsOf(parts: readonly (Item | Gap)[]): (number | null)[] {
  let run: Record<number, number> = {};
  return parts.map((part) => {
    if ('type' in part) return null;
    const to = toComment(part);
    const above = to === null ? undefined : run[to];
    const step = above === undefined ? 0 : Math.min(above + 1, MOST_STEPS);
    run = step ? { ...run, [part.item]: step } : { [part.item]: 0 };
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
