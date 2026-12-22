/** On the step at the upper left of the sheet stands whoever has the word. */
export type Step = {
  width: number;
  height: number;
  /** How round it is at its two ends, and in between. */
  round: number;
  inner: number;
};

type Point = { x: number; y: number; round: number };

/** The outline of the sheet, half a pixel inside, so that its line is sharp. */
export function sheetPath(width: number, height: number, round: number, step: Step): string {
  const [left, top, right, bottom] = [0.5, 0.5, width - 0.5, height - 0.5];
  return roundedPath([
    { x: left, y: top + step.height, round: step.round },
    { x: step.width, y: top + step.height, round: step.inner },
    { x: step.width, y: top, round: step.round },
    { x: right, y: top, round },
    { x: right, y: bottom, round },
    { x: left, y: bottom, round },
  ]);
}

/** Clockwise, and every line is upright or level. */
function roundedPath(points: Point[]): string {
  const parts = points.map((point, index) => {
    const before = points.at(index - 1) ?? point;
    const after = points[(index + 1) % points.length] ?? point;
    const turn =
      (point.x - before.x) * (after.y - point.y) - (point.y - before.y) * (after.x - point.x);
    const arc = `A${point.round} ${point.round} 0 0 ${turn < 0 ? 0 : 1}`;
    return `L${towards(point, before)}${arc} ${towards(point, after)}`;
  });
  return `M${parts.join('').slice(1)}Z`;
}

function towards({ x, y, round }: Point, other: Point): string {
  return `${x + Math.sign(other.x - x) * round} ${y + Math.sign(other.y - y) * round}`;
}
