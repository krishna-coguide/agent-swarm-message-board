// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

/** A bird as it stands on the page, in px of the viewport. */
export type Pose = {
  /** Its tile. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Pixels for one unit of the grid, and where the eye is. */
  unit: number;
  eyeX: number;
  eyeY: number;
  facing: 'right' | 'left';
};

/** Read off the picture itself, large or small, so nobody has to say where he put a bird. Its first
 * group with a transform is the grid. */
export function poseOf(picture: Element | null | undefined): Pose | null {
  const grid = picture?.querySelector<SVGGElement>('g[transform]')?.getScreenCTM();
  if (!picture || !grid) return null;
  const { x, y, width, height } = picture.getBoundingClientRect();
  const eye = new DOMPoint(21.5, 19.5).matrixTransform(grid);
  return {
    x,
    y,
    width,
    height,
    unit: grid.d,
    eyeX: eye.x,
    eyeY: eye.y,
    facing: grid.a > 0 ? 'right' : 'left',
  };
}
