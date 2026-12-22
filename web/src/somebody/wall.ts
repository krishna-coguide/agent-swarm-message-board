import type { Rating, Votes } from '../wire';

/** One of those who rated a name. Which one is nobody's business: only the numbers go in here. The
 * wall is drawn on a field of 1180 by 884 whose lower edge cuts off everybody. */
export type Standing = {
  /** The middle of the head, whose radius is 11 times the scale. */
  x: number;
  y: number;
  scale: number;
  /** One of eight heads, by its place alone. */
  shape: number;
  /** Says bad, and turns away. */
  isTurned: boolean;
  /** How far it stands out from the wall. 0 is the wall itself. */
  depth: number;
};

/** What a bird of the crowd does while a sentence is held. */
export type Pose = 'stands' | 'turned' | 'waits';

/** `far` is 1 in the front row. */
type Placed = Standing & { far: number };

type Field = {
  from: number;
  to: number;
  /** How high the front row stands, and how high the last. */
  front: number;
  back: number;
  /** Of a head in the front row. */
  radius: number;
  /** How small it may be in the last while they are few. */
  least: number;
  /** How much shorter the rows can get towards the back once they are many. */
  fray: number;
};

const SHAPES = 8;
const HEAD_RADIUS = 11;
/** From here on nobody is counted any more: it is a hall. */
const MANY = 30;

/** Between 0 and 1, always the same for the same place: nobody moves when the wall is made again. */
function chance(row: number, at: number): number {
  const value = Math.sin(row * 127.1 + at * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

/** Everybody who rated a name, from the back to the front. `left` is where the large bird stands. */
export function crowdOf({ good, bad, badly }: Rating, left: number): Standing[] {
  if (badly) return apart(good, bad, left - 48);
  const behind = goodOf(good, bad).map((one) => ({ ...one, x: one.x + left - 337 }));
  return [...behind, ...badOf(good, bad)].toSorted((one, other) => one.far - other.far);
}

function goodOf(good: number, bad: number): Placed[] {
  if (bad > good) {
    const field = { from: 276, to: 384, front: 650, back: 330, radius: 25, least: 18, fray: 0.4 };
    return hall(good, field, false);
  }
  if (good <= 5) return few(good);
  const isDivided = bad > good / 2;
  if (good < MANY) {
    const [from, radius] = isDivided ? [212, 32] : [172, 38];
    return hall(good, { from, to: 384, front: 650, back: 215, radius, least: 20, fray: 0 }, false);
  }
  const from = bad > 9 ? 196 : bad ? 176 : 60;
  const to = bad > 9 ? 372 : 404;
  return hall(good, { from, to, front: 640, back: 150, radius: 41, least: 20, fray: 0.4 }, false);
}

function badOf(good: number, bad: number): Placed[] {
  if (bad > good) {
    const [from, to] = good ? [26, 190] : [44, 270];
    return hall(bad, { from, to, front: 640, back: 225, radius: 28, least: 19, fray: 0.5 }, true);
  }
  if (bad === 1) {
    return [{ x: 72.35, y: 489.45, scale: 2.9, shape: 1, isTurned: true, depth: 0.3, far: 0 }];
  }
  const isDivided = bad > good / 2;
  const [from, to] = bad > 9 ? [34, 186] : [24, isDivided ? 148 : 116];
  const back = bad >= MANY ? 470 : bad < 4 ? 440 : 360;
  const radius = isDivided ? 24 : bad < 4 ? 27 : 22;
  return hall(bad, { from, to, front: 600, back, radius, least: 20, fray: 0.5 }, true);
}

/** Up to five have a place each, and fewer stand in the middle of these. */
function few(count: number): Placed[] {
  const places = [0, 1, 5, 2, 3].map((shape, at) => ({
    x: 304.45 - at * 24,
    y: 271.85 + at * 92,
    scale: 3.7,
    shape,
    isTurned: false,
    depth: 0.17 + at * 0.075,
    far: at / 9,
  }));
  return places.slice(Math.floor((5 - count) / 2)).slice(0, count);
}

type Row = { far: number; radius: number; count: number };

/** The nearest stand large and dark. More people means further back, never a longer row. */
function hall(count: number, field: Field, isTurned: boolean): Placed[] {
  if (!count) return [];
  const { from, to, front, back } = field;
  const isFew = count < MANY;
  const rows = rowsIn(count, field);
  const last = rows.at(-1)?.far ?? 1;

  // Rows stand close: a head begins at the shoulders before it, or one sees long necks and no people.
  const closest = isTurned || count < 8 ? 2.7 : 3.9;
  const heights = [front];
  for (const [at, row] of rows.entries()) {
    const next = rows[at + 1];
    if (!next) break;
    const step = ((front - back) * (row.far - next.far)) / (1 - last);
    heights.push((heights[at] ?? front) - Math.min(step, row.radius * closest));
  }

  return rows.flatMap(({ far, radius, count: inRow }, row) =>
    Array.from({ length: inRow }, (_, at) => {
      const stir = chance(row, at) - 0.5;
      const line = isFew ? (heights[row] ?? front) : back + (front - back) * far;
      // The good ones begin at the back of the large bird, the bad ones at the edge of the wall.
      const shoulder = isTurned ? to : shoulderAt(line) + radius * 0.2;
      const apart = (shoulder - from - radius * 2.9) / (inRow - 1);
      const step = isFew
        ? Math.min(radius * 2.2, inRow > 1 ? Math.max(radius * 1.5, apart) : 0)
        : radius * 2.05;
      const shift = (row % 2) * radius * (isFew ? 0.5 : 0.9) + stir * radius * 0.4;
      const x = isTurned
        ? from + radius + at * step + shift * 0.6
        : (isFew ? shoulderAt(line) - radius * 0.8 : to - radius) - at * step - shift;
      const y = isFew
        ? line + (chance(row + 2, at + 5) - 0.5) * radius * 1.5
        : line +
          stir * radius * 0.8 +
          ((isTurned ? 0 : to - x) / (to - from)) ** 2 * 34 * (1 - far);
      const nearness = isFew ? ((far - last) / (1 - last || 1)) * 0.8 + 0.2 : far;
      return {
        x,
        y,
        scale: radius / HEAD_RADIUS,
        shape: isFew ? (row * 3 + at * 5) % SHAPES : Math.floor(chance(at, row + 9) * SHAPES),
        isTurned,
        depth: 0.2 + 0.4 * nearness + stir * 0.04,
        far,
      };
    }),
  );
}

/** As few rows as have room for all: the more slowly they get smaller, the more there can be. */
function rowsIn(count: number, field: Field): Row[] {
  for (let shrink = 0.7; ; shrink += 0.005) {
    const rows = rowsWith(shrink, count, field);
    if (rows) return rows;
  }
}

function rowsWith(shrink: number, count: number, field: Field): Row[] | null {
  const isFew = count < MANY;
  const wide = field.to - field.from;
  const rows: Row[] = [];
  let left = count;
  while (left > 0) {
    const far = shrink ** rows.length;
    const radius = field.radius * far;
    if (radius < (isFew ? field.least : 3)) return null;
    const width = isFew
      ? wide - radius * 0.9
      : wide * (1 - (1 - far) * field.fray * (0.75 + 0.5 * chance(rows.length, 3)));
    const room = Math.max(1, Math.floor(width / (radius * (isFew ? 1.75 : 2.05))));
    rows.push({ far, radius, count: Math.min(left, room) });
    left -= room;
  }
  return rows;
}

/** Where the back of the large bird is at this height. */
function shoulderAt(y: number): number {
  return y > 540 ? 300 : y > 300 ? 300 + ((540 - y) / 240) * 84 : 384;
}

/** Nobody stands close to a name that is badly rated, whatever the numbers are: nobody knows which
 * of them are trusted. Everybody is at the far side, the bad ones left, and the wall before the bird
 * is bare. */
function apart(good: number, bad: number, to: number): Standing[] {
  const from = 28;
  const between = good && bad ? 58 : 0;
  let rows = 2;
  const inRow = (count: number) => Math.ceil(count / rows);
  const step = () => (to - from - between) / (inRow(good) + inRow(bad) + (between ? 1 : 0.5));
  while (step() < 33 && rows < 9) rows += 1;
  const width = Math.min(35, step());
  const radius = width / 1.75;

  const group = (count: number, start: number, isTurned: boolean) =>
    Array.from({ length: count }, (_, index) => {
      const row = Math.floor(index / inRow(count));
      const at = index % inRow(count);
      const side = isTurned ? 1 : 0;
      const stir = chance(index, side + 2) - 0.5;
      return {
        x: start + radius + at * width + ((row % 2) * width) / 2,
        y: 707 - (rows - 1 - row) * radius * 2.7 + stir * radius * 0.6,
        scale: radius / HEAD_RADIUS,
        shape: (index * 5 + side * 2) % SHAPES,
        isTurned,
        depth: 0.42 + 0.12 * row,
        far: row,
      };
    });
  return [
    ...group(bad, from, true),
    ...group(good, to - (inRow(good) + 0.5) * width, false),
  ].toSorted((one, other) => one.far - other.far);
}

/** Which of them is the reader: at the outer end of the frontmost row where eye and wing are seen.
 * -1 if nobody stands on that side. */
export function ownPlaceIn(crowd: readonly Standing[], isTurned: boolean): number {
  const side = crowd.map((one, at) => ({ one, at })).filter(({ one }) => one.isTurned === isTurned);
  const largest = Math.max(...side.map(({ one }) => one.scale));
  const seen = side.filter(({ one, at }) => one.scale > largest * 0.45 && isClear(crowd, at));
  const isFurtherOut = (one: Standing, other: Standing) =>
    isTurned ? one.x > other.x : one.x < other.x;
  const [first, ...others] = seen.length ? seen : side;
  if (!first) return -1;
  return others.reduce((best, next) => {
    const larger = next.one.scale / best.one.scale;
    const isBetter = larger > 1.03 || (larger > 0.97 && isFurtherOut(next.one, best.one));
    return isBetter ? next : best;
  }, first).at;
}

/** Whether nobody before it, nor the lower edge, covers its eye or its wing. */
function isClear(crowd: readonly Standing[], at: number): boolean {
  const one = crowd[at];
  if (!one || one.y + 46.5 * one.scale >= 790) return false;
  const before = crowd.slice(at + 1);
  const away = one.isTurned ? -1 : 1;
  // The eye, and the wing from the shoulder down, on the grid of the bird.
  return [
    [3, 19.5],
    [-13, 34],
    [-18, 44],
    [-18, 52],
  ].every(([across = 0, down = 0]) => {
    const x = one.x + across * away * one.scale;
    const y = one.y + (down - 20.5) * one.scale;
    if (y >= 765) return false;
    return !before.some((other) => {
      const u = ((x - other.x) * away) / other.scale;
      const v = (y - other.y) / other.scale;
      return u < 11 && (v > 20 ? u > -21 : v > -14 && u > -11.5);
    });
  });
}

/** The places from the front, those who agree with the name before those who do not. */
export function fromTheFront(crowd: readonly Standing[]): number[] {
  const side = (at: number) => Number(crowd[at]?.isTurned);
  return crowd.map((_, at) => at).toSorted((a, b) => side(a) - side(b) || b - a);
}

/** How the crowd answers a sentence: as many as agreed stand, as many as did not turn away. The
 * places are filled by the numbers alone, and only the reader, at `own`, by her own vote. */
export function answerOf(crowd: readonly Standing[], votes: Votes, own: number): Pose[] {
  const places = crowd.map((_, at) => at);
  const withOwn = (order: number[], isHers: boolean) => {
    const others = order.filter((at) => at !== own);
    return isHers && own >= 0 ? [own, ...others] : others;
  };
  const byLeft = places.toSorted((one, other) => (crowd[one]?.x ?? 0) - (crowd[other]?.x ?? 0));
  const turned = new Set(withOwn(byLeft, votes.mine === 'down').slice(0, votes.down));
  const agree = withOwn(fromTheFront(crowd), votes.mine === 'up').filter((at) => !turned.has(at));
  const stand = new Set(agree.slice(0, votes.up));
  return places.map((at) => (turned.has(at) ? 'turned' : stand.has(at) ? 'stands' : 'waits'));
}
