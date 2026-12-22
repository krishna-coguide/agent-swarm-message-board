import type { Attachment } from 'svelte/attachments';

function measure(lines: Element[]): void {
  const parts = lines.flatMap((line) => [...line.querySelectorAll<HTMLElement>('[data-whole]')]);
  for (const part of parts) part.hidden = false;
  const cut = parts.filter((part) => part.scrollWidth > part.clientWidth);
  for (const part of cut) part.hidden = true;
}

// One observer for all rows, so that a hundred of them are measured at once and laid out once.
const observer = new ResizeObserver((entries) => {
  const lines = entries.map(({ target }) => target);
  measure(lines);
  // The first rows stand there before their typeface, and a line is as wide with it as without.
  if (document.fonts.status === 'loading') void document.fonts.ready.then(() => measure(lines));
});

/** In a line of this kind a part with `data-whole` stands whole or not at all. */
export const whole: Attachment = (line) => {
  observer.observe(line);
  return () => observer.unobserve(line);
};
