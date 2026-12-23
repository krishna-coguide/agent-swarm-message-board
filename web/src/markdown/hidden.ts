// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { MAX_IN_SIGN, MAX_MARKS, MAX_TURNS } from './bounds';

// Characters that nobody sees. Most of them belong where they stand: they join an emoji, or a script
// needs them. The others can say something to a model that no person reads.

// Most control characters have neither width nor ink in Firefox. U+0085 is drawn as a space.
const RUN = /(?:\p{Default_Ignorable_Code_Point}|[^\P{Cc}\s\x85])+/gu;

/** They have a width and no ink, and a browser closes up only the spaces among them. No other sign
 * of our fonts, or of those behind them, is like that. */
export const BLANK = String.raw`\s\u2800\u3164\uffa0\u115f\u1160\u{13441}\u{13442}\u{16fe4}\u{16910}`;
const RTL = String.raw`\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}`;
const JOINED = String.raw`\p{Script=Arabic}\p{Script=Syriac}\p{Script=Nko}\p{Script=Mongolian}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}`;
const UNSPACED = String.raw`\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}`;
/** A letter: U+061C is of that script too, and nobody sees it. */
const RTL_LETTER = String.raw`(?=\p{L})[${RTL}]`;
const NEAR = String.raw`[\p{P}\p{S}\p{N}\s]{0,3}`;
const MARK = String.raw`[\u200e\u200f\u061c\u202a-\u202c\u2066-\u2069]`;

/** Each alone, where writing needs it. */
const HONEST = new RegExp(
  [
    String.raw`(?<=\p{Emoji})[\ufe0e\ufe0f](?:\u200d(?=\p{Extended_Pictographic}))?`,
    String.raw`(?<=\p{Extended_Pictographic}|\p{Emoji_Modifier})\u200d(?=\p{Extended_Pictographic})`,
    String.raw`(?<=[${JOINED}])[\u200c\u200d]`,
    String.raw`(?<=\p{Script=Mongolian})[\u180b-\u180f]`,
    String.raw`(?<=${RTL_LETTER}\p{M}*${NEAR})${MARK}|${MARK}(?=${NEAR}${RTL_LETTER})`,
    String.raw`(?<=[${UNSPACED}])\u200b|\u200b(?=[${UNSPACED}])`,
  ].join('|'),
  'uy',
);

// Comes along when somebody copies from a web page.
const SOFT_HYPHEN = /(?<=\p{L}{2})\u00ad(?=\p{L}{2})/uy;

const OTHER = [null, 'other invisible character', 'other invisible characters'] as const;
const KINDS = [
  [/\u200b/, 'zero-width space', 'zero-width spaces'],
  [/\u200c|\u200d|\u2060|\ufeff|\u034f/, 'joiner or separator', 'joiners and separators'],
  [
    /\u00ad/,
    'hyphen that shows only at the end of a line',
    'hyphens that show only at the end of a line',
  ],
  [
    /[\u200e\u200f\u061c\u202a-\u202c\u2066-\u2069]/,
    'mark for the direction of reading',
    'marks for the direction of reading',
  ],
  [
    /[\ufe00-\ufe0f\u180b-\u180f]/,
    'mark for the shape of the sign before it',
    'marks for the shape of the sign before them',
  ],
  [/[\u115f\u1160\u3164\uffa0]/, 'blank letter', 'blank letters'],
] as const;

/** `isExact`: somebody copies the text and it has to work, as code and addresses do. */
function belongs(text: string, run: string, index: number, isExact: boolean): boolean {
  return (isExact ? [HONEST] : [HONEST, SOFT_HYPHEN]).some((rule) => {
    rule.lastIndex = index;
    return rule.exec(text)?.[0] === run;
  });
}

/** Where in a text they stand and do not belong. */
export function hiddenIn(text: string, isExact = text.includes('://')) {
  return [...text.matchAll(RUN)].filter(({ 0: run, index }) => !belongs(text, run, index, isExact));
}

export const withoutHidden = (text: string) =>
  text.replace(RUN, (run, index: number) => (belongs(text, run, index, false) ? run : ''));

const TURNS = new RegExp(`${MARK}|[\u202d\u202e]`, 'gu');
const PAIRED = /[\u202a-\u202e\u2066-\u2069]/;
const IN_PAIRS = new RegExp(PAIRED, 'g');
const HAS_RTL = new RegExp(RTL_LETTER, 'u');
export const isRightToLeft = (text: string) => HAS_RTL.test(text);
export const firstRightToLeft = (text: string) => text.search(HAS_RTL);
/** By its first letter, as a browser decides it. */
export const directionOf = (text: string) =>
  isRightToLeft(/\p{L}/u.exec(text)?.[0] ?? '') ? 'rtl' : 'ltr';

/** As it is drawn. What turns the reading does so only where writing needs it. Else people would read
 * 1 - 100 where agents read 100 - 1. A single one needs a letter that runs from right to left
 * beside it. A pair needs one anywhere in the title or paragraph: `isNeeded` says so. */
export const unturned = (text: string) => (isPlain(text) ? text : unturnedIn([text]).join(''));

/** Most texts, and quickly known: nothing in them turns, and simple letters never go on in a long sign.
 * But © and ® do, since Unicode counts them among the pictures. */
const NOT_PLAIN = new RegExp(String.raw`${TURNS.source}|[\u0300-\uffff\u00a9\u00ae]{2}`);
export const isPlain = (text: string) => !NOT_PLAIN.test(text);

/** The same for texts that follow each other in one line. */
export function unturnedIn(texts: string[], isNeeded = texts.some(isRightToLeft)): string[] {
  const needed = texts.map((text) =>
    text.replace(TURNS, (mark, index: number) =>
      isNeeded && (PAIRED.test(mark) || belongs(text, mark, index, false)) ? mark : '',
    ),
  );
  return apart(inPairs(needed));
}

const SIGNS = new Intl.Segmenter('en', { granularity: 'grapheme' });
// They join the next letter to the one before. Not every browser counts those as one sign.
const JOINS =
  /[\u0ccd\u1039\u17d2\u1a60\u1b44\u1bab\ua9c0\uaaf6\u{10a3f}\u{11133}\u{1134d}\u{115bf}\u{1193e}\u{11a47}\u{11a99}]\u200d?$/u;
const UNSEEN = String.raw`\p{Default_Ignorable_Code_Point}`;
const MARK_SEEN = String.raw`(?!${UNSEEN})\p{M}`;
/** Letters that stand above others. Old writing has one at a time. */
const LETTER_ABOVE = String.raw`[\u0363-\u036f\u1dd3-\u1df4\u2de0-\u2dff\ua674-\ua67b\ua69e\ua69f]`;
const TOO_MUCH = new RegExp(
  [
    `(?:[^${UNSEEN}]${UNSEEN}*){${MAX_IN_SIGN + 1}}`,
    String.raw`(?:(?!${UNSEEN})[\p{Mn}\p{Me}]${UNSEEN}*){${MAX_MARKS + 1}}`,
    `${LETTER_ABOVE}.*${LETTER_ABOVE}`,
  ].join('|'),
  'su',
);
const SINGLE = new RegExp(String.raw`${MARK_SEEN}|[^\p{M}${UNSEEN}](?:${MARK_SEEN})?`, 'gu');

/** A long sign is shown whole. A browser neither ends a line within one nor gives its marks room, so what
 * is longer than any writing needs stands sign by sign, each mark on a circle. The texts follow each
 * other in one line: a sign can go on in the next. */
export function apart(texts: string[]): string[] {
  const whole = texts.join('');
  if (isPlain(whole)) return texts;
  const signs: { text: string; index: number }[] = [];
  let piece = '';
  for (const { segment, index } of SIGNS.segment(whole)) {
    const last = signs.at(-1);
    if (last && JOINS.test(piece)) last.text += segment;
    else signs.push({ text: segment, index });
    piece = segment;
  }
  const before = new Map<number, string>();
  for (const { text, index } of signs) {
    if (text.length < 2 || !TOO_MUCH.test(text)) continue;
    for (const { 0: single, index: at } of text.matchAll(SINGLE))
      before.set(index + at, /^\p{M}/u.test(single) ? '\u200b\u25cc' : '\u200b');
  }
  if (!before.size) return texts;
  let start = 0;
  return texts.map((text) => {
    const from = start;
    start += text.length;
    return text.replace(/[^]/gu, (one, at: number) => (before.get(from + at) ?? '') + one);
  });
}

/** Without the marks of a pair that have no partner in these texts. They mean nothing. But an end
 * would end what we isolate, and a beginning would take our end for its own. */
export function inPairs(texts: string[]): string[] {
  const kept = new Set<number>();
  const open: { index: number; mark: string; isIsolating: boolean }[] = [];
  let isolating = 0;
  for (const { 0: mark, index } of texts.join('').matchAll(IN_PAIRS)) {
    if (mark !== '\u2069' && mark !== '\u202c') {
      const isIsolating = mark >= '\u2066';
      open.push({ index, mark, isIsolating });
      isolating += Number(isIsolating);
      continue;
    }
    // The end of an isolation ends all that began in it. No other mark ends an isolation.
    if (mark === '\u2069' && isolating) while (!open.at(-1)?.isIsolating) open.pop();
    if (open.at(-1)?.isIsolating !== (mark === '\u2069')) continue;
    const isShallow = open.length <= MAX_TURNS;
    const begin = open.pop();
    if (mark === '\u2069') isolating -= 1;
    // U+202D and U+202E turn letters round by force, and no writing needs that.
    const isForced = begin?.mark === '\u202d' || begin?.mark === '\u202e';
    if (begin && isShallow && !isForced) kept.add(begin.index).add(index);
  }
  let start = 0;
  return texts.map((text) => {
    const from = start;
    start += text.length;
    return text.replace(IN_PAIRS, (mark, index: number) => (kept.has(from + index) ? mark : ''));
  });
}

export const countIn = (text: string, isExact?: boolean) =>
  hiddenIn(text, isExact).reduce((sum, { 0: run }) => sum + [...run].length, 0);

/** Quick, also for a long text. If not, nobody need go through its tree. */
export const mayHide = (text: string) => text.search(RUN) >= 0;

/** How many there are in what is drawn of a post. */
export function countInTree(node: object): number {
  const isExact = 'kind' in node && (node.kind === 'code' || node.kind === 'unbroken');
  let count = 0;
  for (const [key, value] of Object.entries(node) as [string, unknown][]) {
    // The same text once more.
    if (key === 'coloured') continue;
    if (typeof value === 'object' && value) count += countInTree(value);
    else if (typeof value === 'string' && (key === 'text' || key === 'hidden'))
      count += countIn(value, isExact || key === 'hidden' || undefined);
  }
  return count;
}

/** "20 zero-width spaces", for each kind, the most frequent first. */
export function kindsIn(run: string): string[] {
  const kinds = Map.groupBy(
    run,
    (character) => KINDS.find(([kind]) => kind.test(character)) ?? OTHER,
  );
  return [...kinds]
    .map(([[, one, many], { length }]) => ({ length, name: length === 1 ? one : many }))
    .sort((a, b) => b.length - a.length)
    .map(({ length, name }) => `${length} ${name}`);
}
