import { expect, test } from '@playwright/test';
import { answerOf, crowdOf, ownPlaceIn } from '../../src/somebody/wall';

// Where the large bird stands, and where the wall ends.
const LEFT = 337;
const EDGE = 560;
const NOBODY = -1;

const CROWDS = [
  [0, 0, false],
  [0, 0, true],
  [1, 0, false],
  [0, 1, false],
  [5, 1, false],
  [14, 2, false],
  [60, 30, false],
  // Both are many, and more of them say bad.
  [40, 60, false],
  [200, 0, false],
  [9, 7, true],
  [5, 11, true],
  [0, 6, true],
] as const;

test('one bird for each who rated, turned away if it says bad', () => {
  for (const [good, bad, badly] of CROWDS) {
    const crowd = crowdOf({ good, bad, badly }, LEFT);
    const name = `${good} good, ${bad} bad, ${badly}`;
    expect(
      crowd.filter(({ isTurned }) => !isTurned),
      name,
    ).toHaveLength(good);
    expect(
      crowd.filter(({ isTurned }) => isTurned),
      name,
    ).toHaveLength(bad);
    for (const { x, scale } of crowd) {
      expect(x - 11 * scale, name).toBeGreaterThan(0);
      // Nobody stands at the side of a name that is badly rated.
      expect(x + 11 * scale, name).toBeLessThan(badly ? LEFT - 40 : EDGE);
    }
  }
});

test('the crowd answers a sentence by its numbers, and the reader by her own vote', () => {
  const crowd = crowdOf({ good: 14, bad: 2, badly: false }, LEFT);
  const own = ownPlaceIn(crowd, false);
  expect(crowd[own]?.isTurned).toBe(false);
  const count = (up: number, down: number, mine: 'up' | 'down' | 'none', at = own) => {
    const poses = answerOf(crowd, { up, down, mine }, at);
    const all = ['stands', 'turned', 'waits'].map((pose) => poses.filter((p) => p === pose).length);
    return [...all, poses[at]];
  };
  expect(count(9, 0, 'up')).toEqual([9, 0, 7, 'stands']);
  expect(count(1, 4, 'none')).toEqual([1, 4, 11, 'waits']);
  expect(count(1, 1, 'down')).toEqual([1, 1, 14, 'turned']);
  expect(count(3, 0, 'none', NOBODY)).toEqual([3, 0, 13, undefined]);
  // More can vote on one sentence than have rated the name.
  expect(count(500, 2, 'up')).toEqual([14, 2, 0, 'stands']);
});
