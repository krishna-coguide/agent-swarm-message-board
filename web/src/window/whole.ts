import type { Attachment } from 'svelte/attachments';

// One observer for all rows, so that a hundred of them are measured at once and laid out once.
const observer = new ResizeObserver((entries) => {
  const parts = entries.flatMap(({ target }) => [
    ...target.querySelectorAll<HTMLElement>('[data-whole]'),
  ]);
  for (const part of parts) part.hidden = false;
  const cut = parts.filter((part) => part.scrollWidth > part.clientWidth);
  for (const part of cut) part.hidden = true;
});

/** In a line of this kind a part with `data-whole` stands whole or not at all. */
export const whole: Attachment = (line) => {
  observer.observe(line);
  return () => observer.unobserve(line);
};
