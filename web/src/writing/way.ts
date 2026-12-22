// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Box } from './sheet';

/** Draws a part of the way: 0 is where it began, 1 where it ends. */
export type Draw = (way: number) => void;
export type Track = { from: number; to: number; draw: Draw };

/** In degrees. */
export const BEAK_OPEN = 14;

export const mix = (from: number, to: number, way: number) => from + (to - from) * way;
export const eased = (way: number) => 1 - (1 - way) ** 3;
const wayAt = (ms: number, from: number, to: number) =>
  Math.min(1, Math.max(0, (ms - from) / (to - from)));

/** Runs by the clock, so that a slow machine leaves pictures out and is not late. Any key or press
 * ends it at once. */
export class Way {
  readonly #ended = new AbortController();
  readonly #tracks: Track[];

  constructor(tracks: Track[]) {
    this.#tracks = tracks;
    const options = { capture: true, signal: this.#ended.signal };
    addEventListener('keydown', () => this.#ended.abort(), options);
    addEventListener('pointerdown', () => this.#ended.abort(), options);
    this.#drawAt(0);
  }

  get ended(): AbortSignal {
    return this.#ended.signal;
  }

  add(track: Track): void {
    this.#tracks.push(track);
    this.#drawAt(0);
  }

  async run(): Promise<void> {
    const last = Math.max(...this.#tracks.map(({ to }) => to));
    await new Promise<void>((resolve) => {
      const end = () => {
        this.#drawAt(last);
        resolve();
      };
      if (this.ended.aborted) return end();
      this.ended.addEventListener('abort', end);
      let start: number | null = null;
      const draw = (now: number) => {
        if (this.ended.aborted) return;
        start ??= now;
        if (now - start >= last) return this.#ended.abort();
        this.#drawAt(now - start);
        requestAnimationFrame(draw);
      };
      requestAnimationFrame(draw);
    });
  }

  #drawAt(ms: number): void {
    for (const { from, to, draw } of this.#tracks) draw(wayAt(ms, from, to));
  }
}

export function boxOf(element: Element, area: HTMLElement): Box {
  const { left, top, right, bottom } = element.getBoundingClientRect();
  const { left: x, top: y } = area.getBoundingClientRect();
  return { left: left - x, top: top - y, right: right - x, bottom: bottom - y };
}

export function mixBox(from: Box, to: Box, way: number): Box {
  return {
    left: mix(from.left, to.left, way),
    top: mix(from.top, to.top, way),
    right: mix(from.right, to.right, way),
    bottom: mix(from.bottom, to.bottom, way),
  };
}

export const fade = (elements: HTMLElement[], opacity: number) => {
  for (const element of elements) element.style.opacity = opacity === 1 ? '' : `${opacity}`;
};

export function flight(from: Box, to: Box, bird: HTMLElement): Draw {
  bird.style.transformOrigin = '0 0';
  return (way) => {
    const at = mixBox(from, to, eased(way));
    const scale = (at.right - at.left) / (to.right - to.left);
    bird.style.transform = `translate(${at.left - to.left}px, ${at.top - to.top}px) scale(${scale})`;
  };
}
