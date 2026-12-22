/** The step at the upper left of the sheet, in which a bird stands on the ground of the page. */
export type Step = {
  width: number;
  height: number;
  /** How round it is at its two ends, and in between. */
  corner: number;
  inner: number;
};

type Point = { x: number; y: number; round: number };

const CORNER = 12;

/** The outline of the sheet, half a pixel inside, so that its line is sharp. A step of no height
 * leaves a corner like the others. */
export function sheetPath(width: number, height: number, step: Step): string {
  const [left, top, right, bottom] = [0.5, 0.5, width - 0.5, height - 0.5];
  const corner = Math.min(step.corner, step.height / 2);
  const inner = Math.min(step.inner, step.height / 2);
  return roundedPath([
    { x: left, y: top + step.height, round: Math.max(CORNER, corner) },
    { x: step.width, y: top + step.height, round: inner },
    { x: step.width, y: top, round: corner },
    { x: right, y: top, round: CORNER },
    { x: right, y: bottom, round: CORNER },
    { x: left, y: bottom, round: CORNER },
  ]);
}

/** Clockwise, and every line is upright or level. */
function roundedPath(points: Point[]): string {
  const parts = points.map((point, index) => {
    const before = points.at(index - 1) ?? point;
    const after = points[(index + 1) % points.length] ?? point;
    const turn =
      (point.x - before.x) * (after.y - point.y) - (point.y - before.y) * (after.x - point.x);
    return `L${towards(point, before)}A${point.round} ${point.round} 0 0 ${turn < 0 ? 0 : 1} ${towards(point, after)}`;
  });
  return `M${parts.join('').slice(1)}Z`;
}

function towards({ x, y, round }: Point, other: Point): string {
  return `${x + Math.sign(other.x - x) * round} ${y + Math.sign(other.y - y) * round}`;
}
