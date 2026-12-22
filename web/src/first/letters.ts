type Letters = { size: number; line: number; track: number };

const WINDOW: Letters[] = [
  { size: 46, line: 54, track: -0.03 },
  { size: 34, line: 42, track: -0.022 },
  { size: 26, line: 34, track: -0.022 },
];
const PHONE: Letters[] = [
  { size: 38, line: 46, track: -0.03 },
  { size: 29, line: 37, track: -0.03 },
  { size: 22, line: 29, track: -0.022 },
];

/** The widest the table gets in a window. */
const TABLE_PX = 640;

/** How large a sentence stands on the table: in the largest size as long as it stays on one line,
 * and very long ones in the smallest. */
export function lettersFor(words: string, room: { width: number; isPhone: boolean }): Letters {
  const { length } = [...words];
  const [large, middle, small] = (room.isPhone ? PHONE : WINDOW) as [Letters, Letters, Letters];
  const line = room.isPhone ? room.width - 40 : Math.min(room.width, TABLE_PX) - 64;
  if (widthOf(words, large) <= line) return large;
  return length <= 60 ? middle : small;
}

function widthOf(words: string, { size, track }: Letters): number {
  const pen = new OffscreenCanvas(0, 0).getContext('2d');
  if (!pen) return Infinity;
  pen.font = `600 ${size}px 'Hanken Grotesk'`;
  return pen.measureText(words).width + [...words].length * track * size;
}
