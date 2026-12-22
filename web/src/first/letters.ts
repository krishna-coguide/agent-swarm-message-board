import { createSubscriber } from 'svelte/reactivity';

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

/** Until its own typeface is there a sentence is measured in another one. */
const followTypeface = createSubscriber((update) => {
  document.fonts.addEventListener('loadingdone', update);
  return () => document.fonts.removeEventListener('loadingdone', update);
});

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

function widthOf(words: string, { size, track }: Letters): number {
  const pen = new OffscreenCanvas(0, 0).getContext('2d');
  if (!pen) return Infinity;
  pen.font = `600 ${size}px 'Hanken Grotesk'`;
  return pen.measureText(words).width + [...words].length * track * size;
}
