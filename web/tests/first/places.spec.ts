// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { type Place, placesOf } from '../../src/first/places';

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
  more: 0,
  covered: 0,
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
      const places = placesOf(TEN.slice(0, 2), room(width, height, table), []);
      const found = {
        units: places.map((place) => place.unit),
        eyes: places.map(({ y, eyeY }) => Math.round(y + eyeY)),
      };
      expect(found, `${width} by ${height}`).toEqual({ units: [unit, unit], eyes });
    }
  }
});

test('whoever speaks has the large seat, and only two change', () => {
  for (const space of [
    room(1180, 884, 248),
    room(560, 1164, 248),
    { ...room(390, 782, 191), isPhone: true },
  ]) {
    const [large] = placesOf(TEN.slice(0, 3), space, []);
    const seat = ({ x, y, width, height }: Place) => [x, y, width, height];
    for (let count = 3; count <= TEN.length; count += 1) {
      const silent = placesOf(TEN.slice(0, count), space, []);
      const spoken = placesOf(TEN.slice(0, count), space, ['moss']);
      const others = silent.map((_, index) => index).filter((index) => index !== 0 && index !== 2);
      expect(seat(silent[0] as Place), `${count}`).toEqual(seat(large as Place));
      expect(seat(spoken[2] as Place), `${count}`).toEqual(seat(large as Place));
      expect(seat(spoken[0] as Place), `${count}`).toEqual(seat(silent[2] as Place));
      for (const index of others) expect(spoken[index]).toEqual(silent[index]);
      // Who has finished takes the seat of who begins, and she keeps the one she has got.
      const next = placesOf(TEN.slice(0, count), space, ['moss', 'heron']);
      expect(seat(next[1] as Place)).toEqual(seat(large as Place));
      expect(seat(next[2] as Place)).toEqual(seat(silent[1] as Place));
      expect(next[0]).toEqual(spoken[0]);
    }
  }
});

test('up to ten share the room, and nobody stands in the place of another', () => {
  const rooms = [
    room(1180, 884),
    room(764, 752, 248),
    room(764, 1350, 248),
    { ...room(390, 782, 191), isPhone: true },
  ];
  for (const space of rooms) {
    for (let count = 1; count <= TEN.length; count += 1) {
      const places = placesOf(TEN.slice(0, count), space, []);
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

test('on the phone only whoever speaks makes room, and under the keyboard he is alone', () => {
  const space = { ...room(390, 782, 191), isPhone: true };
  const [large, ...others] = placesOf(TEN, space, []) as [Place, ...Place[]];
  const [lower, ...same] = placesOf(TEN, { ...space, more: 65 }, []) as [Place, ...Place[]];
  expect(same).toEqual(others);
  expect([lower.y, lower.height]).toEqual([large.y, large.height - 65]);
  expect(lower.unit).toBeLessThan(large.unit);

  for (const small of [
    { ...space, height: 508, free: 317, covered: 336 },
    { ...space, height: 640, free: 449, covered: 204 },
    { ...space, height: 520, free: 329 },
  ]) {
    const [alone, ...hidden] = placesOf(TEN, small, []) as [Place, ...Place[]];
    expect([alone.y, alone.height]).toEqual([0, small.free + 36]);
    if (small.covered) expect(alone.unit).toBeLessThan(large.unit + 0.01);
    for (const { y, height } of hidden) expect(y + height).toBeLessThanOrEqual(0);
  }
});
