import { expect, test } from '@playwright/test';
import { placesOf } from '../../src/first/places';

const TEN = [
  ...['dana', 'heron', 'moss', 'kestrel-care', 'pip'],
  ...['wren-2', 'amber', 'otter-3', 'vole', 'tern-lead'],
];
const TABLE_WIDTH = 640;
const room = (width: number, height: number, table = 172) => ({
  width,
  height,
  free: height - table,
  isPhone: false,
});

test('two birds are as large as the window lets them be', () => {
  const sizes = [
    { width: 1180, height: 884, unit: 21.6, eyes: [427, 427] },
    { width: 764, height: 752, unit: 13.7, eyes: [313, 313] },
    { width: 1020, height: 704, unit: 15, eyes: [297, 297] },
    { width: 1660, height: 1064, unit: 28.2, eyes: [558, 558] },
    // High and narrow: one above the other.
    { width: 764, height: 1350, unit: 20.6, eyes: [408, 935] },
    { width: 540, height: 884, unit: 11.7, eyes: [233, 536] },
  ];
  for (const { width, height, unit, eyes } of sizes) {
    // They stay as they are while the table grows.
    for (const table of [172, 200, 248]) {
      const places = placesOf(TEN.slice(0, 2), room(width, height, table), null);
      const found = {
        units: places.map((place) => place.unit),
        eyes: places.map(({ y, eyeY }) => Math.round(y + eyeY)),
      };
      expect(found, `${width} by ${height}`).toEqual({ units: [unit, unit], eyes });
    }
  }
});

test('whoever has a column to himself looks from where he did with two', () => {
  const eyes = (count: number) =>
    placesOf(TEN.slice(0, count), room(1180, 884), null)
      .filter(({ height }) => height === 884)
      .map(({ eyeY }) => Math.round(eyeY));
  expect(eyes(3)).toEqual([427, 427, 427]);
  // The table stands before the one in the middle.
  expect(eyes(5)).toEqual([367]);
});

test('up to ten share the room, and nobody stands in the place of another', () => {
  const rooms = [room(1180, 884), room(764, 752, 248), { ...room(390, 782), isPhone: true }];
  for (const space of rooms) {
    for (let count = 1; count <= TEN.length; count += 1) {
      const places = placesOf(TEN.slice(0, count), space, null);
      expect(places).toHaveLength(count);
      for (const [index, place] of places.entries()) {
        const { x, y, width, height, eyeX, eyeY } = place;
        const said = `${TEN[index]} of ${count} in ${space.width}`;
        expect(x >= 0 && x + width <= space.width + 0.01, said).toBe(true);
        expect(y >= 0, said).toBe(true);
        const isBehindTable =
          y + eyeY > space.free && Math.abs(x + eyeX - space.width / 2) < TABLE_WIDTH / 2;
        expect(isBehindTable, `${said}: the eye behind the table`).toBe(false);
        expect(eyeX > 0 && eyeX < width && eyeY > 0 && eyeY < height, said).toBe(true);
        const covers = places.some(
          (other) =>
            other !== place &&
            Math.min(x + width, other.x + other.width) - Math.max(x, other.x) > 0.01 &&
            Math.min(y + height, other.y + other.height) - Math.max(y, other.y) > 0.01,
        );
        expect(covers, said).toBe(false);
      }
    }
  }
});

test('everybody looks at whoever speaks', () => {
  const facing = (speaker: string | null) =>
    placesOf(TEN, room(1180, 884, 248), speaker)
      .map((place) => (place.facing === 'right' ? '>' : '<'))
      .join('');
  // Three on the left, two and two in the middle, three on the right.
  expect(facing(null)).toBe('>>>>><<<<<');
  expect(facing('vole')).toBe('>>>>>>><<<');
  expect(facing('heron')).toBe('>>><<<<<<<');
});
