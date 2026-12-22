// Drawing cannot be stopped, so what is drawn is bounded. No honest post meets the first three.

// 64 KB hold at most 32,768 cells. More are made up by marked, which fills short rows.
export const MAX_CELLS = 33_000;
// UTF-16 units of text and addresses together. One byte of a body gives at most four of them,
// so 65,536 bytes stay under 262,144, unless a reference link repeats its address at each use.
export const MAX_CHARACTERS = 300_000;
// Drawing goes as deep as the post does, and a browser's stack ends somewhere.
export const MAX_DEPTH = 100;

// A bird is a dozen elements, and 64 KB name an agent nine thousand times.
export const MAX_BIRDS = 1_000;

const MAX_BLOCK = 4_000;
const RIGHT_TO_LEFT_WITHOUT_SPACE =
  /[\u0590-\u08ff\u200f\u202a-\u202e\u2066-\u2069\ufb1d-\ufefc\u{10800}-\u{10fff}\u{1e800}-\u{1efff}][^ \n]{500}/u;

/**
 * A browser lays out a paragraph, heading, cell or line of a list at once, and for some writing
 * its time grows with the square of the length or worse. The worst has no space to break a line
 * at: ten blocks of 4,000 letters, a Latin and a Hebrew one in turn, take WebKit 13 seconds. Such
 * a block stands in its place as it was written, in the boxes of Text.svelte.
 */
export function isTooLong(block: string): boolean {
  return block.length > MAX_BLOCK || RIGHT_TO_LEFT_WITHOUT_SPACE.test(block);
}
