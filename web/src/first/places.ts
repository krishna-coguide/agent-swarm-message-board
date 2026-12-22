import { birdOf } from '../bird/bird';

/** The tile of a bird and how the bird stands in it. All in pixels of the room. */
export type Place = {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  /** Pixels for one unit of the bird's grid. */
  unit: number;
  /** From the corner of the tile. */
  eyeX: number;
  eyeY: number;
  facing: 'right' | 'left';
};

/** Stands in `names` for a bird that has not come yet. */
export const EXPECTED = '';

/** `free` is how much of the height the table leaves. */
export type Space = { width: number; height: number; free: number; isPhone: boolean };

const GAP = 8;
export const RADIUS = 12;
const TABLE_WIDTH = 640;
/** In a room narrower than this the table takes the whole width. */
export const FULL_TABLE_BELOW = 696;

const reachOf = (name: string) => (name === EXPECTED ? 14.31 : birdOf(name).beak.reach);

const COLUMNS: Record<number, number[]> = {
  3: [1, 1, 1],
  4: [2, 2],
  5: [2, 1, 2],
  6: [2, 2, 2],
  7: [2, 3, 2],
  8: [2, 2, 2, 2],
  9: [3, 2, 2, 2],
  10: [3, 2, 2, 3],
};
const ROWS: Record<number, number[]> = {
  ...COLUMNS,
  1: [1, 1],
  2: [1, 1],
  3: [1, 2],
  9: [3, 3, 3],
};

/** Where up to ten birds stand, in the order of `names`. All of them look at whoever speaks. A
 * bird is as large as its tile allows with its crest in sight: by that one knows who it is. */
export function placesOf(names: string[], space: Space, speaker: string | null): Place[] {
  if (names.length < 3 && !space.isPhone) {
    const place = stackedUnit(space) > halfUnit(space) ? above : beside;
    return names.map((name, index) => place(name, index, space));
  }
  if (space.isPhone) {
    return facingWhoSpeaks(names, rows(names, space).slice(0, names.length), speaker);
  }
  const [upright, lying] = [columns(names, space), rows(names, space)];
  const smallest = (places: Place[]) => Math.min(...places.map(({ unit }) => unit));
  const places = smallest(lying) > smallest(upright) ? lying : upright;
  return facingWhoSpeaks(names, places, speaker);
}

const halfUnit = ({ width, height }: Space) =>
  tenth(Math.min((width / 2 - 24) / 26.2, (height - 294) / 27.3));
const stackedUnit = ({ width, height }: Space) =>
  tenth(Math.min(width / 32, (height - 268) / 52.5));

/** The free height is shared. In a high room they stand on the floor, and it is above them. */
function eyeBeside(space: Space): number {
  const { height } = space;
  const unit = halfUnit(space);
  return Math.round(Math.max(19.77 * unit + (height - 294 - 27.3 * unit) / 2, height - 44 * unit));
}

/** The first two have a half each. Where the beaks meet, 24 pixels stay free on either side. */
function beside(name: string, index: number, space: Space): Place {
  const { width, height } = space;
  const half = width / 2;
  const common = halfUnit(space);
  const unit = Math.min(common, (half - 24) / (reachOf(name) + 4.6));
  const toEye = half - 24 - reachOf(name) * unit;
  return {
    x: index * half,
    y: 0,
    width: half,
    height,
    radius: 0,
    unit,
    eyeX: index === 0 ? toEye : half - toEye,
    eyeY: eyeBeside(space),
    facing: index === 0 ? 'right' : 'left',
  };
}

/** In a narrow, high room the first two stand one above the other. */
function above(name: string, index: number, space: Space): Place {
  const { width, height } = space;
  const unit = stackedUnit(space);
  const edge = Math.round(26.4 * unit + Math.max(0, height - 268 - 52.5 * unit) / 2);
  const toEye = width - 20 - reachOf(name) * unit;
  const isFirst = index === 0;
  return {
    x: 0,
    y: isFirst ? 0 : edge + GAP,
    width,
    height: isFirst ? edge : height - edge - GAP,
    radius: RADIUS,
    unit,
    eyeX: isFirst ? toEye : width - toEye,
    eyeY: isFirst ? edge - 6.6 * unit : 18.6 * unit,
    facing: isFirst ? 'right' : 'left',
  };
}

function columns(names: string[], space: Space): Place[] {
  const { width, height, free } = space;
  const counts = COLUMNS[names.length] ?? [];
  const tileWidth = (width - GAP * (counts.length - 1)) / counts.length;
  const [from, to] = [(width - TABLE_WIDTH) / 2, (width + TABLE_WIDTH) / 2];
  return counts.flatMap((count, column) => {
    const x = column * (tileWidth + GAP);
    const covered = Math.min(x + tileWidth, to) - Math.max(x, from);
    // A column that mostly stands behind the table shares only the height above it.
    const isBehind = (covered > 60 && count < 3) || covered > tileWidth * 0.6;
    const seen = ((isBehind ? free : height) - GAP * (count - 1)) / count;
    const facing = (column + 0.5) / counts.length <= 0.5 ? 'right' : 'left';
    return Array.from({ length: count }, (_, row): Place => {
      const name = names[sum(counts.slice(0, column)) + row] ?? EXPECTED;
      const y = row * (seen + GAP);
      const isLast = row === count - 1;
      const tileHeight = isBehind && isLast ? height - y : seen;
      const { unit, toEye } = fitted(name, tileWidth, seen, WINDOW_FIT);
      const lowest = seen - 7.6 * unit;
      const floor = (isBehind && covered > tileWidth - 1 ? seen : tileHeight) - 44 * unit;
      let eyeY = Math.min(lowest, Math.max(19.4 * unit, floor));
      if (count === 1) {
        // Whoever has a whole column looks from the height of the first two.
        const eye = eyeBeside(space) - (names.length === 3 ? 0 : 60);
        eyeY = Math.max(Math.min(lowest, eye), floor > lowest ? 0 : floor);
      } else if (!isBehind && covered > 0 && count > 2 && isLast) {
        eyeY = Math.max(14.5 * unit, floor);
      }
      return {
        x,
        y,
        width: tileWidth,
        height: tileHeight,
        radius: RADIUS,
        unit,
        eyeX: facing === 'right' ? toEye : tileWidth - toEye,
        eyeY,
        facing,
      };
    });
  });
}

/** The columns turned by a quarter, for the phone and for high, narrow rooms. */
function rows(names: string[], { width, height, free, isPhone }: Space): Place[] {
  const counts = ROWS[names.length] ?? [];
  const seen = (free - GAP * (counts.length - 1)) / counts.length;
  return counts.flatMap((count, row) => {
    const tileWidth = (width - GAP * (count - 1)) / count;
    const y = row * (seen + GAP);
    const isLast = row === counts.length - 1;
    // On the phone the wall ends a little below the upper edge of the table.
    const tileHeight = isLast ? (isPhone ? free + 36 : height) - y : seen;
    return Array.from({ length: count }, (_, column): Place => {
      const name = names[sum(counts.slice(0, row)) + column] ?? EXPECTED;
      const isAlone = count === 1;
      const facing = (isAlone ? row === 0 : (column + 0.5) / count <= 0.5) ? 'right' : 'left';
      const { unit, toEye } = fitted(
        name,
        tileWidth,
        seen,
        isPhone ? (isAlone ? PHONE_ROW_FIT : PHONE_FIT) : WINDOW_FIT,
      );
      const floor = isPhone
        ? 0
        : (isLast && width >= FULL_TABLE_BELOW ? tileHeight : seen) - 44 * unit;
      return {
        x: column * (tileWidth + GAP),
        y,
        width: tileWidth,
        height: tileHeight,
        radius: RADIUS,
        unit,
        eyeX: facing === 'right' ? toEye : tileWidth - toEye,
        eyeY: Math.min(seen - (isPhone ? 7.2 : 7.6) * unit, Math.max(19.4 * unit, floor)),
        facing,
      };
    });
  });
}

const sum = (counts: number[]) => counts.reduce((a, b) => a + b, 0);

type Fit = {
  /** Narrower than this a tile shows less of the head behind the eye. */
  small: number;
  /** Beside the bird, both together. */
  margins: number;
  /** From the tip of the beak to the edge. */
  tip: number;
  smallTip: number;
  /** How far across the tile the eye may stand. */
  middle: number;
};

const WINDOW_FIT: Fit = { small: 300, margins: 16, tip: 16, smallTip: 16, middle: 0.5 };
const PHONE_FIT: Fit = { small: 150, margins: 16, tip: 10, smallTip: 8, middle: 0.52 };
const PHONE_ROW_FIT: Fit = { small: 150, margins: 40, tip: 20, smallTip: 20, middle: 1 };

/** A bird that looks right. */
function fitted(name: string, width: number, height: number, fit: Fit) {
  const isSmall = width < fit.small;
  const reach = reachOf(name);
  const unit = Math.min((width - fit.margins) / (reach + (isSmall ? 9 : 10.8)), height / 26.5);
  // A light nape would be cut off by the edge.
  const nape = name !== EXPECTED && birdOf(name).patch.name === 'nape' ? 1.2 * unit : 0;
  const tip = isSmall ? fit.smallTip : fit.tip;
  return { unit, toEye: Math.min(width * fit.middle, width - tip - reach * unit) - nape };
}

function facingWhoSpeaks(names: string[], places: Place[], speaker: string | null): Place[] {
  const spot = places[names.indexOf(speaker ?? '')];
  if (!spot) return places;
  return places.map((place) => {
    const across = spot.x + spot.width / 2 - place.x - place.width / 2;
    const facing = across > 0 ? 'right' : 'left';
    if (Math.abs(across) < 20 || facing === place.facing) return place;
    return { ...place, facing, eyeX: place.width - place.eyeX };
  });
}

const tenth = (pixels: number) => Math.round(pixels * 10) / 10;
