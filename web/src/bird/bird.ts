// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

// A bird for every name. The name alone decides it, so somebody has the same bird everywhere and
// for ever. Another order or length of a list here would give everybody another bird.
// All is drawn on a grid of 40, looking right, with the eye at 21.5, 19.5.
const GROUND = [
  '#e3ad45',
  '#23483f',
  '#e09a8d',
  '#3a5fa0',
  '#d9d4c7',
  '#74292a',
  '#8fb8bd',
  '#54457f',
  '#c4582f',
  '#aab678',
  '#15596b',
  '#96587c',
  '#5d9268',
  '#edbd90',
  '#626c78',
  '#93b0dc',
  '#2b2f3a',
];

// Head, patch, beak.
const PLUMAGE = [
  ['#22304f', '#f4ecdc', '#cf4a2a'],
  ['#f1e6cf', '#d9763a', '#efb23e'],
  ['#5d2230', '#f6e3d6', '#f1b24a'],
  ['#f0ede4', '#1c2438', '#f0a23c'],
  ['#2b2b2e', '#c0402b', '#e39a2d'],
  ['#f0c9a0', '#3a1f22', '#f3b13e'],
  ['#1b4350', '#f3f0e6', '#e0662f'],
  ['#34401f', '#f2e7c4', '#d8622e'],
  ['#e6a13d', '#f5ead2', '#f5ead2'],
  ['#457588', '#1f2d3a', '#d9662f'],
  ['#87391f', '#2d1b18', '#3a2a26'],
  ['#c9d3d8', '#e2a03f', '#e2a03f'],
  ['#26305e', '#e9775a', '#f3c55a'],
  ['#f7f0df', '#24443b', '#dd6a33'],
  ['#c14a30', '#f5e8d3', '#26283a'],
  ['#4d7f5c', '#f1e4c4', '#efb545'],
] as const;

// `reach` is the way from the eye to the tip. `opens` is the line at which the beak opens: from
// inside the head to the tip.
const BEAK = [
  { name: 'cone', reach: 15, shape: 'M27 14.5 L36.5 20.5 L27 26.5Z', opens: 'M14 20.5 L36.5 20.5' },
  {
    name: 'dagger',
    reach: 20.5,
    shape: 'M27 16 L42 20.8 L27 24.5Z',
    opens: 'M14 20.5 L27 20.6 L42 20.8',
  },
  {
    name: 'hook',
    reach: 14.31,
    shape: 'M26 14 C33 13.5 37 17 35.5 25.5 C33.5 22.5 31 23.5 26 25Z',
    opens: 'M14 20.8 L60 21',
  },
  { name: 'needle', reach: 16.5, shape: 'M27 18.3 L38 20.3 L27 22.5Z', opens: 'M14 20.3 L38 20.3' },
  {
    name: 'spoon',
    reach: 17.9,
    shape: 'M26 18 C31 18.5 33 18 36 18 A3.4 3.4 0 0 1 36 24.8 C32 25 30 25 26 25.5Z',
    opens: 'M14 21.3 L60 21.3',
  },
  {
    name: 'curlew',
    reach: 17.5,
    shape: 'M26 15.5 C34 16 39 20 39 30 C36 24.5 32 23 26 23.5Z',
    opens: 'M14 19 L26 19.3 C33 19.6 37.5 23.5 39 30',
  },
  {
    name: 'puffin',
    reach: 16,
    shape: 'M26 11 C33 11.5 37.5 17 37.5 22.5 C34 26.5 30 28 26 28.5Z',
    opens: 'M14 21 L60 20.8',
  },
  { name: 'stub', reach: 11.5, shape: 'M27 17 L33 20.5 L27 24Z', opens: 'M14 20.5 L33 20.5' },
  {
    name: 'avocet',
    reach: 19.5,
    shape: 'M26 18 C32 20 37 18 41 12.5 C39.5 20.5 34 25 26 25Z',
    opens: 'M14 21.5 L26 21.8 C33 22.6 37.8 19 41 12.5',
  },
  {
    name: 'parrot',
    reach: 15.27,
    shape: 'M25 12 C33 10 38 15 36.5 22 C36 27 33.5 29.5 31.5 30 C32 26.5 30 25.5 26 27Z',
    opens: 'M14 21 L26 21 C31 20.5 35 21.5 36.8 23.5',
  },
] as const;

// None stands twice, so it is twice as frequent.
const CREST = [
  { name: 'none', shape: '' },
  { name: 'none', shape: '' },
  { name: 'spike', shape: 'M17 12 C12 9 7 7.5 1.5 8.5 C6 10.5 8 13.5 9 18Z' },
  { name: 'tuft', shape: 'M22 11 C20 6 16.5 3 11.5 2 C12.5 6 11.5 9 10 14Z' },
  {
    name: 'fan',
    shape:
      'M24 11 C24 6 22.5 3 20 .5 C19 3 18.5 4 17.5 5 C16.5 3.5 15 2.5 12.5 2 C12.8 4.5 12.6 6 12 7.3 C10.5 6.5 8.5 6.2 6.5 6.6 C8 9 8.5 12 9 16Z',
  },
  { name: 'plume', shape: 'M20 10.5 C13 7 6 9 0 17 C6 15 9 16 10 20Z' },
  { name: 'puff', shape: 'M20 9.5 A5.5 5.5 0 1 0 9.5 13.5Z' },
  { name: 'quail', shape: 'M22 11 C21 6 24 2 29 2.5 A2.6 2.6 0 0 1 28.5 7.3 C26 7.5 25 9 25 12Z' },
  { name: 'helmet', shape: 'M27 13 C27 6 20 3.5 13 5 C8 6 5.5 10 6.5 18Z' },
  {
    name: 'two plumes',
    shape:
      'M19 11 C13 6 7 4.5 1 5 C5.5 6.5 8.5 8.5 10 11 C6.5 11 3.5 12 .5 14.5 C5 14.5 7.5 16 9 20Z',
  },
] as const;

// The ring is a circle: drawn as a path its edge is another one.
const PATCH = [
  { name: 'none', shape: '' },
  { name: 'cap', shape: 'M-9 17.5 H44 V-9 H-9Z' },
  { name: 'mask', shape: 'M2 16.5 H32 V23.5 C22 23.5 14 27 2 30Z' },
  { name: 'ear', shape: 'M17.5 20 C15 15.5 9 15.5 6 20 C8 25.5 14.5 26.5 17.5 20Z' },
  { name: 'bib', shape: 'M30 25 C22 25 17 30 16 42 V64 H40Z' },
  { name: 'nape', shape: 'M-2 6 H14 C10.5 16 11 28 17 42 V64 H-9Z' },
  { name: 'brow', shape: 'M8 15.5 C14 9.5 24 9.5 31 14.5 L31 17 C23 13.5 15 14 8 19Z' },
  { name: 'collar', shape: 'M0 29 C10 33 20 33 32 28 V33 C20 38 10 38 0 34Z' },
  { name: 'ring', shape: '' },
  { name: 'front', shape: 'M20 6 H34 V31 H22 C17 27 16 14 20 6Z' },
  { name: 'hood', shape: 'M-9 25.5 C8 23.5 20 26 34 25.5 V90 H-9Z' },
] as const;

// Degrees round the middle of the head. Flat, a plume is cut off by the edge of the tile, and one takes
// its bird for a smooth head. Where something happens the flat crests stand up.
type Crest = (typeof CREST)[number]['name'];
const LIFTED: Partial<Record<Crest, number>> = { plume: 25 };
const RAISED: Partial<Record<Crest, number>> = { spike: 48, 'two plumes': 40, plume: 60 };

/** How a crest is turned from the way it is drawn. */
export function turnOf(crest: Crest, raised = 0): string | undefined {
  const lying = LIFTED[crest] ?? 0;
  const degrees = lying + ((RAISED[crest] ?? lying) - lying) * raised;
  return degrees ? `rotate(${degrees} 18 20.5)` : undefined;
}

const STANCE = [
  { name: 'upright', x: 0, y: 0, scale: 1 },
  { name: 'long neck', x: 3.4, y: 0.8, scale: 0.84 },
  { name: 'close', x: -2.6, y: -2.2, scale: 1.13 },
] as const;

/** As far as `--full` says the colour itself, the rest its own grey, and of that as much as `--clear`
 * says, the rest `--haze`: what the filters `saturate`, `grayscale`, `contrast` and `brightness` do.
 * But for its first filter a browser without a graphics card has shaders compiled, which takes 2 s. */
export function muted(colour: string): string {
  const grey = greyOf(colour);
  const own = `color-mix(in srgb, ${colour} var(--full), rgb(${grey} ${grey} ${grey}))`;
  return `color-mix(in srgb, ${own} var(--clear), var(--haze))`;
}

function greyOf(colour: string): number {
  const [red, green, blue] = channels(colour);
  return red * 0.213 + green * 0.715 + blue * 0.072;
}

export const HEAD =
  'M29 20.5 A11 11 0 1 0 8 24.5 C9.5 29 8 34 3 41 V90 H27 V41 C25.5 36 25.5 32 26.5 28 A11 11 0 0 0 29 20.5Z';
// The same for a bird that stands large and without a tile: edges that nobody sees when it is small,
// and a neck that goes on into its shoulders.
export const HEAD_LARGE =
  'M29 20.5 A11 11 0 1 0 8 24.5 C9.5 29 8 34 3 41 C-1 46.6 -3 55 -3 66 V90 H29 V62 C29 54 28.5 46 27 41 C25.5 36 25.5 32 26.456 27 A11 11 0 0 0 29 20.5Z';
export const HELMET_LARGE = 'M27 15 V13 C27 6 20 3.5 13 5 C8 6 5.5 10 7.3 18.5Z';
export const PATCH_LARGE: Partial<Record<(typeof PATCH)[number]['name'], string>> = {
  bib: 'M30 25 C22 25 17 30 16 42 C15.2 51.6 15 60 15 70 V90 H40Z',
  nape: 'M-2 6 H14 C10.5 16 11 28 17 42 C20 49 21 58 21 70 V90 H-9Z',
  brow: 'M5 18.5 L8 15.5 C14 9.5 24 9.5 31 14.5 L31 17 C23 13.5 15 14 8 19 L4.5 21.5Z',
  front: 'M20 6 H34 V90 H13 C13 78 14.5 69.5 17 64 C22.5 52 23.5 41 21.5 31 C17 26 16 14 20 6Z',
};
export const RING = { cx: 21.5, cy: 19.5, r: 6.2 };
export const INK = '#121214';
export const WHITE = '#fbf6ea';

// Large and without a tile a bird stands on the ground of the page. By night its dark feathers would
// sink into that and by day its pale ones, and by night the palest would outshine the words. So
// these colours have another shade there: by day, by night.
const ON_PAGE: Record<string, [day: string, night: string]> = {
  '#2b2b2e': ['#2b2b2e', '#4d4a47'],
  '#22304f': ['#22304f', '#304873'],
  '#26305e': ['#26305e', '#384789'],
  '#5d2230': ['#5d2230', '#682636'],
  '#1b4350': ['#1b4350', '#235766'],
  '#34401f': ['#34401f', '#48582b'],
  '#3a2a26': ['#3a2a26', '#6e4a35'],
  '#26283a': ['#26283a', '#5c5f70'],
  '#2d1b18': ['#2d1b18', '#48291f'],
  '#1c2438': ['#1c2438', '#2e3d61'],
  '#3a1f22': ['#3a1f22', '#55292e'],
  '#1f2d3a': ['#1f2d3a', '#2f4558'],
  '#f0ede4': ['#ebe8df', '#dedacf'],
  '#f1e6cf': ['#e8d8b4', '#dfd4bc'],
  '#f7f0df': ['#f0e8d2', '#e4ddcb'],
  '#f0c9a0': ['#ebbb88', '#dfb78e'],
  '#f5ead2': ['#dcc698', '#f5ead2'],
  // Two grounds, on a wing.
  '#d9d4c7': ['#c3bba6', '#d9d4c7'],
  '#2b2f3a': ['#2b2f3a', '#616a82'],
};

/** The colour as it is on the ground of the page. */
export function onPage(colour: string): string {
  const [day, night] = ON_PAGE[colour] ?? [colour, colour];
  return `light-dark(${day}, ${night})`;
}

// The other shade of a ground, for a wing on feathers of nearly the same colour.
const SHADE: Record<string, string> = {
  '#e3ad45': '#96651a',
  '#23483f': '#6d9a8a',
  '#d9d4c7': '#a49c89',
  '#74292a': '#c2645c',
  '#8fb8bd': '#578b92',
  '#54457f': '#9384bd',
  '#c4582f': '#e69a6b',
  '#15596b': '#78b0ba',
  '#5d9268': '#a9d0ab',
  '#edbd90': '#c08450',
  '#626c78': '#a9b4c0',
  '#2b2f3a': '#616a82',
};

/** The wing of a large bird. Where there is no tile, it carries the colour of its tile on its back. `over`:
 * it lies on the mark and not under it. `colour` still goes through `onPage`. */
export function wingOf(name: string): { shape: string; over: boolean; colour: string } {
  const { colours, patch } = birdOf(name);
  const over = patch.name === 'nape' || patch.name === 'hood';
  const isNear = over && distance(colours.ground, colours.patch) < 60;
  return {
    shape: 'M6.5 29C8.5 33 9.3 37 9.3 41C9.3 52 4 62 -5 67H-12V29Z',
    over,
    colour: (isNear && SHADE[colours.ground]) || colours.ground,
  };
}

/** Somebody who has not come yet: a shape in the colours of nobody. */
export const EXPECTED = {
  head: 'light-dark(#e4e6ee, #2b2b32)',
  beak: 'light-dark(#d8dbe6, #3b3b44)',
  lowerBeak: 'light-dark(#c6cad8, #32323a)',
};

const channels = (colour: string) =>
  [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16)) as [number, number, number];

function lightness(colour: string): number {
  const [red, green, blue] = channels(colour);
  return red * 0.3 + green * 0.59 + blue * 0.11;
}

function distance(one: string, other: string): number {
  const [a, b] = [channels(one), channels(other)];
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

// Head and beak stand clear of the ground.
const COLOURS = PLUMAGE.flatMap(([head, patch, beak]) =>
  GROUND.filter(
    (ground) => Math.abs(lightness(ground) - lightness(head)) > 58 && distance(ground, beak) > 75,
  ).map((ground) => ({ ground, head, patch, beak })),
);

function hash(text: string, seed: number): number {
  let h = 2166136261 ^ seed;
  for (const sign of text) h = Math.imul(h ^ (sign.codePointAt(0) as number), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

const pick = <Item>(from: readonly Item[], number: number) => from[number % from.length] as Item;

export function birdOf(name: string) {
  const a = hash(name, 0);
  const b = hash(name, 7919);
  const colours = pick(COLOURS, a);
  const patch = pick(PATCH, b >>> 8);
  const liesUnderEye = ['mask', 'ring', 'front'].includes(patch.name);
  // A dark head has a white eye with a pupil, a light head one dark dot.
  const eye = lightness(liesUnderEye ? colours.patch : colours.head) < 125 ? 'white' : 'dot';
  return {
    colours,
    beak: pick(BEAK, a >>> 12),
    crest: pick(CREST, b),
    patch,
    stance: pick(STANCE, b >>> 16),
    eye,
  };
}
