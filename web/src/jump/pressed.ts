// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Attachment } from 'svelte/attachments';
import { on } from 'svelte/events';

/** On a blank she has pressed nothing, and rows come in its place. */
const WAYS = 'a, button, [data-blank]';
/** What it is for, also if it is drawn anew meanwhile. Of a button the words can change, and no two of them
 * stand there. */
const saysOf = (way: Element) => (way instanceof HTMLAnchorElement ? way.href : way.tagName);
/** Each with its place: it can move without another one coming. */
const allIn = (rows: HTMLElement) =>
  Array.from(rows.querySelectorAll(WAYS), (way) => {
    const { left, top } = way.getBoundingClientRect();
    return `${saysOf(way)} ${left} ${top}`;
  }).join(' ');

function wayIn(rows: HTMLElement, { target }: Event): string | null {
  const way = target instanceof Element ? target.closest(WAYS) : null;
  return way && rows.contains(way) ? saysOf(way) : null;
}

/** On what holds rows that an answer can change, also while she presses: once one of them has changed
 * or moved, a press is only for the row on which it went down. The browser gives that of a finger to whatever
 * lies there when it is let go. As long as all stand as they did the browser knows best: near the border of
 * two rows it can take the one for the press and the other for the click. One that went down beside the rows
 * counts, because WebKit gives it to the nearest, and so does a key, which has no press before it. */
export const onlyWhatLayThere: Attachment<HTMLElement> = (rows) => {
  let pressed: { way: string; all: string } | null = null;
  const capture = { capture: true };
  const ends = [
    on(
      window,
      'pointerdown',
      (event) => {
        const way = wayIn(rows, event);
        pressed = way === null ? null : { way, all: allIn(rows) };
      },
      capture,
    ),
    // She rolls the page, and no click comes of it.
    on(window, 'pointercancel', () => (pressed = null), capture),
    on(
      rows,
      'click',
      (event) => {
        const isOther =
          pressed !== null && wayIn(rows, event) !== pressed.way && allIn(rows) !== pressed.all;
        // It is used up, or it would be held against a click without a press.
        pressed = null;
        if (!isOther || event.detail === 0) return;
        event.preventDefault();
        event.stopPropagation();
      },
      capture,
    ),
  ];
  return () => ends.forEach((end) => end());
};
