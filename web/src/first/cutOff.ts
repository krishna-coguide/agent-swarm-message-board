// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Attachment } from 'svelte/attachments';

/** Lets a text be `most` high, or else ends it below the last line that has room as a whole in
 * `mostCut`. */
export function cutOff(
  most: number,
  tell: (isCut: boolean) => void,
  mostCut = most,
): Attachment<HTMLElement> {
  return (box) => {
    const [text] = box.children;
    if (!text) return;
    const dots = document.createElement('span');
    dots.textContent = '…';
    dots.ariaHidden = 'true';
    // It is drawn a moment later than it stands here, and anew when the room changes.
    const watch = new ResizeObserver(() => {
      const { top, height } = text.getBoundingClientRect();
      const isCut = height > most + 1;
      const lines = document.createRange();
      lines.selectNodeContents(text);
      const ends = [...lines.getClientRects()].map(({ bottom }) => bottom - top);
      const end = Math.max(0, ...ends.filter((end) => end <= mostCut + 1));
      box.style.maxHeight = `${isCut ? end : most + 1}px`;
      const last = isCut && lastWordIn(text, top + end + 1);
      if (last) {
        const { font, letterSpacing } = getComputedStyle(last.parent);
        const { right, top: high, height } = last.rect;
        Object.assign(dots.style, {
          position: 'absolute',
          top: `${high - top}px`,
          right: '0',
          left: `${right - text.getBoundingClientRect().left}px`,
          background: 'var(--ground)',
          font,
          letterSpacing,
          lineHeight: `${height}px`,
        });
        box.append(dots);
      } else dots.remove();
      tell(isCut);
    });
    box.style.position = 'relative';
    // From the start, or for a moment the table would be as high as the whole text.
    box.style.maxHeight = `${most + 1}px`;
    watch.observe(text);
    return () => {
      watch.disconnect();
      dots.remove();
    };
  };
}

/** The last whole word above `end` that has room for the dots behind it. Null where a paragraph ends
 * there. */
function lastWordIn(text: Element, end: number): { rect: DOMRect; parent: Element } | null {
  const { right } = text.getBoundingClientRect();
  const seen: { rect: DOMRect; parent: Element }[] = [];
  const nodes = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (nodes.nextNode()) {
    const node = nodes.currentNode as Text;
    const parent = node.parentElement ?? text;
    for (const { index, 0: word } of node.data.matchAll(/\S+/g)) {
      range.setStart(node, index);
      range.setEnd(node, index + word.length);
      const rect = range.getBoundingClientRect();
      if (rect.bottom <= end) {
        seen.push({ rect, parent });
        continue;
      }
      const last = seen.at(-1);
      // A line of code ends where it does.
      if (!last || last.parent.closest('pre') || blockOf(last.parent) !== blockOf(parent))
        return null;
      const dots = parseFloat(getComputedStyle(last.parent).fontSize);
      const isInLine = ({ rect }: typeof last) => rect.bottom > last.rect.top;
      return seen.findLast((one) => isInLine(one) && one.rect.right + dots <= right) ?? last;
    }
  }
  return null;
}

const blockOf = (element: Element) => element.closest('p, li, td, th, h1, h2, h3, h4, h5, h6');
