import type { Attachment } from 'svelte/attachments';

const partsIn = (line: Element) => [...line.querySelectorAll<HTMLElement>('[data-whole]')];

function hideCut(parts: HTMLElement[]): void {
  const cut = parts.filter((part) => part.scrollWidth > part.clientWidth);
  for (const part of cut) part.hidden = true;
}

function measure(lines: Element[]): void {
  const parts = lines.flatMap(partsIn);
  for (const part of parts) part.hidden = false;
  const isLast = ({ dataset }: HTMLElement) => dataset.whole === 'last';
  hideCut(parts.filter((part) => !isLast(part)));
  hideCut(parts.filter(isLast));
}

const lineOf = new WeakMap<Element, Element>();

// One observer for all rows, so that a hundred of them are measured at once and laid out once.
const observer = new ResizeObserver((entries) => {
  const lines = [...new Set(entries.map(({ target }) => lineOf.get(target) ?? target))];
  measure(lines);
  // The first rows stand there before their typeface, and a line is as wide with it as without.
  if (document.fonts.status === 'loading') void document.fonts.ready.then(() => measure(lines));
});

/** In a line of this kind a part with `data-whole` stands whole or not at all. One with `last` goes
 * only if there is too little room even without the others. */
export const whole: Attachment = (line) => {
  // A part gets tighter also when only a number beside it grows.
  const watched = [line, ...partsIn(line)];
  for (const element of watched) {
    lineOf.set(element, line);
    observer.observe(element);
  }
  return () => watched.forEach((element) => observer.unobserve(element));
};
