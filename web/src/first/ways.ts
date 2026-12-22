// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { cubicInOut } from 'svelte/easing';
import type { Pose } from './pose';

export type Tile = { x: number; y: number; width: number; height: number };

/** Until everybody is home, in ms. */
export const HOME_MS = 450;

/** Each number bends one part of the way: above 1 it begins late, below -1 it begins early. */
type Way = { across: number; down: number; size: number };

export type Traveller = {
  from: Pose;
  to: Pose;
  home: 'post' | 'field' | 'side';
  /** Whoever sat large shrinks evenly. All others are small early and leave him the room. */
  isLarge: boolean;
};

const DRAWN = {
  post: [{ across: 1, down: -1.57 }],
  field: [{ across: -1.49, down: 1.53 }],
  side: [
    { across: 1.55, down: -1.41 },
    { across: 1.7, down: -1.41 },
    { across: 1.96, down: -1.13 },
  ],
};
const BENDS = [1, 1.5, -1.5, 2, -2, 2.5, -2.5];
const OTHERS = BENDS.flatMap((across) => BENDS.map((down) => ({ across, down })));

/** From 0 to 1 while `ms` goes from `start` to `end`. */
export const evenly = (ms: number, start: number, end: number) =>
  Math.min(1, Math.max(0, (ms - start) / (end - start)));
export const eased = (ms: number, start: number, end: number) => cubicInOut(evenly(ms, start, end));
export function smooth(ms: number, start: number, end: number): number {
  const by = evenly(ms, start, end);
  return by * by * (3 - 2 * by);
}
export const mix = (from: number, to: number, by: number) => from + (to - from) * by;
const bent = (by: number, bend: number) => (bend < 0 ? 1 - (1 - by) ** -bend : by ** bend);

/** Where a tile is after so many ms, and how much of its shrinking is done. */
export function tileAt({ from, to }: Traveller, way: Way, ms: number): Tile & { shrunk: number } {
  const by = smooth(ms, 0, HOME_MS);
  const shrunk = bent(by, -way.size);
  const width = from.width * (to.width / from.width) ** shrunk;
  const height = from.height * (to.height / from.height) ** shrunk;
  // It closes round the eye, or a head at the side of a wide tile would lose its face.
  const middle = mix(from.x + from.width / 2, from.eyeX, Math.min(1, 2 * shrunk));
  const x = mix(middle, to.x + to.width / 2, bent(by, way.across));
  const y = mix(from.y + from.height / 2, to.y + to.height / 2, bent(by, way.down));
  return { x: x - width / 2, y: y - height / 2, width, height, shrunk };
}

const STEP_MS = 20;
const TITLE_MS = 110;
const MOMENTS = Array.from({ length: HOME_MS / STEP_MS - 1 }, (_, at) => (at + 1) * STEP_MS);

/** In px, between two of them. On their seats and at home they are closer. */
const airAt = (ms: number) => 12 * Math.min(1, ms / 100, (HOME_MS + 50 - ms) / 150);
/** Side by side without any air counts as much as a quarter of the smaller one covered. */
const TOUCHING = 0.25;
/** So much more with the author or with her: nobody ever touches them. */
const APART = 4;

/** How much of the smaller one is covered, from 0 to 1, and how little air there is. */
function crowding(one: Tile, other: Tile, air: number): number {
  const across = Math.min(one.x + one.width, other.x + other.width) - Math.max(one.x, other.x);
  const down = Math.min(one.y + one.height, other.y + other.height) - Math.max(one.y, other.y);
  const over = Math.min(across, down);
  if (over <= -air) return 0;
  const near = air && TOUCHING * Math.min(1, 1 + over / air);
  return near + Math.max(0, over) / Math.min(one.width, one.height, other.width, other.height);
}

/** The ways home, one for each. They are the drawn ones as long as nobody passes before somebody or
 * across the title. If not, each takes the one with the most room. Those who come first keep theirs
 * most, so the order must be the same each time. */
export function waysOf(travellers: Traveller[], title: Tile | null): Way[] {
  const drawn = search(travellers, title, false);
  return drawn.sum === 0 ? drawn.ways : search(travellers, title, true).ways;
}

function search(travellers: Traveller[], title: Tile | null, isFree: boolean) {
  type Chosen = { way: Way; tiles: Tile[]; sum: number };
  const chosen: Chosen[] = [];

  /** Null as soon as it is no better than one with `least`. */
  function tryOut(traveller: Traveller, way: Way, least: number): Chosen | null {
    const tiles: Tile[] = [];
    let sum = 0;
    for (const [at, ms] of MOMENTS.entries()) {
      const tile = tileAt(traveller, way, ms);
      if (title && ms >= TITLE_MS) sum += crowding(tile, title, 0);
      for (const [index, other] of travellers.entries()) {
        const there = chosen[index]?.tiles[at];
        if (!there || other === traveller) continue;
        const isSmall = traveller.home === 'side' && other.home === 'side';
        sum += crowding(tile, there, isFree ? airAt(ms) : 0) * (isSmall ? 1 : APART);
      }
      if (sum >= least) return null;
      tiles.push(tile);
    }
    return { way, tiles, sum };
  }

  // The first time round nobody knows yet where those after him go.
  for (let round = 0; round < 2; round += 1) {
    for (const [self, traveller] of travellers.entries()) {
      let least = Infinity;
      for (const bends of [...DRAWN[traveller.home], ...(isFree ? OTHERS : [])]) {
        const way = { ...bends, size: traveller.isLarge ? 1.08 : 1.8 };
        const better = tryOut(traveller, way, least);
        if (!better) continue;
        chosen[self] = better;
        least = better.sum;
      }
    }
  }
  return { ways: chosen.map(({ way }) => way), sum: chosen.reduce((all, { sum }) => all + sum, 0) };
}

/** The author on the phone, where only he goes and carries his title up into its row. `title` is how
 * high it stands, on the table and there, and `table` how high the table does. */
export function rideAt(
  { from, to }: Pick<Traveller, 'from' | 'to'>,
  title: { from: number; to: number },
  table: number,
  ms: number,
): Tile & { shrunk: number; title: number; sheet: number } {
  const shrunk = smooth(ms, 0, 380) ** 0.8;
  const width = from.width * (to.width / from.width) ** shrunk;
  const height = from.height * (to.height / from.height) ** shrunk;
  const at = {
    x: mix(from.x, to.x, smooth(ms, 0, 200)),
    width,
    height,
    shrunk,
    title: mix(title.from, title.to, smooth(ms, 30, HOME_MS)),
  };
  const risen = mix(table, 0, smooth(ms, 80, 360));
  // With two of them he can sit above the other one, and not at his words.
  if (from.y + from.height < table - 1) {
    return { ...at, y: mix(from.y, to.y, smooth(ms, 0, HOME_MS)), sheet: risen };
  }
  // He sits on his words, and slips down beside them at the end. So he never lies over them.
  const above = mix(title.from - table, 10, smooth(ms, 50, 250));
  const y = mix(at.title - above - height, to.y, smooth(ms, 300, HOME_MS));
  // Above his seat the sheet is always ahead of him, so he passes before nobody.
  const least = y < from.y - 2 ? Math.max(0, y - 14) : table;
  return { ...at, y, sheet: Math.min(risen, least) };
}
