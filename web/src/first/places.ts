// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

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

export type Space = {
  width: number;
  height: number;
  /** How much of the height the table leaves. */
  free: number;
  isPhone: boolean;
  /** What a sentence on more than one line, or a picture below it, takes of that. */
  more: number;
  /** What the keyboard covers below the room. */
  covered: number;
};

export const GAP = 8;
export const RADIUS = 12;
/** In a room narrower than this the table takes the whole width. */
export const FULL_TABLE_BELOW = 696;

const reachOf = (name: string) => (name === EXPECTED ? 14.31 : birdOf(name).beak.reach);

/** From three on whoever speaks has the large seat, and the others sit in rows, by the order in which
 * they came: 1 is the second one here. Nobody ever changes his row. Whoever comes sits down at the
 * end of one, or a new one begins on top. */
const ROWS = [
  [5, 6, 9],
  [1, 4, 8],
  [2, 3, 7],
];

/** The tiles are measured for a table of this height. A lower one only shows more of the chest, so
 * nobody gets smaller because somebody answers. */
const TABLE_HEIGHT = 248;
/** How far the wall reaches down behind the round corners of the table. */
const TABLE_CORNER = 36;
/** On the phone the bar below the room, which goes while the keyboard is there. */
const TABS_HEIGHT = 62;
/** With less than this above the table whoever speaks is there alone. */
const LEAST_FOR_ALL = 340;

/** Where up to ten birds stand, in the order of `names`: hers first, then as they came. `speakers` is
 * who has spoken, one after the other. */
export function placesOf(names: string[], space: Space, speakers: string[]): Place[] {
  if (names.length > 2) return seated(names, space, seatsOf(names, speakers));
  const isHigh = isStacked(space);
  const place = space.isPhone ? onPhone : isHigh ? above : beside;
  return names.map((name, index) => place(name, index, space));
}

const freeOf = (space: Space) => (space.isPhone ? space.free : space.height - TABLE_HEIGHT);

function largeWidth(space: Space): number {
  const { width } = space;
  const small = Math.round(((freeOf(space) - 2 * GAP) / 3) * 0.94);
  return Math.max(width - 3 * (small + GAP), Math.round(width * 0.44));
}

/** Where the part of the table ends that lies under whoever speaks. Beside it is room for what he
 * lays there. Null where that lies below his sentence. */
export function sideOf(space: Space, count: number): number | null {
  const { width, isPhone } = space;
  if (count < 3 || isPhone || freeOf(space) > width) return null;
  return Math.max(largeWidth(space), width < 800 ? Math.round(width * 0.53) : 0);
}

type Tile = Pick<Place, 'x' | 'y' | 'width' | 'height'>;

/** For each name its seat, 0 is the large one. Whoever has finished takes the seat of whoever begins,
 * and all others stay where they are. */
function seatsOf(names: string[], speakers: string[]): number[] {
  const seats = names.map((_, index) => index);
  for (const speaker of speakers) {
    const [next, last] = [names.indexOf(speaker), seats.indexOf(0)];
    if (next < 0) continue;
    [seats[last], seats[next]] = [seats[next] ?? 0, 0];
  }
  return seats;
}

function seated(names: string[], space: Space, seats: number[]): Place[] {
  const { width, isPhone, covered } = space;
  const free = freeOf(space);
  const isAlone = isPhone && (covered > 0 || free < LEAST_FOR_ALL);
  // In a high room he sits right above his sentence, in a wide one at the left, and the others have
  // the rest.
  const isAbove = isPhone || free > width;
  const more = isAbove ? space.more : 0;
  const top = isAbove ? Math.round(free * 0.511) : 0;
  // Then the others wait above the room.
  const hidden = isAlone ? top + GAP : 0;
  const large = isAbove ? width : largeWidth(space);
  const start = isAbove ? 0 : large + GAP;
  const end = isAbove ? top - GAP : free;

  const rows = ROWS.map((row) => row.filter((seat) => seat < names.length)).filter(
    (row) => row.length > 0,
  );
  const height = (end - GAP * (rows.length - 1)) / rows.length;
  const widthIn = (count: number) => (width - start - GAP * (count - 1)) / count;
  // All of the others have the measure of the narrowest tile.
  const narrowest = widthIn(Math.max(isPhone ? 2 : 1, ...rows.map((row) => row.length)));
  const forHead = narrowest - (isPhone ? 24 : narrowest > 400 ? 80 : 32);

  const places: Place[] = [];
  const sit = (seat: number, tile: Tile, across: number, over: number, seen = tile.height) => {
    const at = seats.indexOf(seat);
    const name = names[at] ?? '';
    const unit = Math.min(
      isAbove ? Infinity : halfUnit(space),
      across / spanOf(name),
      seen / (crestOf(name) + over),
    );
    const isLeft = isAbove && tile.x + tile.width / 2 <= width / 2 + 1;
    const place = whole(name, tile, unit, seat === 0 || isLeft ? 'right' : 'left');
    const isAtTable = seat === 0 || tile.y + tile.height > free - 1;
    places[at] = { ...place, height: tile.height + (isAtTable ? TABLE_CORNER : 0) };
  };
  const air = isPhone ? 12 : !isAbove && width < 800 ? 24 : 40;
  const y = isAlone ? 0 : top;
  const largest = { x: 0, y, width: large, height: free - more - y };
  // His head is never larger than it was before the keyboard came.
  const most = covered > 0 ? (free + covered - TABS_HEIGHT) * 0.489 : Infinity;
  sit(0, largest, large - 2 * air, isPhone ? 9.4 : 10, Math.min(largest.height, most));
  for (const [row, inRow] of rows.entries()) {
    const tileWidth = widthIn(inRow.length);
    for (const [column, seat] of inRow.entries()) {
      const x = start + column * (tileWidth + GAP);
      const tile = { x, y: row * (height + GAP) - hidden, width: tileWidth, height };
      sit(seat, tile, forHead, !isPhone && tileWidth > 400 ? 11 : 10);
    }
  }
  return places;
}

/** How high a crest stands above the eye, raised. */
const CREST_HEIGHT: Partial<Record<string, number>> = {
  'two plumes': 22,
  spike: 20.5,
  plume: 20.5,
};
const CREST_HEIGHT_OTHERS = 18.9;

const crestOf = (name: string) =>
  CREST_HEIGHT[name === EXPECTED ? 'none' : birdOf(name).crest.name] ?? CREST_HEIGHT_OTHERS;

/** From the back of the head to the eye. */
const backOf = (name: string) =>
  name !== EXPECTED && birdOf(name).crest.name === 'helmet' ? 15.8 : 14.6;
/** From the back to the tip of the beak. */
const spanOf = (name: string) => backOf(name) + reachOf(name);

/** The whole head, crest and back too, in the middle of its tile. */
function whole(name: string, tile: Tile, unit: number, facing: Place['facing']): Place {
  const { width, height } = tile;
  const toEye = (width - spanOf(name) * unit) / 2 + backOf(name) * unit;
  const left = height - (crestOf(name) + 7.6) * unit;
  return {
    ...tile,
    radius: RADIUS,
    unit,
    eyeX: facing === 'right' ? toEye : width - toEye,
    eyeY: height - Math.max(8.4 * unit, 0.42 * left + 7.6 * unit),
    facing,
  };
}

/** The first two stand one above the other. */
export const isStacked = (space: Space) => stackedUnit({ ...space, more: 0 }) > halfUnit(space);

const halfUnit = ({ width, height }: Space) =>
  tenth(Math.min((width / 2 - 24) / 26.2, (height - 294) / 27.3));
/** What lies below the sentence makes the table higher, and they stand on it. */
const stackedUnit = ({ width, height, more }: Space) => {
  const unit = Math.min(width / 32, (height - 268 - more) / 52.5);
  return more ? Math.floor(unit * 10) / 10 : tenth(unit);
};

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
  const { width, height, more } = space;
  const unit = stackedUnit(space);
  const edge = Math.round(26.4 * unit + Math.max(0, height - 268 - more - 52.5 * unit) / 2);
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

/** On the phone there is so much of him below his eye: with less the table cuts off an open beak. */
const UNDER_EYE = 8.6;
const raisedOf = (name: string) => Math.max(crestOf(name), 19.3);

/** The first two on the phone, one above the other. */
function onPhone(name: string, index: number, { width, free, more }: Space): Place {
  const seen = (free - more - GAP) / 2;
  const reach = reachOf(name);
  const unit = Math.min((width - 40) / (reach + 10.8), seen / (raisedOf(name) + UNDER_EYE));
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
    eyeY: Math.min(seen - UNDER_EYE * unit, raisedOf(name) * unit),
    facing: isFirst ? 'right' : 'left',
  };
}

/** A light nape would be cut off by the edge. */
const napeOf = (name: string) =>
  name !== EXPECTED && birdOf(name).patch.name === 'nape' ? 1.2 : 0;

/** Where the pupils go, in units of the grid: to the eye of whoever is seen. He himself looks at her,
 * and she at whoever had the word before her. */
export function looksOf(
  names: string[],
  places: Place[],
  who: string,
  before: string | undefined,
): [number, number][] {
  const eyes = places.map((place) => ({
    x: place.x + place.eyeX,
    y: place.y + place.eyeY,
    sign: place.facing === 'right' ? 1 : -1,
  }));
  const [spot, last] = [eyes[names.indexOf(who)], eyes[names.indexOf(before ?? '')]];
  return eyes.map((eye): [number, number] => {
    const inFront = eyes.find((other) => (other.x - eye.x) * eye.sign > 0);
    const seen = (eye !== spot ? spot : eye === eyes[0] ? (last ?? inFront) : eyes[0]) ?? eye;
    const [across, down] = [seen.x - eye.x, seen.y - eye.y];
    const far = Math.hypot(across, down) || 1;
    return [(0.95 * across * eye.sign) / far - 0.3, (0.95 * down) / far];
  });
}

const tenth = (pixels: number) => Math.round(pixels * 10) / 10;

/** What lies on the table, in pixels of the room: its sides, and half its height. */
export type Thing = { left: number; right: number; middle: number };

/** Where a pupil goes that looks at it: from the middle of the white, and never out over it. It rests
 * 0.4 in front of that. */
export function lookAt(place: Place, thing: Thing, isPhone: boolean): [number, number] {
  const inside = isPhone ? 30 : 40;
  const [x, y] = [place.x + place.eyeX, place.y + place.eyeY];
  const nearest = Math.max(thing.left + inside, Math.min(thing.right - inside, x));
  const [across, down] = [nearest - x, thing.middle - y];
  const far = Math.hypot(across, down) || 1;
  const sign = place.facing === 'right' ? 1 : -1;
  return [(0.95 * across * sign) / far - 0.4, (0.95 * down) / far];
}
