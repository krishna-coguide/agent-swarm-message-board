// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

export type Box = { left: number; top: number; right: number; bottom: number };

/** In the step at the upper left of the sheet stands whoever has the word. */
export type Step = {
  /** Where it ends, from the left and from above. */
  width: number;
  height: number;
  /** How round it is where it begins at the top, in between, and where it ends at the left. */
  round: number;
  inner: number;
  corner: number;
};

type Point = { x: number; y: number; round: number };

/** The outline of the sheet, half a pixel inside, so that its line is sharp. */
export function sheetPath(box: Box, round: number, step?: Step): string {
  const [left, top] = [box.left + 0.5, box.top + 0.5];
  const [right, bottom] = [box.right - 0.5, box.bottom - 0.5];
  const others = [
    { x: right, y: top, round },
    { x: right, y: bottom, round },
    { x: left, y: bottom, round },
  ];
  if (!step) return roundedPath([{ x: left, y: top, round }, ...others]);
  const [stepRight, stepBottom] = [Math.max(left, step.width), step.height + 0.5];
  return roundedPath([
    { x: left, y: stepBottom, round: step.corner },
    { x: stepRight, y: stepBottom, round: step.inner },
    { x: stepRight, y: top, round: step.round },
    ...others,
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
