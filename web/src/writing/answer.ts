// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { BEAK_OPEN, boxOf, eased, mix, type Track, Way } from './way';

type Stands = {
  page: HTMLElement;
  /** Stands above, among those told, and stays there. */
  bird: Element;
  /** The same bird once more. It is on the page only while it walks. */
  walker: HTMLElement;
  /** The first answer, and the list it is in. */
  answer: HTMLElement;
  list: HTMLElement;
};

type Show = {
  /** In degrees. */
  beak: (open: number) => void;
  /** The line above says it. */
  said: () => void;
};

const smooth = (way: number) => (way < 0.5 ? 4 * way ** 3 : 1 - (2 - 2 * way) ** 3 / 2);

/** Whoever has answered steps out from behind the bird above, goes down beside the words and says
 * it there. It passes over none of them. */
export async function bringAnswer(stands: Stands, show: Show): Promise<void> {
  const { page, bird, walker, answer, list } = stands;
  const picture = walker.querySelector('svg');
  const place = answer.querySelector('svg');
  const said = [...answer.querySelectorAll<HTMLElement>('article > :not(svg)')];
  if (!picture || !place) return show.said();
  const from = boxOf(bird, page);
  const to = boxOf(place, page);

  let opening = 0;
  const at = { left: 0, top: 0, size: 0 };
  const tracks: Track[] = [
    { from: 0, to: 200, draw: (way) => (at.left = mix(from.left, to.left, smooth(way))) },
    { from: 60, to: 520, draw: (way) => (at.top = mix(from.top, to.top, smooth(way))) },
    {
      from: 0,
      to: 220,
      draw: (way) => (at.size = mix(from.right - from.left, to.right - to.left, smooth(way))),
    },
    {
      from: 0,
      to: 520,
      draw: () => {
        walker.style.transform = `translate(${at.left}px, ${at.top}px)`;
        picture.style.width = picture.style.height = `${at.size}px`;
      },
    },
    { from: 380, to: 620, draw: (way) => list.style.setProperty('--rule', `${eased(way)}`) },
    { from: 500, to: 600, draw: (way) => (opening = eased(way)) },
    {
      from: 840,
      to: 980,
      draw: (way) => show.beak(BEAK_OPEN * (opening - eased(way))),
    },
    {
      from: 540,
      to: 700,
      draw: (way) => {
        if (way > 0) show.said();
        for (const part of said) part.style.opacity = `${eased(way)}`;
      },
    },
  ];
  place.style.visibility = 'hidden';
  await new Way(tracks).run();
  place.style.visibility = '';
  list.style.removeProperty('--rule');
  for (const part of said) part.style.opacity = '';
}
