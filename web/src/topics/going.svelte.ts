// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Attachment } from 'svelte/attachments';
import type { Typing } from './typing.svelte';

/** Says what is found out of sight, and goes there when she asks for it. Typing never moves the page. */
export class Going {
  constructor(
    private readonly typing: Typing,
    private readonly isAtHead: () => boolean,
  ) {}

  readonly follow: Attachment<HTMLElement> = (box) => {
    const { typing } = this;
    if (!typing.words.trim()) {
      typing.away = typing.onPage = null;
      return;
    }
    const { hits } = typing;
    const links = [...box.querySelectorAll<HTMLElement>('[data-topic]')].filter(({ dataset }) =>
      hits.includes(dataset.topic ?? ''),
    );
    const found = Map.groupBy(links, ({ dataset }) => dataset.topic ?? '');
    typing.onPage = this.isAtHead() ? [...found.keys()] : null;
    typing.show = (name) => {
      const places = found.get(name) ?? [];
      const [first] = places;
      if (!first || places.some((link) => isSeen(link, box))) return;
      const below = places.find((link) => nameOf(link).bottom > lowerEdgeOf(box));
      box.scrollTop = placeFor(below ?? first, box);
    };
    const look = () => (typing.away = beyond(box, found, (name) => typing.show?.(name)));
    // Also when the keyboard of a phone comes.
    const byHeight = new ResizeObserver(look);
    byHeight.observe(box);
    box.addEventListener('scroll', look, { passive: true });
    return () => {
      byHeight.disconnect();
      box.removeEventListener('scroll', look);
      // The rest stays until it is known anew, or what she presses would be gone for a moment.
      typing.show = null;
    };
  };
}

const lowerEdgeOf = (box: HTMLElement) => box.getBoundingClientRect().bottom;

/** Its name is what she looks for. All else of it can be cut off. */
const nameOf = (link: HTMLElement) => (link.querySelector('.name') ?? link).getBoundingClientRect();

function isSeen(link: HTMLElement, box: HTMLElement): boolean {
  const { top, bottom } = nameOf(link);
  return top >= box.getBoundingClientRect().top && bottom <= lowerEdgeOf(box);
}

/** The top, if it can be seen from there, and else a third down from the edge. */
function placeFor(link: HTMLElement, box: HTMLElement): number {
  const from = nameOf(link).top - box.getBoundingClientRect().top + box.scrollTop;
  if (from + nameOf(link).height < box.clientHeight) return 0;
  return from - box.clientHeight * 0.3;
}

/** Counted is what lies where the arrow points. A name can stand on the page twice. */
function beyond(
  box: HTMLElement,
  found: Map<string, HTMLElement[]>,
  show: (name: string) => void,
): Typing['away'] {
  const hidden = [...found].flatMap(([name, links]) => {
    if (links.some((link) => isSeen(link, box))) return [];
    return { name, isBelow: links.some((link) => nameOf(link).bottom > lowerEdgeOf(box)) };
  });
  const below = hidden.filter(({ isBelow }) => isBelow);
  const above = hidden.filter(({ isBelow }) => !isBelow);
  const next = below[0] ?? above.at(-1);
  if (!next) return null;
  const count = below.length || above.length;
  const says = hidden.length === 1 ? next.name : `${count} ${next.isBelow ? 'below' : 'above'}`;
  return { says, arrow: next.isBelow ? '↓' : '↑', show: () => show(next.name) };
}
