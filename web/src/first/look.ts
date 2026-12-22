type Point = { x: number; y: number };

/** Where the pupil goes, in units of the grid: on the line from the eye to a face. */
export function lookAt(eye: Point, face: Point): [number, number] {
  const [across, up] = [eye.x - face.x, eye.y - face.y];
  const far = Math.hypot(across, up);
  // An open eye looks ahead a little by itself.
  return [(1.05 * across) / far - 0.4, (-1.05 * up) / far];
}
