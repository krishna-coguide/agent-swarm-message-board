import type { Attachment } from 'svelte/attachments';

const partsIn = (line: Element) => [...line.querySelectorAll<HTMLElement>('[data-whole]')];

function hideCut(parts: HTMLElement[]): void {
  const cut = parts.filter((part) => part.scrollWidth > part.clientWidth);
  for (const part of cut) part.hidden = true;
}

function fit(lines: Element[]): void {
  const parts = lines.flatMap(partsIn);
  for (const part of parts) part.hidden = false;
  const isLast = ({ dataset }: HTMLElement) => dataset.whole === 'last';
  hideCut(parts.filter((part) => !isLast(part)));
  hideCut(parts.filter(isLast));
}

/** A part of a pixel is enough for the dots, and `scrollWidth` is rounded. */
function isNameCut(line: Element): boolean {
  const name = line.querySelector('[data-breaks]');
  if (!name) return false;
  const text = new Range();
  text.selectNodeContents(name);
  return text.getBoundingClientRect().width - name.getBoundingClientRect().width > 0.02;
}

function measure(lines: Element[]): void {
  for (const line of lines) line.removeAttribute('data-broken');
  fit(lines);
  const broken = lines.filter(isNameCut);
  for (const line of broken) line.setAttribute('data-broken', '');
  fit(broken);
}

// Neither of the two says what the measuring itself does to a line, or it would run in a circle. One
// for all rows, so that a hundred of them are measured at once and laid out once.
const byWidth = new ResizeObserver((entries) => {
  const lines = entries.map(({ target }) => target);
  measure(lines);
  // The first rows stand there before their typeface, and a line is as wide with it as without.
  if (document.fonts.status === 'loading') void document.fonts.ready.then(() => measure(lines));
});

/** A part gets tighter also when only a number beside it grows. */
const byWords = new MutationObserver((changes) => {
  const lines = changes.map(({ target }) => lineAround(target));
  measure([...new Set(lines)].filter((line) => line !== undefined));
});

const watched = new WeakSet<Node>();

function lineAround(node: Node | null): Element | undefined {
  while (node && !watched.has(node)) node = node.parentNode;
  return node instanceof Element ? node : undefined;
}

/** In a line of this kind a part with `data-whole` stands whole or not at all. One with `last` goes
 * only if there is too little room even without the others. If a name with `data-breaks` is cut even
 * then, the line gets `data-broken`, and may take two: the second is padding, so that the line itself
 * keeps its size. */
export const whole: Attachment = (line) => {
  watched.add(line);
  byWidth.observe(line);
  byWords.observe(line, { childList: true, characterData: true, subtree: true });
  return () => {
    byWidth.unobserve(line);
    watched.delete(line);
  };
};
