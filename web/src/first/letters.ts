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

/** How large a sentence stands on the table. The longer it is the smaller, and in the largest size
 * only as long as it stays on one line. */
export function lettersFor(words: string, room: { width: number; isPhone: boolean }): Letters {
  const { length } = [...words];
  const [large, middle, small] = (room.isPhone ? PHONE : WINDOW) as [Letters, Letters, Letters];
  // A letter is a little less than half as wide as it is high.
  const fits = length * large.size * 0.456 <= room.width - (room.isPhone ? 40 : 64);
  if (length <= 26 && fits) return large;
  return length <= 60 ? middle : small;
}
