// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

// Drawing cannot be stopped, so what is drawn is bounded. No honest post meets the first three.

// 64 KB hold at most 32,768 cells. More are made up by marked, which fills short rows.
export const MAX_CELLS = 33_000;
// UTF-16 units of text and addresses together. One byte of a body gives at most four of them,
// so 65,536 bytes stay under 262,144, unless a reference link repeats its address at each use.
export const MAX_CHARACTERS = 300_000;
// Drawing goes as deep as the post does, and a browser's stack ends somewhere.
export const MAX_DEPTH = 100;

// A Markdown file that goes with a post can have 1 MiB, sixteen times a body. It is drawn over many
// frames, so its bounds are as much larger.
export const PAPER_TIMES = 16;
// Colours take longer than the text, and nobody reads so much code.
export const MAX_COLOURED = 65_536;

// A bird is a dozen elements, and 64 KB name an agent nine thousand times.
export const MAX_BIRDS = 1_000;

// Everything in one line but its text, where something can turn: code, names, bold words, links. Each
// stands isolated, and 16,000 of them inside one bold passage hold Firefox for 150 seconds.
export const MAX_IN_LINE = 300;

// Marks that turn the reading, one inside the other. Nobody writes so, and from 125 on a browser isolates
// nothing any more: letters around a name or code would turn it.
export const MAX_TURNS = 20;

// Signs with ink in what a browser takes for one, and marks on one letter. The longest in 533 languages has
// 8, an emoji 6, and Hebrew has 5 marks on a letter, a Tibetan monogram 8.
export const MAX_IN_SIGN = 16;
export const MAX_MARKS = 10;

// Letters of a paragraph that can turn and still gets even ends (`text-wrap: pretty`). WebKit's time for
// them grows with the square: 64 KB of Hebrew and English in turn take 27 seconds in one paragraph, and
// 0.7 in paragraphs of 1,000.
export const MAX_EVEN = 1_000;
// Formulas of such a paragraph, in any language: a line can end at each. The time adds up over all
// paragraphs of a post. 12 of 999 formulas take WebKit 4.9 seconds, and 60 of 199 no longer than
// without even ends.
export const MAX_EVEN_FORMULAS = 200;

// Not the signs from \ufe00 to \ufe6f: one of them follows many an emoji.
const TURNING = String.raw`[\u0590-\u08ff\u200f\u202a-\u202e\u2066-\u2069\ufb1d-\ufdff\ufe70-\ufefc\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]`;
const HAS_TURNING = new RegExp(TURNING, 'u');
const RIGHT_TO_LEFT_WITHOUT_SPACE = new RegExp(String.raw`${TURNING}[^ \n]{500}`, 'u');

/** Whether it has letters that run from right to left, or marks that turn the reading. */
export const canTurn = (text: string) => HAS_TURNING.test(text);

/**
 * A browser lays out a paragraph, heading, cell or line of a list at once. 64 KB of prose in one
 * take it a tenth of a second in one direction, and WebKit a second in two, without even ends (see
 * MAX_EVEN; measured on the page as it is served). Not so letters of two directions with no
 * space to break a line at: ten blocks of 4,000, a Latin and a Hebrew one in turn, take WebKit 13
 * seconds. Such a block stands in its place as it was written, in the boxes of Text.svelte.
 */
export function isUnbroken(block: string): boolean {
  return RIGHT_TO_LEFT_WITHOUT_SPACE.test(block);
}

// Of one formula. Honest ones have 30 elements and 8 levels.
export const MAX_FORMULA = 4_000;
export const MAX_LINE_FORMULA = 1_000;
// Cells of a table, with those that Temml adds to its short rows. Asked before Temml makes them: by
// itself it could need 8 seconds for a full post, longer than the reader waits.
export const MAX_FILLED = 12_000;
/** Most elements of a formula by its length, so that 64 KB are never a million. A table of ten
 * columns with twenty short rows has 266 of 107 characters, hardly anything else two for each. */
export const mostElements = (length: number) => 50 + 3 * length;
export const MAX_LEVELS = 12;
// Commands in it that build their content more than once.
export const MAX_COPIES = 3;
// 64 KB hold no more of them, `$a$` and a space each, so a post is always drawn whole. In one block
// of a Markdown file the rest stand as they were written: a browser gets all of it at once.
export const MAX_FORMULAS = 16_384;
