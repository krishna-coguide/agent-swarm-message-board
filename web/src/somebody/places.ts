import type { Company } from './company';

/** Where a face stands: its middle, measured from the middle of his tile, in px. */
type Place = { x: number; y: number; size: number; light: number };
export type Face = Place & { name: string };

/** The wall that the places are drawn for. A narrower one makes all of it smaller. */
export const DRAWN_FOR = 480;
export const HIS_SIZE = 148;

/** In the order of the list: the nearest is larger and stands where he looks. */
const NEAR: readonly Place[] = [
  { x: 130, y: -6, size: 84, light: 1 },
  { x: 112, y: -118, size: 66, light: 1 },
  { x: -70, y: -124, size: 66, light: 1 },
  { x: 20, y: -140, size: 66, light: 1 },
  { x: -128, y: -42, size: 66, light: 1 },
  { x: -128, y: 40, size: 66, light: 1 },
  { x: 146, y: 81, size: 66, light: 1 },
];

/** The outermost are cut by the edge of the wall. */
const BEHIND: readonly Place[] = [
  { x: 102, y: -206, size: 48, light: 0.62 },
  { x: -60, y: -214, size: 48, light: 0.62 },
  { x: 22, y: -226, size: 48, light: 0.62 },
  { x: 176, y: -166, size: 48, light: 0.62 },
  { x: -138, y: -178, size: 48, light: 0.62 },
  { x: -238, y: -104, size: 48, light: 0.54 },
  { x: 236, y: -84, size: 48, light: 0.54 },
  { x: -238, y: -196, size: 40, light: 0.42 },
  { x: -176, y: -252, size: 40, light: 0.41 },
  { x: -100, y: -284, size: 40, light: 0.41 },
  { x: 66, y: -292, size: 40, light: 0.4 },
  { x: 146, y: -268, size: 40, light: 0.4 },
  { x: 238, y: -226, size: 40, light: 0.39 },
];

/** Close to him, where only one stands near. */
const BEHIND_ONE: readonly Place[] = [
  { x: 72, y: -114, size: 48, light: 0.62 },
  { x: 0, y: -126, size: 48, light: 0.62 },
  { x: -72, y: -114, size: 48, light: 0.62 },
  { x: -128, y: -58, size: 48, light: 0.62 },
];

export function facesOf({ near, behind }: Company, scale: number): Face[] {
  const placed = (names: readonly string[], places: readonly Place[]) =>
    places.flatMap(({ x, y, size, light }, at) => {
      const name = names[at];
      return name ? [{ name, x: x * scale, y: y * scale, size: size * scale, light }] : [];
    });
  return [...placed(near, NEAR), ...placed(behind, near.length === 1 ? BEHIND_ONE : BEHIND)];
}
