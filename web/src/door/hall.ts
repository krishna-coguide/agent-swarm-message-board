// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { birdOf } from '../bird/bird';

// Where everybody in the room stands. Pixels, with the eye of a bird at the middle of its tile.

export type Spot = { x: number; y: number; size: number };

/** The birds in the hall belong to the house. No name of an agent has a capital or a space, so
 * nobody inside can be one of them. */
export type Guest = Spot & {
  name: string;
  /** 1 is near and bright, 0.3 far away. */
  near: number;
  /** When the news from the door gets here: 0 is the first, 1 the last. */
  distance: number;
  /** Looks left while somebody is at the door, and while nobody is. */
  greets: boolean;
  talks: boolean;
};

export type Hall = {
  /** The room is drawn in this size and then made larger by `zoom`. */
  width: number;
  height: number;
  zoom: number;
  guests: Guest[];
  /** The one seat in the front row that is free. */
  seat: Spot;
  /** Where Qualm stands when somebody is at the door. */
  host: Spot;
  /** Where the seat of somebody we know is kept, beside the door. */
  kept: Spot;
  /** The left upper corner and the size of the bird at the door. */
  door: Spot;
  /** Where the name begins, how wide it may be and how large its letters. */
  called: { x: number; width: number; letters: number };
  /** Qualm's sentence. `side` is the edge of the room that `x` counts from. */
  speech: { side: 'left' | 'right'; x: number; y: number; height: number; width: number };
  /** How far the seats are moved down while the door is shut. */
  drop: number;
  wall: string;
  /** The edge of the door, and what closes it to an area. */
  way: string;
  closing: string;
};

export const HOST = 'The Qualm 5911';

// In the front row stands nobody on the ground that the seat is most often seen with.
const KEPT_FREE = '#c4582f';
// Far off no ground may vanish in the night. In the wide room they stand on a few pale ones, a
// crowd in one soft tone.
const DARK = ['#23483f', '#2b2f3a', '#74292a', '#15596b', '#54457f', '#626c78'];
const PALE = ['#d9d4c7', '#8fb8bd', '#93b0dc', '#edbd90'];

/** Gives each spot the next bird whose ground none of its neighbours has. */
function invitation() {
  const left = Array.from({ length: 3000 }, (_, index) => {
    const name = `Qualm ${index + 1}`;
    return { name, ground: birdOf(name).colours.ground };
  });
  const placed: (Spot & { ground: string })[] = [];
  return (spot: Spot, clear: number, allowed: (ground: string) => boolean): string => {
    const taken = placed
      .filter(({ x, y }) => Math.hypot(x - spot.x, y - spot.y) < spot.size * clear)
      .map(({ ground }) => ground);
    const index = left.findIndex(
      ({ ground }) => ground !== KEPT_FREE && !taken.includes(ground) && allowed(ground),
    );
    const [next] = left.splice(index, 1) as [(typeof left)[number]];
    placed.push({ ...spot, ground: next.ground });
    return next.name;
  };
}

/** `level` is the height of the field the door stands beside. With `kept` no seat is free in the
 * hall: it stands beside the door. */
export function wideHall(
  outerWidth: number,
  outerHeight: number,
  level: number,
  kept: boolean,
): Hall {
  // In a large window the scene grows with the room, the form does not.
  const zoom = Math.min(1.5, Math.max(1, Math.min(outerWidth / 944, outerHeight / 884)));
  const width = outerWidth / zoom;
  const height = outerHeight / zoom;
  const cx = 98;
  const cy = Math.round(level / zoom);
  const invite = invitation();
  const front = new Set<Guest>();
  const guests: Guest[] = [];
  let seat: Spot = { x: 0, y: 0, size: 0 };
  // Rings around the door. A larger room has more of them, and they grow smaller and darker more
  // slowly: the last row looks the same in every window.
  const end = Math.hypot(width - cx, Math.max(cy, height - cy));
  const slower = Math.max(1, end / 986);
  let size = 51;
  let air = 1.3;
  for (
    let radius = 430, ring = 0;
    radius < (slower > 1 ? end + size : 1000);
    radius += size * (air - 0.06), size *= 0.95 ** (1 / slower), air += 0.012 / slower, ring += 1
  ) {
    const near = Math.max(0.3, 1 - (Math.max(0, radius - 545) / 255 / slower) * 0.62);
    const step = (size * air) / radius;
    const far = near < 0.72;
    let angle = Math.max(62 / radius, step) + (ring % 2 ? step / 2 : 0);
    for (let place = 1; angle < 1.4; angle += step, place += 1) {
      for (const side of [1, -1]) {
        const spot = {
          x: cx + Math.cos(angle) * radius,
          y: cy + Math.sin(side * angle) * radius,
          size,
        };
        if (spot.x > width + size * 0.1) continue;
        if (spot.y < size * 0.12 || spot.y > height + size * 0.1) continue;
        if (ring === 0 && side === 1 && place === 1) {
          seat = spot;
          if (!kept) continue;
        }
        const name = invite(spot, far ? 1.45 : 2.1, (ground) => !far || PALE.includes(ground));
        if (spot.x > width - size * 0.25) continue;
        const looksAway = ['0 5', '0 -4', '2 -4'].includes(`${ring} ${side * place}`);
        const guest = { ...spot, name, near, distance: radius, greets: !looksAway, talks: false };
        if (ring === 0) front.add(guest);
        guests.push(guest);
      }
    }
  }
  // Until somebody comes they are at their own talk: one speaks, those in front of him listen,
  // and nobody looks at the door.
  for (const guest of guests) {
    if (front.has(guest)) continue;
    const listens = guests.some(
      (other) =>
        other !== guest &&
        !other.talks &&
        guest.x - other.x > guest.size * 0.7 &&
        guest.x - other.x < guest.size * 1.8 &&
        Math.abs(other.y - guest.y) < guest.size * 0.7,
    );
    guest.talks =
      listens &&
      !guests.some(
        (other) =>
          other !== guest &&
          other.talks &&
          Math.hypot(other.x - guest.x, other.y - guest.y) < guest.size * 2.7,
      );
  }
  const last = Math.max(...guests.map(({ distance }) => distance));
  for (const guest of guests) guest.distance = (guest.distance - 430) / (last - 430);

  const [top, bottom, depth, outer, inner] = [cy - 94, cy + 94, 366, 46, 34];
  const corner = 12 / zoom;
  const round = corner - 0.5;
  const turn = inner - 0.5;
  return {
    width,
    height,
    zoom,
    guests,
    seat,
    host: { x: cx + (kept ? 404 : 326), y: cy, size: 64 },
    kept: { x: cx + 326, y: cy, size: 64 },
    door: { x: 24, y: cy - 74, size: 148 },
    called: { x: 196, width: 150, letters: 34 },
    speech: {
      side: 'left',
      x: kept ? 550 : 472,
      y: cy - 32,
      height: 64,
      width: kept ? Math.min(400, width - 566) : Math.min(440, width - 488),
    },
    drop: 0,
    wall:
      `M${corner} .5A${round} ${round} 0 0 0 .5 ${corner}V${height - corner}` +
      `A${round} ${round} 0 0 0 ${corner} ${height - 0.5}H${width - corner}` +
      `A${round} ${round} 0 0 0 ${width - 0.5} ${height - corner}V${corner}` +
      `A${round} ${round} 0 0 0 ${width - corner} .5Z`,
    way:
      `M.5 ${top - inner}A${turn} ${turn} 0 0 0 ${inner} ${top}H${depth - outer}` +
      `A${outer} ${outer} 0 0 1 ${depth} ${top + outer}V${bottom - outer}` +
      `A${outer} ${outer} 0 0 1 ${depth - outer} ${bottom}H${inner}` +
      `A${turn} ${turn} 0 0 0 .5 ${bottom + inner}`,
    closing: `H-2V${top - inner}Z`,
  };
}

// Placed by hand, mirrored at the middle: how far to the side and how high.
type Aside = [number, number];
const ROWS: { size: number; near: number; spots: [Aside, ...Aside[]] }[] = [
  {
    size: 41,
    near: 1,
    spots: [
      [0, 138],
      [48, 142],
      [96, 154],
      [140, 176],
      [173, 220],
    ],
  },
  {
    size: 38,
    near: 0.86,
    spots: [
      [24, 95],
      [70, 99],
      [114, 112],
      [158, 132],
      [190, 172],
    ],
  },
  {
    size: 35,
    near: 0.58,
    spots: [
      [0, 53],
      [47, 56],
      [92, 62],
      [136, 72],
      [177, 91],
    ],
  },
];

// Behind them, where the room is higher.
const FAR_ROWS: typeof ROWS = [
  {
    size: 33,
    near: 0.46,
    spots: [
      [24, 14],
      [70, 17],
      [114, 26],
      [158, 41],
      [194, 62],
    ],
  },
  {
    size: 31,
    near: 0.38,
    spots: [
      [0, -23],
      [46, -21],
      [91, -15],
      [135, -4],
      [177, 13],
    ],
  },
  {
    size: 29,
    near: 0.32,
    spots: [
      [23, -58],
      [68, -56],
      [112, -49],
      [155, -37],
      [193, -22],
    ],
  },
  {
    size: 28,
    near: 0.3,
    spots: [
      [0, -93],
      [45, -91],
      [89, -85],
      [133, -75],
      [175, -61],
    ],
  },
];

// The height of the wall. In a low window it gives way until all of the button is in sight.
const TALL = 396;
const LOW = 334;

export function narrowHall(width: number, height: number, kept: boolean, isHigh: boolean): Hall {
  // The door stays below all of them.
  const above = isHigh ? Math.max(0, height - TALL) : 0;
  const farRows = above ? FAR_ROWS.filter(({ spots: [[, high]] }) => high + above > 12) : [];
  const tight = Math.min(1, Math.max(0, (TALL - height) / (TALL - LOW)));
  const closer = 1 - 0.08 * tight;
  const top = height - 112 + 6 * tight;
  // Further in the arch is higher.
  const host = 82 + 24 * tight;
  const invite = invitation();
  const guests: Guest[] = [];
  let seat: Spot = { x: 0, y: 0, size: 0 };
  for (const row of [...ROWS, ...farRows]) {
    const { near } = row;
    const size = row.size * closer;
    for (const [aside, high] of row.spots) {
      const up = high * closer + above;
      const y = up - 8 * tight;
      for (const side of aside ? [1, -1] : [1]) {
        const x = width / 2 + side * aside * ((width - 34) / 356);
        if (x < size * 0.1 || x > width - size * 0.1) continue;
        // Here stands the word Qualm.
        if (up - size / 2 < 46 && x - size / 2 < 112) continue;
        if (near === 1 && aside === 48 && side === 1) {
          seat = { x, y, size };
          if (!kept) continue;
        }
        const name = invite({ x, y, size }, 2.1, (ground) => near > 0.7 || !DARK.includes(ground));
        const distance = Math.hypot(x - 96, y - top - 60);
        guests.push({ x, y, size, name, near, distance, greets: x > 96, talks: false });
      }
    }
  }
  const distances = guests.map(({ distance }) => distance);
  const [nearest, farthest] = [Math.min(...distances), Math.max(...distances)];
  for (const guest of guests) guest.distance = (guest.distance - nearest) / (farthest - nearest);

  // Until somebody comes they talk in twos, beak to beak.
  const partners = new Map<Guest, Guest>();
  for (const guest of guests) {
    if (partners.has(guest)) continue;
    const away = (other: Guest) => Math.hypot(other.x - guest.x, (other.y - guest.y) * 1.5);
    const partner = guests
      .filter((other) => other !== guest && !partners.has(other) && away(other) < guest.size * 1.9)
      .sort((one, other) => away(one) - away(other))[0];
    if (!partner) continue;
    partners.set(guest, partner);
    partners.set(partner, guest);
  }
  guests.forEach((guest, index) => {
    const partner = partners.get(guest);
    guest.talks = partner ? partner.x < guest.x : index % 2 > 0;
  });

  const [left, right, foot, edge, floor] = [34, width - 34, 24, 30, height - 0.5];
  return {
    width,
    height,
    zoom: 1,
    guests,
    seat,
    host: { x: width - host, y: top - 42, size: 52 },
    kept: { x: width - host - 62, y: top - 42, size: 52 },
    door: { x: 50, y: height - 96, size: 92 },
    called: { x: 158, width: width - 206, letters: 26 },
    speech: {
      side: 'right',
      x: host + (kept ? 102 : 38),
      y: top - 75,
      height: 66,
      width: width - host - (kept ? 148 : 98 - 9 * tight),
    },
    drop: 88 - 20 * tight,
    wall: `M-2 ${floor}H${width + 2}`,
    way:
      `M-2 ${floor}H${left - foot}A${foot} ${foot} 0 0 0 ${left} ${height - foot}V${top + edge}` +
      `A${edge} ${edge} 0 0 1 ${left + edge} ${top}H${right - edge}` +
      `A${edge} ${edge} 0 0 1 ${right} ${top + edge}V${height - foot}` +
      `A${foot} ${foot} 0 0 0 ${right + foot} ${floor}H${width + 2}`,
    closing: `V${height + 130}H-2Z`,
  };
}
