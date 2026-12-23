// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

/** What only the drawn copy of a field knows: where on the screen a letter stands. */

type Point = { x: number; y: number };

/** The letter before `at`, or the start of its line: a place in the page to select from. */
export function pointIn(copy: HTMLElement, text: string, at: number): [Node, number] {
  const before = text.slice(0, at).split('\n');
  const line = copy.children[before.length - 1] ?? copy;
  let left = before.at(-1)?.length ?? 0;
  const letters = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  for (let node = letters.nextNode(); node; node = letters.nextNode()) {
    const { length } = node as Text;
    if (left > 0 && left <= length) return [node, left];
    left -= length;
  }
  return [line, 0];
}

/** One for all letters, as in window/whole.ts: this is asked at each that she types, and for a whole line
 * at each move of the mouse. */
const range = new Range();

/** Behind the letter before `at`, in the middle of its height. */
export function endOf(copy: HTMLElement, text: string, at: number): Point {
  const [node, offset] = pointIn(copy, text, at);
  if (offset > 0) {
    range.setStart(node, offset - 1);
    range.setEnd(node, offset);
    const last = [...range.getClientRects()].at(-1);
    if (last) return { x: last.right, y: last.top + last.height / 2 };
  }
  // A letter that is not shown has no place, and its line has none either.
  const line = node instanceof HTMLElement ? node : (node.parentElement ?? copy);
  const { left: x, top } = line.getBoundingClientRect();
  return { x, y: top + parseFloat(getComputedStyle(line).lineHeight) / 2 };
}

/** The place in the text that is nearest to a point. */
export function placeNear(copy: HTMLElement, text: string, { x, y }: Point): number {
  const lines = [...copy.children];
  const below = lines.findIndex((line) => y < line.getBoundingClientRect().bottom);
  const row = below < 0 ? lines.length - 1 : below;
  const texts = text.split('\n');
  const start = texts.slice(0, row).reduce((length, line) => length + line.length + 1, 0);
  let best = start;
  let least = Infinity;
  for (let at = start; at <= start + (texts[row]?.length ?? 0); at += 1) {
    const end = endOf(copy, text, at);
    // Another row is further away than any letter of this one.
    const away = Math.abs(end.y - y) * 10_000 + Math.abs(end.x - x);
    if (away < least) [best, least] = [at, away];
  }
  return best;
}

/** The box around it that scrolls. */
export function scrollerOf(element: HTMLElement): HTMLElement | null {
  const parent = element.parentElement;
  const scrolls = parent && getComputedStyle(parent).overflowY === 'auto';
  return !parent || scrolls ? parent : scrollerOf(parent);
}
