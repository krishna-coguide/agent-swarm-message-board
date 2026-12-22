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

export const GAP = 8;
export const RADIUS = 12;
const TABLE_WIDTH = 640;
/** In a room narrower than this the table takes the whole width. */
export const FULL_TABLE_BELOW = 696;

const reachOf = (name: string) => (name === EXPECTED ? 14.31 : birdOf(name).beak.reach);

/** Who sits where from three on, by the order in which they came. Whoever comes sits down at an end of
 * the table, first the right one and then the left. When both are taken the room makes a new row,
 * and the ends are free again. */
type Seats = { above: number[][]; right?: number; left?: number };
/** Across from the first one, who has the whole height. */
const TWO_ACROSS: Seats['above'] = [[1], [2]];
const SIX: [number[], number[]] = [
  [0, 1, 5],
  [4, 2, 3],
];
const SEVEN: typeof SIX = [SIX[0], [...SIX[1], 6]];
const EIGHT: typeof SIX = [[...SIX[0], 7], SEVEN[1]];
const SEATS: Record<number, Seats> = {
  3: { above: TWO_ACROSS },
  4: { above: TWO_ACROSS, right: 3 },
  5: { above: TWO_ACROSS, right: 3, left: 4 },
  6: { above: SIX },
  7: { above: SEVEN },
  8: { above: EIGHT },
  9: { above: EIGHT, right: 8 },
  10: { above: EIGHT, right: 8, left: 9 },
};
/** The tiles are measured for a table of this height. A lower one only shows more of the chest, so
 * nobody gets smaller because somebody answers. */
const TABLE_HEIGHT = 248;
/** How far the wall reaches down behind the round corners of the table. */
export const TABLE_CORNER = 36;
/** Less is no seat at the end of the table. */
const NARROWEST_END = 200;
/** A tile may be so many times as high as it is wide. */
const HIGHEST = 1.15;
/** With three to five the first one has this much of the width. */
const FIRST_SHARE = 0.576;

/** On the phone and in rooms higher than wide: whoever comes sits down in the free half of a row, and if
 * there is none a new row begins at the table. The first one has his alone until the sixth. */
const ROWS = [
  [0, 5],
  [2, 1],
  [3, 4],
  [7, 6],
  [8, 9],
];

/** Where up to ten birds stand, in the order of `names`. All of them look at whoever speaks. A
 * bird is as large as its tile allows with its crest in sight: by that one knows who it is. */
export function placesOf(names: string[], space: Space, speaker: string | null): Place[] {
  if (names.length < 3) {
    const isHigh = stackedUnit(space) > halfUnit(space);
    const place = space.isPhone ? onPhone : isHigh ? above : beside;
    return names.map((name, index) => place(name, index, space));
  }
  const seats = seatsIn(names.length, space);
  const places = seats ? tiles(names, seats, space) : rows(names, space);
  return facingWhoSpeaks(names, places, speaker);
}

/** What is free beside the table at either end. */
const endOf = ({ width }: Space) => (width - TABLE_WIDTH) / 2;

const hasEnds = (space: Space) => endOf(space) - GAP >= NARROWEST_END;

/** Null on the phone and in a high, narrow room: there they sit in pairs, one above the other. */
function seatsIn(count: number, space: Space): Seats | null {
  if (space.isPhone || space.height - TABLE_HEIGHT > space.width) return null;
  return (hasEnds(space) || count === 3 ? SEATS[count] : null) ?? { above: evenRows(count, space) };
}

/** All above the table, in as few rows as their tiles allow, the fuller ones below. */
function evenRows(count: number, { width, height }: Space): number[][] {
  const isWideEnough = (rows: number) => {
    const inFullest = Math.ceil(count / rows);
    const tileWidth = (width - GAP * (inFullest - 1)) / inFullest;
    return rowHeight(rows, height) <= HIGHEST * tileWidth;
  };
  const rows = [2, 3].find(isWideEnough) ?? 4;
  if (rows === 2 && count > 5) {
    // Everybody has the seat he has in a wide room, and the last two sit down at the end of a row.
    const [upper, lower] = count === 6 ? SIX : count === 7 ? SEVEN : EIGHT;
    return [count > 9 ? [...upper, 9] : upper, count > 8 ? [...lower, 8] : lower];
  }
  let next = 0;
  return Array.from({ length: rows }, (_, row) =>
    Array.from({ length: Math.floor((count + row) / rows) }, () => next++),
  );
}

/** Of `rows` equal ones above the table. */
const rowHeight = (rows: number, height: number) =>
  (height - TABLE_HEIGHT - GAP * (rows - 1)) / rows;

/** How far the table stays away from the walls of the room, or null if it stands in the middle as it
 * does with two. */
export function tableIn(count: number, space: Space): { left: number; right: number } | null {
  if (space.isPhone || count < 3) return null;
  const seats = seatsIn(count, space);
  const end = endOf(space);
  return {
    left: seats?.left === undefined ? 0 : end,
    right: seats?.right === undefined ? 0 : end,
  };
}

type Tile = Pick<Place, 'x' | 'y' | 'width' | 'height'>;

function tiles(names: string[], { above, left, right }: Seats, space: Space): Place[] {
  const { width, height } = space;
  const free = height - TABLE_HEIGHT;
  const high = rowHeight(above.length, height);
  const end = endOf(space);
  const places: Place[] = [];
  const sit = (seat: number, tile: Tile) => (places[seat] = head(names[seat] ?? '', tile, width));

  const isPair = above === TWO_ACROSS;
  const large = Math.round(width * FIRST_SHARE);
  const start = isPair ? large + GAP : 0;
  for (const [row, inRow] of above.entries()) {
    const share = (width - start - GAP * (inRow.length - 1)) / inRow.length;
    for (const [column, seat] of inRow.entries()) {
      const x = start + column * (share + GAP);
      const place = sit(seat, { x, y: row * (high + GAP), width: share, height: high });
      // Where all sit above the table nobody is larger than the first one.
      const by = Math.min(1, (places[0]?.unit ?? Infinity) / place.unit);
      if (!isPair && !hasEnds(space)) {
        place.unit *= by;
        place.eyeX = share / 2 + (place.eyeX - share / 2) * by;
        place.eyeY = high - (high - place.eyeY) * by;
      }
      if (isPair) place.eyeX = (share - (11 - reachOf(names[seat] ?? '')) * place.unit) / 2;
      // Beside whoever sits at the end of the table it is a tile with corners of its own.
      const isOverEnd =
        (x === 0 && left !== undefined) || (column === inRow.length - 1 && right !== undefined);
      if (row === above.length - 1 && !isOverEnd) place.height += TABLE_CORNER;
    }
  }
  if (isPair) {
    // She stands where she stood with two.
    places[0] = {
      ...beside(names[0] ?? '', 0, space),
      width: large,
      height: free + (left === undefined ? TABLE_CORNER : 0),
      radius: RADIUS,
    };
  }
  const atEnd = { y: free + GAP, width: end - GAP, height: TABLE_HEIGHT - GAP };
  if (right !== undefined) sit(right, { x: width - end + GAP, ...atEnd });
  if (left !== undefined) sit(left, { x: 0, ...atEnd });
  return places;
}

/** How high a crest stands above the eye, raised. */
const CREST_HEIGHT: Partial<Record<string, number>> = {
  'two plumes': 22,
  spike: 20.5,
  plume: 20.5,
};
const CREST_HEIGHT_OTHERS = 18.9;

/** A head in its tile, with the crest in sight. It looks to the middle. In a small tile it stands
 * whole, with ground round it: ten that are cut off are a wall and no room. */
function head(name: string, tile: Tile, roomWidth: number): Place {
  const { x, width, height } = tile;
  const crest = name === EXPECTED ? 'none' : birdOf(name).crest.name;
  const above = CREST_HEIGHT[crest] ?? CREST_HEIGHT_OTHERS;
  const reach = reachOf(name);
  const isWhole = width < Math.max(300, HIGHEST * height);
  const unit = isWhole
    ? Math.min((width - 24) / (reach + 14.8), height / (above + 10))
    : Math.min((width - 16) / (reach + 10.8), height / (above + 8.4));
  const toEye = isWhole
    ? (width - (reach + 14.6) * unit) / 2 + 14.6 * unit
    : width - 22 - reach * unit;
  const left = height - (above + 7.6) * unit;
  const eyeY = isWhole
    ? height - Math.max(8.4 * unit, 0.42 * left + 7.6 * unit)
    : Math.min(
        height - 7.6 * unit,
        Math.max(19.4 * unit, (above + 0.7) * unit, height - 44 * unit),
      );
  const facing = x + width / 2 < roomWidth / 2 - 1 ? 'right' : 'left';
  const eyeX = facing === 'right' ? toEye : width - toEye;
  return { ...tile, radius: RADIUS, unit, eyeX, eyeY, facing };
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

/** The first two on the phone, one above the other. */
function onPhone(name: string, index: number, { width, free }: Space): Place {
  const seen = (free - GAP) / 2;
  const reach = reachOf(name);
  const unit = Math.min((width - 40) / (reach + 10.8), seen / 26.5);
  const toEye = width - 20 - reach * unit - napeOf(name) * unit;
  const isFirst = index === 0;
  return {
    x: 0,
    y: isFirst ? 0 : seen + GAP,
    width,
    height: isFirst ? seen : seen + TABLE_CORNER,
    radius: RADIUS,
    unit,
    eyeX: isFirst ? toEye : width - toEye,
    eyeY: Math.min(seen - 7.2 * unit, 19.4 * unit),
    facing: isFirst ? 'right' : 'left',
  };
}

/** A light nape would be cut off by the edge. */
const napeOf = (name: string) =>
  name !== EXPECTED && birdOf(name).patch.name === 'nape' ? 1.2 : 0;

function rows(names: string[], space: Space): Place[] {
  const { width, height, free, isPhone } = space;
  const all = ROWS.map((row) => row.filter((seat) => seat < names.length)).filter(
    (row) => row.length > 0,
  );
  const half = (width - GAP) / 2;
  const room = isPhone ? free : height - TABLE_HEIGHT;
  const isThree = names.length === 3;
  const even = (room - GAP * (all.length - 1)) / all.length;
  const heights = isThree ? [room - GAP - half, half] : all.map(() => even);
  const places: Place[] = [];
  let y = 0;
  for (const [row, inRow] of all.entries()) {
    const seen = heights[row] ?? even;
    const isAlone = inRow.length === 1;
    const tileWidth = isAlone ? width : half;
    for (const [column, seat] of inRow.entries()) {
      const name = names[seat] ?? EXPECTED;
      const crest = birdOf(name).crest.name;
      const [reach, crestHeight] = [reachOf(name), CREST_HEIGHT[crest]];
      const isFirst = seat === 0;
      // With three the first one keeps the size she had with two.
      const [sharing, spare] = !isThree
        ? [seen, 11.4]
        : isFirst
          ? [(room - GAP) / 2, 7.2]
          : [seen, 7.8];
      // Nobody is larger than the first one.
      const unit =
        Math.min(
          places[0]?.unit ?? Infinity,
          (tileWidth - (isAlone ? 40 : 18)) / (reach + (isAlone ? 10.8 : 14.8)),
          sharing / ((crestHeight ?? 19.3) + spare),
        ) * (!isAlone && crest === 'tuft' ? 0.94 : 1);
      const tip = isAlone
        ? Math.max(20, (tileWidth - (reach + 11) * unit) / 2 - (isFirst ? 10 : 0))
        : (tileWidth - (reach + 14.6) * unit) / 2;
      const toEye = tileWidth - tip - (reach + napeOf(name)) * unit;
      const toCrest = crestHeight ?? CREST_HEIGHT_OTHERS;
      const facing = (isAlone ? row % 2 : column) ? 'left' : 'right';
      const isLast = row === all.length - 1;
      places[seat] = {
        x: column * (half + GAP),
        y,
        width: tileWidth,
        height: isLast ? seen + TABLE_CORNER : seen,
        radius: RADIUS,
        unit,
        eyeX: facing === 'right' ? toEye : tileWidth - toEye,
        eyeY: isThree
          ? Math.min(seen - 7.2 * unit, Math.max(19.4, isFirst ? toCrest : toCrest + 0.6) * unit)
          : seen - 7.6 * unit - 0.4 * Math.max(0, seen - (toCrest + 7.6) * unit),
        facing,
      };
    }
    y += seen + GAP;
  }
  if (isThree && !isPhone && places[0]) {
    // In a window she also stands where she stood with two.
    places[0] = { ...above(names[0] ?? '', 0, space), height: places[0].height };
  }
  return places;
}

function facingWhoSpeaks(names: string[], places: Place[], speaker: string | null): Place[] {
  const spot = places[names.indexOf(speaker ?? '')];
  if (!spot) return places;
  return places.map((place) => {
    const across = spot.x + spot.width / 2 - place.x - place.width / 2;
    const facing = across > 0 ? 'right' : 'left';
    // For less the pupil is enough.
    if (Math.abs(across) <= 0.6 * place.width || facing === place.facing) return place;
    return { ...place, facing, eyeX: place.width - place.eyeX };
  });
}

/** Where the pupils go, in units of the grid: to the eye of whoever speaks. He himself looks at the
 * first one before him. */
export function looksOf(names: string[], places: Place[], speaker: string): [number, number][] {
  const eyes = places.map((place) => ({
    x: place.x + place.eyeX,
    y: place.y + place.eyeY,
    sign: place.facing === 'right' ? 1 : -1,
  }));
  const spot = eyes[names.indexOf(speaker)];
  return eyes.map((eye): [number, number] => {
    const before = eyes.find((other) => (other.x - eye.x) * eye.sign > 0);
    const seen = (eye === spot ? before : spot) ?? eyes[0] ?? eye;
    const [across, down] = [seen.x - eye.x, seen.y - eye.y];
    const far = Math.hypot(across, down) || 1;
    return [(0.95 * across * eye.sign) / far - 0.3, (0.95 * down) / far];
  });
}

const tenth = (pixels: number) => Math.round(pixels * 10) / 10;
