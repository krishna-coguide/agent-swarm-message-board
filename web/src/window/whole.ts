// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Attachment } from 'svelte/attachments';

const partsIn = (line: Element) => [...line.querySelectorAll<HTMLElement>('[data-whole]')];

/** One for all that is measured. Each that is alive costs time whenever something in the document
 * changes, and WebKit keeps them until it next collects: 1400 for 500 rows, and the next rows took
 * seconds. */
const range = new Range();

/** Of all its words, also where they are cut. */
export function widthOf(element: Element): number {
  range.selectNodeContents(element);
  return range.getBoundingClientRect().width;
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
  range.selectNodeContents(topic);
  const words = [...range.getClientRects()];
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

const numbersIn = (line: Element) => [...line.querySelectorAll<HTMLElement>('[data-clips] > *')];

function showNumbers(lines: Element[]): void {
  for (const number of lines.flatMap(numbersIn)) number.hidden = false;
}

/** Something has no room beside a number that has come in, or the number has none itself. */
function isTight(line: Element): boolean {
  const { bottom } = line.getBoundingClientRect();
  const isBelow = (part: HTMLElement) =>
    !part.hidden && part.getBoundingClientRect().bottom - bottom > 1;
  return isNameCut(line) || isTopicCut(line) || numbersIn(line).some(isBelow);
}

/** No name and no reason gives way to a number that has come in since the line was measured, and none stands
 * below it: what has no room goes, the last one first, until the line is measured anew. Where that does not
 * help, all of them stay. */
function makeRoom(lines: Element[]): void {
  showNumbers(lines);
  fit(lines);
  let tight = lines.filter(isTight);
  while (tight.length > 0) {
    const last = new Map(
      tight.map((line) => [line, numbersIn(line).findLast((one) => !one.hidden)]),
    );
    for (const number of last.values()) if (number) number.hidden = true;
    showNumbers(tight.filter((line) => !last.get(line)));
    fit(tight);
    tight = tight.filter((line) => last.get(line) && isTight(line));
  }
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
  for (const line of lines) {
    line.removeAttribute('data-broken');
    // Also a part that has gone before, and is now one that never does.
    for (const part of line.querySelectorAll<HTMLElement>('[hidden]')) part.hidden = false;
  }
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
  const [apart, wide] = [sunk.filter(isApart), lines.filter(isWide)];
  mark(apart, 'apart');
  mark(wide, 'wide');
  mark(lines.filter(isLow), 'low');
  mark(lines.filter(isClipped), 'clipped');
  const broken = lines.filter((line): line is HTMLElement => line.matches('[data-broken]'));
  const read = broken.map((line) => ({ line, room: roomAbove(line), lines: linesIn(line) }));
  for (const { line, room, lines } of read) {
    // The numbers leave their line then.
    line.style.setProperty('--lines', `${room === null ? lines : lines - 1}`);
    if (room === null) continue;
    mark([line], 'beside');
    line.style.setProperty('--room', `${room}px`);
  }
}

// Neither of the two says what the measuring itself does to a line, or it would run in a circle. One
// for all rows, so that a hundred of them are measured at once and laid out once.
const byWidth = new ResizeObserver((entries) => {
  const lines = entries.map(({ target }) => target);
  measure(lines);
  // The first rows stand there before their typeface, and a line is as wide with it as without.
  if (document.fonts.status === 'loading') void document.fonts.ready.then(() => measure(lines));
});

/** All ages change at once, and nearly every one only in its digits, which are all of the same width
 * there. Such a line has as much room as before, so nothing is asked of it. */
function isAgeAsWide({ target, oldValue }: MutationRecord): boolean {
  const [before, now] = [oldValue, target.textContent].map((text) => text?.replace(/\d/g, '0'));
  return target.parentElement?.localName === 'time' && before === now;
}

/** A part gets tighter also when only a number beside it grows. On which line it stands stays as it is,
 * or the rows below would move under her hand. */
const byWords = new MutationObserver((changes) => {
  const lines = changes
    .filter((change) => !isAgeAsWide(change))
    .map(({ target }) => lineAround(target));
  makeRoom([...new Set(lines)].filter((line) => line !== undefined));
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
  byWords.observe(line, { childList: true, characterDataOldValue: true, subtree: true });
  return () => {
    byWidth.unobserve(line);
    watched.delete(line);
  };
};
