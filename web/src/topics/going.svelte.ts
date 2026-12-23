// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Attachment } from 'svelte/attachments';
import type { Typing } from './typing.svelte';

/** On the phone the last hit stands so far above the field. */
const ABOVE_FIELD = 12;

/** Brings the box that scrolls to what somebody types, and back when nothing is typed any more. */
export class Going {
  /** Where the box stood before the first letter. */
  private before: number | null = null;

  constructor(
    private readonly typing: Typing,
    private readonly isPhone: () => boolean,
    private readonly isAtHead: () => boolean,
    /** The line about the connection lies over the end of the box. */
    private readonly isCut: () => boolean,
  ) {}

  readonly follow: Attachment<HTMLElement> = (box) => {
    const { hits, best } = this.typing;
    if (!this.typing.words.trim()) {
      if (this.before !== null) box.scrollTop = this.before;
      this.before = null;
      return;
    }
    this.before ??= box.scrollTop;
    const links = [...box.querySelectorAll<HTMLElement>('[data-topic]')];
    const placesOf = (name: string) => links.filter(({ dataset }) => dataset.topic === name);
    // One that is too old seldom stands on the page.
    const name = best && [best, ...hits].find((name) => placesOf(name).length);
    const [first, last] = name ? [placesOf(name)[0], placesOf(name).at(-1)] : [];
    if (!first || !last) {
      box.scrollTop = 0;
      return;
    }
    const isHit = ({ dataset }: HTMLElement) => hits.includes(dataset.topic ?? '');
    if (!this.isPhone()) {
      box.scrollTop = placeFor(first, box);
      // Under one letter there can be more names than fit.
      first.scrollIntoView({ block: 'nearest' });
      if (!this.isAtHead()) return;
      const found = Map.groupBy(links.filter(isHit), ({ dataset }) => dataset.topic ?? '');
      this.typing.onPage = [...found.keys()];
      return this.look(box, () => beyond(box, found, (name) => this.typing.light(name)));
    }
    // The list stands below everything else, so the last one of a name is the one in it.
    const letter = links.filter((link) => isHit(link) && sectionOf(link) === sectionOf(last));
    const lowest = Math.max(...letter.map((link) => link.getBoundingClientRect().bottom));
    box.scrollTop += lowest - lowerEdgeOf(box) + ABOVE_FIELD;
    const listed = hits.flatMap((name) => placesOf(name).at(-1) ?? []);
    return this.look(box, () => awayOf(box, listed));
  };

  private look(box: HTMLElement, away: () => Typing['away']): () => void {
    const look = () => (this.typing.away = away());
    // Not in `follow`, which would take her back to the first hit when the line comes or goes.
    $effect(() => {
      void this.isCut();
      look();
    });
    box.addEventListener('scroll', look);
    return () => {
      box.removeEventListener('scroll', look);
      this.typing.away = null;
      this.typing.onPage = null;
    };
  }
}

const sectionOf = (link: HTMLElement) => link.closest('section');

/** Of what can be seen. What lies over the end of the box is its `scroll-padding`. */
const lowerEdgeOf = (box: HTMLElement) =>
  box.getBoundingClientRect().bottom - (parseFloat(getComputedStyle(box).scrollPaddingBottom) || 0);

/** The top, if it can be seen from there, and else a third down from the edge. */
function placeFor(link: HTMLElement, box: HTMLElement): number {
  const from = (element: HTMLElement) =>
    element.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
  const inSight = lowerEdgeOf(box) - box.getBoundingClientRect().top;
  if (from(link) + link.offsetHeight < inSight) return 0;
  const letter = sectionOf(link);
  return from(letter && box.contains(letter) ? letter : link) - box.clientHeight * 0.3;
}

/** Counted is what lies where the arrow points. A name can stand on the page twice. */
function beyond(
  box: HTMLElement,
  found: Map<string, HTMLElement[]>,
  light: (name: string) => void,
): Typing['away'] {
  const [{ top }, bottom] = [box.getBoundingClientRect(), lowerEdgeOf(box)];
  const hidden = [...found].flatMap(([name, links]) => {
    const places = links.map((link) => link.getBoundingClientRect());
    const isSeen = places.some((at) => at.top >= top && at.bottom <= bottom);
    return isSeen ? [] : { name, isBelow: places.some((at) => at.bottom > bottom) };
  });
  const below = hidden.filter(({ isBelow }) => isBelow);
  const above = hidden.filter(({ isBelow }) => !isBelow);
  const next = below[0] ?? above.at(-1);
  if (!next) return null;
  const count = below.length || above.length;
  const says = hidden.length === 1 ? next.name : `${count} ${next.isBelow ? 'below' : 'above'}`;
  return { says, arrow: next.isBelow ? '↓' : '↑', show: () => light(next.name) };
}

function awayOf(box: HTMLElement, listed: HTMLElement[]): Typing['away'] {
  const [{ top }, bottom] = [box.getBoundingClientRect(), lowerEdgeOf(box)];
  const edges = listed.map((link) => ({ link, at: link.getBoundingClientRect() }));
  const above = edges.filter(({ at }) => at.top < top).sort((a, b) => a.at.top - b.at.top);
  const below = edges.filter(({ at }) => at.bottom > bottom).sort((a, b) => a.at.top - b.at.top);
  const next = above.at(-1) ?? below[0];
  if (!next) return null;
  const count = above.length + below.length;
  const arrow = above.length ? '↑' : '↓';
  let says = `${count} more`;
  if (count === 1) says = next.link.dataset.topic ?? '';
  else if (!below.length) says = `${count} further up`;
  else if (!above.length) says = `${count} further down`;
  return {
    says,
    arrow,
    show: () => next.link.scrollIntoView({ block: 'center', behavior: 'smooth' }),
  };
}
