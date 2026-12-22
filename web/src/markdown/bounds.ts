// Drawing cannot be stopped, so what is drawn is bounded. No honest post meets the first three.

// 64 KB hold at most 32,768 cells. More are made up by marked, which fills short rows.
export const MAX_CELLS = 33_000;
// UTF-16 units of text and addresses together. One byte of a body gives at most four of them,
// so 65,536 bytes stay under 262,144, unless a reference link repeats its address at each use.
export const MAX_CHARACTERS = 300_000;
// Drawing goes as deep as the post does, and a browser's stack ends somewhere.
export const MAX_DEPTH = 100;

// A browser lays out a paragraph, heading, cell or line of a list at once, and for some writing
// its time grows with the square of the length or worse. Past this it stands in its place as it
// was written, in the boxes of Text.svelte.
export const MAX_BLOCK = 4_000;
