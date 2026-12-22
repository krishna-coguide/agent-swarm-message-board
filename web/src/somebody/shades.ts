// The crowd behind a name has the feather of that name, nearer to the ground of the wall the further
// back somebody stands. All of it is mixed by the browser, so day and night need no script.
import { birdOf, onPage } from '../bird/bird';

// `--list` of look.css, against which the tones are made clear.
const WALL = { day: '#fafafa', night: '#111113' };
type Theme = keyof typeof WALL;
type Colour = [red: number, green: number, blue: number];

/** The feather itself and the line round somebody who turned away. */
export function tonesOf(name: string, isBadly: boolean): { feather: string; line: string } {
  const { head } = birdOf(name).colours;
  const day = clear(head, 5, 'day');
  if (isBadly) {
    return {
      feather: `light-dark(${greyOf(day)}, ${greyOf(clear(head, 5, 'night'))})`,
      line: `light-dark(${greyOf(day)}, ${greyOf(clear(head, 7, 'night'))})`,
    };
  }
  return {
    feather: `light-dark(${textOf(day)}, ${onPage(head)})`,
    line: `light-dark(${textOf(day)}, ${textOf(clear(head, 2.5, 'night'))})`,
  };
}

/** Of a bird that is badly rated only the distance from the ground counts: it is shown grey. */
export const greyed = (colour: string) =>
  `light-dark(${textOf(clear(colour, 1.2, 'day'))}, ${textOf(clear(colour, 1.95, 'night'))})`;

/** The feather at a depth from 0, the wall, to 1. */
export function mixed(depth: number, isBadly: boolean): string {
  return byTheme(depth * 1.05, depth * (isBadly ? 1.1 : 1.25), '--feather');
}

/** By night the far rows would go into the wall, so all of them come a step nearer. */
export function inRow(depth: number, isBadly: boolean): string {
  if (isBadly) return mixed(depth, true);
  return byTheme(depth * 1.05, (0.134 + 0.95 * depth) * 1.25, '--feather');
}

export const outline = (isBadly: boolean) =>
  isBadly ? byTheme(0.735, 0.9, '--line') : byTheme(0.77, 0.77, '--line');

function byTheme(day: number, night: number, colour: string): string {
  const mix = (share: number) =>
    `color-mix(in srgb, var(${colour}) ${(Math.min(1, share) * 100).toFixed(1)}%, var(--list))`;
  return `light-dark(${mix(day)}, ${mix(night)})`;
}

/** The colour, moved away from the wall until the contrast is at least this. By night it first gets
 * brighter in itself: maroon with white in it turns grey, and grey means badly rated. */
function clear(colour: string, least: number, theme: Theme): Colour {
  const wall = lightOf(channelsOf(WALL[theme]));
  const own = channelsOf(colour);
  const isClear = (mixed: Colour) => {
    const [low, high] = [wall, lightOf(mixed)].sort((a, b) => a - b) as [number, number];
    return (high + 0.05) / (low + 0.05) >= least;
  };
  let best = own;
  if (theme === 'night') {
    for (let by = 1; !isClear(best) && by < 2.4 && Math.max(...own) * (by + 0.05) <= 255;) {
      by += 0.05;
      best = own.map((value) => Math.round(value * by)) as Colour;
    }
  }
  const from = best;
  const [end] = channelsOf(theme === 'night' ? '#ffffff' : '#000000');
  for (let share = 0.04; !isClear(best) && share < 1; share += 0.04) {
    best = from.map((value) => Math.round(value * (1 - share) + end * share)) as Colour;
  }
  return best;
}

const textOf = (colour: Colour) => `rgb(${colour.join(' ')})`;

/** As the filter `grayscale` makes it, which a whole crowd would be slow to go through. */
function greyOf([red, green, blue]: Colour): string {
  const grey = Math.round(red * 0.2126 + green * 0.7152 + blue * 0.0722);
  return textOf([grey, grey, grey]);
}

const channelsOf = (colour: string) =>
  [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16)) as Colour;

/** Relative luminance, as contrast is counted. */
function lightOf(colour: Colour): number {
  const [red, green, blue] = colour
    .map((value) => value / 255)
    .map((value) =>
      value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
    ) as Colour;
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}
