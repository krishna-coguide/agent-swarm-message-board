// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Attachment } from 'svelte/attachments';
import type { Standing, Typing } from './typing.svelte';

/** Says what is found out of sight, and goes there when she asks for it. Typing never moves the page. */
export class Going {
  constructor(
    private readonly typing: Typing,
    private readonly isAtHead: () => boolean,
    /** Under the field, and all that is found stands in it. */
    private readonly hasList: () => boolean,
    /** The line about the connection lies over the end of the box. */
    private readonly isCut: () => boolean,
  ) {}

  readonly follow: Attachment<HTMLElement> = (box) => {
    const { typing } = this;
    if (!typing.words.trim()) {
      typing.away = typing.onPage = null;
      typing.inSight = [];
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
    const look = () => {
      void this.isCut();
      const isNamed = (name: string) => !this.hasList() && typing.isUnsaid(name);
      typing.away = beyond(box, found, isNamed, (name) => typing.show?.(name));
      const seen = [...found].flatMap(([name, links]) => {
        const link = links.find((link) => isSeen(link, box));
        return link ? [[name, standingOf(link)] as const] : [];
      });
      if (String(seen) !== String(typing.inSight)) typing.inSight = seen;
    };
    // Also when only the light moves, or the line about the connection comes or goes. In `follow` it would
    // begin anew with what it has said itself.
    $effect(look);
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

const standingOf = (link: HTMLElement): Standing =>
  link.closest('.register') ? 'register' : 'above';

/** Its name is what she looks for. All else of it can be cut off. */
const nameOf = (link: HTMLElement) => (link.querySelector('.name') ?? link).getBoundingClientRect();

function isSeen(link: HTMLElement, box: HTMLElement): boolean {
  const { top, bottom } = nameOf(link);
  return top >= box.getBoundingClientRect().top && bottom <= lowerEdgeOf(box);
}

/** Of what can be seen. What lies over the end of the box is its `scroll-padding`. */
const lowerEdgeOf = (box: HTMLElement) =>
  box.getBoundingClientRect().bottom - (parseFloat(getComputedStyle(box).scrollPaddingBottom) || 0);

/** The top, if it can be seen from there, and else a third down from the edge. */
function placeFor(link: HTMLElement, box: HTMLElement): number {
  const from = nameOf(link).top - box.getBoundingClientRect().top + box.scrollTop;
  const inSight = lowerEdgeOf(box) - box.getBoundingClientRect().top;
  if (from + nameOf(link).height < inSight) return 0;
  return from - inSight * 0.3;
}

/** Counted is what lies where the arrow points. A name can stand on the page twice. `isNamed`: said by its
 * name if it is out of sight, since nothing else says it. */
function beyond(
  box: HTMLElement,
  found: Map<string, HTMLElement[]>,
  isNamed: (name: string) => boolean,
  show: (name: string) => void,
): Typing['away'] {
  const hidden = [...found].flatMap(([name, links]) => {
    if (links.some((link) => isSeen(link, box))) return [];
    return { name, isBelow: links.some((link) => nameOf(link).bottom > lowerEdgeOf(box)) };
  });
  const below = hidden.filter(({ isBelow }) => isBelow);
  const above = hidden.filter(({ isBelow }) => !isBelow);
  const lost = hidden.find(({ name }) => isNamed(name));
  const next = lost ?? below[0] ?? above.at(-1);
  if (!next) return null;
  const count = below.length || above.length;
  const says =
    lost || hidden.length === 1 ? next.name : `${count} ${next.isBelow ? 'below' : 'above'}`;
  return { says, arrow: next.isBelow ? '↓' : '↑', show: () => show(next.name) };
}
