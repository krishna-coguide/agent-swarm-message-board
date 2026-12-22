// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Company } from './company';

/** Where a face stands: its middle, measured from the middle of his tile, in px. */
type Place = { x: number; y: number; size: number };
/** Further away is darker by night, and smaller by day: white would only switch a face off. */
type FarPlace = Place & { light: number; day: { x: number; size: number } };
export type Face = Place & {
  name: string;
  far: { light: number; dayShift: number; dayScale: number } | null;
};

/** The wall that the places are drawn for. A narrower one makes all of it smaller. */
export const DRAWN_FOR = 480;
export const HIS_SIZE = 148;

/** In the order of the list: the nearest is larger and stands where he looks. */
const NEAR: readonly Place[] = [
  { x: 130, y: -6, size: 84 },
  { x: 112, y: -118, size: 66 },
  { x: -70, y: -124, size: 66 },
  { x: 20, y: -140, size: 66 },
  { x: -128, y: -42, size: 66 },
  { x: -128, y: 40, size: 66 },
  { x: 146, y: 81, size: 66 },
];

/** The last of those near stands beside the name, which has so much room between it and its like at
 * the other side. */
export const NAME_ROOM = 226;

/** The outermost are cut by the edge of the wall, but never their eyes. */
const BEHIND: readonly FarPlace[] = [
  { x: 102, y: -206, size: 48, light: 0.62, day: { x: 102, size: 32 } },
  { x: -60, y: -214, size: 48, light: 0.62, day: { x: -60, size: 32 } },
  { x: 22, y: -226, size: 48, light: 0.62, day: { x: 22, size: 32 } },
  { x: 176, y: -166, size: 48, light: 0.62, day: { x: 176, size: 32 } },
  { x: -138, y: -178, size: 48, light: 0.62, day: { x: -138, size: 32 } },
  { x: -228, y: -104, size: 48, light: 0.54, day: { x: -232.8, size: 32 } },
  { x: 227, y: -84, size: 48, light: 0.54, day: { x: 231.8, size: 32 } },
  { x: -230, y: -196, size: 40, light: 0.42, day: { x: -234.8, size: 24 } },
  { x: -166, y: -256, size: 40, light: 0.41, day: { x: -166, size: 24 } },
  { x: -58, y: -288, size: 40, light: 0.41, day: { x: -58, size: 24 } },
  { x: 50, y: -292, size: 40, light: 0.4, day: { x: 50, size: 24 } },
  { x: 150, y: -266, size: 40, light: 0.4, day: { x: 150, size: 24 } },
  { x: 231, y: -226, size: 40, light: 0.39, day: { x: 235.8, size: 24 } },
];

export function facesOf({ near, behind }: Company, scale: number): Face[] {
  const scaled = ({ x, y, size }: Place) => ({ x: x * scale, y: y * scale, size: size * scale });
  return [
    ...NEAR.flatMap((place, at) => {
      const name = near[at];
      return name ? [{ name, ...scaled(place), far: null }] : [];
    }),
    ...BEHIND.flatMap((place, at) => {
      const name = behind[at];
      const { x, size, light, day } = place;
      const far = { light, dayShift: (day.x - x) * scale, dayScale: day.size / size };
      return name ? [{ name, ...scaled(place), far }] : [];
    }),
  ];
}
