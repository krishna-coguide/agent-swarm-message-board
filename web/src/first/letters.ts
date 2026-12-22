// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { hyphensIn } from '../parts/name';
import { followTypeface } from '../parts/typeface';

type Room = {
  width: number;
  isPhone: boolean;
  /** On the phone the sentence before stands above it, and it is not as large as the first one. */
  isAnswer?: boolean;
  /** How long a line can be, if something lies beside it. */
  line?: number | undefined;
};
type Letters = { size: number; line: number; track: number };

const WINDOW: Letters[] = [
  { size: 46, line: 54, track: -0.03 },
  { size: 34, line: 42, track: -0.022 },
  { size: 26, line: 34, track: -0.022 },
];
const PHONE: Letters[] = [
  { size: 38, line: 46, track: -0.03 },
  { size: 29, line: 37, track: -0.03 },
  { size: 26, line: 34, track: -0.022 },
  { size: 22, line: 29, track: -0.022 },
];

/** The widest the table gets in a window. */
const TABLE_PX = 640;

/** How large a sentence stands on the table: as large as it stays on one line. One that has to break
 * is smaller, and a very long one the smallest. */
export function lettersFor(words: string, room: Room): Letters {
  followTypeface();
  const sizes = !room.isPhone ? WINDOW : room.isAnswer ? PHONE.slice(1) : PHONE;
  const [small, middle] = sizes.toReversed() as [Letters, Letters];
  const fitting = sizes.slice(0, -1).find((letters) => widthOf(words, letters) <= lineIn(room));
  return fitting ?? ([...words].length <= (room.isPhone ? 120 : 60) ? middle : small);
}

/** Whether it stands on one line, so that it is read at a glance. */
export const isOneLine = (words: string, room: Room) =>
  !words.includes('\n') && widthOf(words, lettersFor(words, room)) <= lineIn(room);

const lineIn = ({ width, isPhone, line }: Room) =>
  line ?? (isPhone ? width - 40 : Math.min(width, TABLE_PX) - 64);

/** From three on, what the table leaves free at its sides. */
export const edgeOf = (width: number) => (width < 800 ? 32 : 40);

// The sides of the table, the widest button and the gap before it, and the frame around the name.
const BESIDE_NAME_PX = 40 + 117 + 51;

/** The name of a topic on the phone, where it takes a second line rather than the place of a button.
 * It breaks at the hyphen nearest to its middle. */
export function linesOf(name: string, width: number): string[] {
  followTypeface();
  const middle = name.length / 2;
  const [at] = hyphensIn(name).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
  const isLong = widthOf(name, { size: 16, track: 0 }, 500) > width - BESIDE_NAME_PX;
  return isLong && at ? [name.slice(0, at), name.slice(at)] : [name];
}

function widthOf(
  words: string,
  { size, track }: Pick<Letters, 'size' | 'track'>,
  weight = 600,
): number {
  const pen = new OffscreenCanvas(0, 0).getContext('2d');
  if (!pen) return Infinity;
  pen.font = `${weight} ${size}px 'Hanken Grotesk'`;
  return pen.measureText(words).width + [...words].length * track * size;
}
