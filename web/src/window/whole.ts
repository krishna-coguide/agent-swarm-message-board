// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Attachment } from 'svelte/attachments';

const partsIn = (line: Element) => [...line.querySelectorAll<HTMLElement>('[data-whole]')];

/** Of all its words, also where they are cut. */
export function widthOf(element: Element): number {
  const text = new Range();
  text.selectNodeContents(element);
  return text.getBoundingClientRect().width;
}

/** A part of a pixel is enough for the dots, and `scrollWidth` is rounded. */
const isCut = (part: Element) => widthOf(part) - part.getBoundingClientRect().width > 0.02;

function hideCut(parts: HTMLElement[]): void {
  // With padding, what is cut can still be narrower than the part.
  const cut = parts.filter((part) => part.scrollWidth > part.clientWidth || isCut(part));
  for (const part of cut) part.hidden = true;
}

function fit(lines: Element[]): void {
  const parts = lines.flatMap(partsIn);
  for (const part of parts) part.hidden = false;
  const isLast = ({ dataset }: HTMLElement) => dataset.whole === 'last';
  hideCut(parts.filter((part) => !isLast(part)));
  hideCut(parts.filter(isLast));
}

function isNameCut(line: Element): boolean {
  const name = line.querySelector('[data-breaks]');
  return name !== null && isCut(name);
}

function isTopicCut(line: Element): boolean {
  const topic = line.querySelector('[data-sinks]');
  return topic !== null && isCut(topic);
}

/** It has gone down, and the age has no room behind it there. */
function isApart(line: Element): boolean {
  const [topic, age] = ['[data-sinks]', '[data-stays]'].map((part) =>
    line.querySelector(part)?.getBoundingClientRect(),
  );
  return topic !== undefined && age !== undefined && age.top >= topic.bottom;
}

/** Even alone in its line it has too little room. */
function isWide(line: Element): boolean {
  const above = line.querySelector('[data-above=wide]');
  return above !== null && widthOf(above) - line.getBoundingClientRect().width > 0.02;
}

/** What stays has found no room beside the part it stands with. */
function isLow(line: Element): boolean {
  const above = line.querySelector('[data-above]')?.getBoundingClientRect();
  if (!above || !line.hasAttribute('data-broken')) return false;
  return [...line.querySelectorAll('[data-stays]')].some(
    (part) => part.getBoundingClientRect().top >= above.bottom,
  );
}

/** Something in the part that clips has no room there, and it is not one that may go. */
function isClipped(line: Element): boolean {
  const clip = line.querySelector('[data-clips]');
  const box = clip?.getBoundingClientRect();
  if (!clip || !box?.height) return false;
  return [...clip.querySelectorAll(':scope > :not([data-gives])')].some(
    (part) => part.textContent?.trim() && part.getBoundingClientRect().top >= box.bottom,
  );
}

/** What goes down breaks, and so much of its last line is free for the numbers that stand below it. Null if
 * they have no room there. */
function roomAbove(line: Element): number | null {
  const [topic, clip] = ['[data-sinks]', '[data-clips]'].map((part) => line.querySelector(part));
  if (!topic || !clip) return null;
  const text = new Range();
  text.selectNodeContents(topic);
  const words = [...text.getClientRects()];
  const [first, last] = [words[0], words.at(-1)];
  const [above, below] = [topic, clip].map((part) => part.getBoundingClientRect());
  if (!first || !last || !above || !below || last.top < first.bottom) return null;
  // The age can stand between the two.
  if (Math.abs(below.top - above.bottom) >= 1) return null;
  const numbers = [...clip.children].filter((part) => part.textContent?.trim());
  const left = Math.min(...numbers.map((part) => part.getBoundingClientRect().left));
  const from = last.right + parseFloat(getComputedStyle(line).columnGap);
  return left < from ? null : below.right - from;
}

/** How many its parts take, each at most 20 high. */
function linesIn(line: Element): number {
  const parts = [...line.children].flatMap((part) =>
    getComputedStyle(part).display === 'contents' ? [...part.children] : part,
  );
  const seen = parts.map((part) => part.getBoundingClientRect()).filter(({ height }) => height > 0);
  const bottom = Math.max(...seen.map(({ bottom }) => bottom));
  return Math.ceil((bottom - line.getBoundingClientRect().top) / 20);
}

function mark(lines: Element[], how: string): void {
  for (const line of lines)
    line.setAttribute('data-broken', `${line.getAttribute('data-broken') ?? ''} ${how}`);
}

/** One step after the other, as long as the name is cut. */
function breakLines(lines: Element[], steps: readonly string[]): void {
  let cut = lines;
  for (const how of steps) {
    cut = cut.filter(isNameCut);
    for (const line of cut) line.setAttribute('data-broken', how);
    fit(cut);
  }
}

function measure(lines: Element[]): void {
  for (const line of lines) line.removeAttribute('data-broken');
  fit(lines);
  breakLines(lines, ['', 'all', 'all name']);
  // First only the age goes down, beside what stands there.
  const tight = lines.filter(isTopicCut);
  for (const line of tight) line.setAttribute('data-broken', 'aged');
  fit(tight);
  // Beside a long record it goes to the next line by itself, and is whole there while the name is cut.
  const sunk = tight.filter((line) => isTopicCut(line) || isNameCut(line));
  // Without it and the age there can be room for more beside the name, so all of it is asked anew.
  for (const line of sunk) line.setAttribute('data-broken', 'sunk');
  fit(sunk);
  breakLines(sunk, ['sunk all', 'sunk all name']);
  mark(sunk.filter(isApart), 'apart');
  mark(lines.filter(isWide), 'wide');
  mark(lines.filter(isLow), 'low');
  const clipped = lines.filter((line): line is HTMLElement => isClipped(line));
  mark(clipped, 'clipped');
  const rooms = clipped.map(roomAbove);
  for (const [at, line] of clipped.entries()) {
    const room = rooms[at];
    if (room === null || room === undefined) continue;
    mark([line], 'beside');
    line.style.setProperty('--room', `${room}px`);
  }
  const broken = lines.filter((line): line is HTMLElement => line.matches('[data-broken]'));
  const counts = broken.map(linesIn);
  for (const [at, line] of broken.entries()) line.style.setProperty('--lines', `${counts[at]}`);
}

// Neither of the two says what the measuring itself does to a line, or it would run in a circle. One
// for all rows, so that a hundred of them are measured at once and laid out once.
const byWidth = new ResizeObserver((entries) => {
  const lines = entries.map(({ target }) => target);
  measure(lines);
  // The first rows stand there before their typeface, and a line is as wide with it as without.
  if (document.fonts.status === 'loading') void document.fonts.ready.then(() => measure(lines));
});

/** A part gets tighter also when only a number beside it grows. On which line it stands stays as it is,
 * or the rows below would move under her hand. */
const byWords = new MutationObserver((changes) => {
  const lines = changes.map(({ target }) => lineAround(target));
  fit([...new Set(lines)].filter((line) => line !== undefined));
});

const watched = new WeakSet<Node>();

function lineAround(node: Node | null): Element | undefined {
  while (node && !watched.has(node)) node = node.parentNode;
  return node instanceof Element ? node : undefined;
}

/** In a line of this kind a part with `data-whole` stands whole or not at all. One with `last` goes
 * only if there is too little room even without the others. If a name with `data-breaks` is cut even
 * then, the line gets `data-broken`, and may take two: the second is padding, so that the line itself
 * keeps its size. It gets `all` if the name is cut even so, and then keeps only its age beside it, and
 * `name` as well if even that is too much. It gets `wide` if a `data-above` that says so is wider than
 * the line, and `low` if a part with `data-stays` has no room beside the one with `data-above`. It gets
 * `aged` if a part with `data-sinks` is cut beside the name and the age: then the age goes down. If it is
 * cut even so it gets `sunk`, and that part goes down with the age, and `apart` if the two would not stand
 * side by side there. It gets `clipped` if something in a part with `data-clips` has no room in it,
 * unless that has `data-gives`, and `beside` if the last line above has room for it, as wide as `--room`.
 * All of that is decided when the line is made and at a new width, and `--lines` says how many it takes. */
export const whole: Attachment = (line) => {
  watched.add(line);
  byWidth.observe(line);
  byWords.observe(line, { childList: true, characterData: true, subtree: true });
  return () => {
    byWidth.unobserve(line);
    watched.delete(line);
  };
};
