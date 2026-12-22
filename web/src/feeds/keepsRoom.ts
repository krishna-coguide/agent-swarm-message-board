// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Attachment } from 'svelte/attachments';

const LINE = 30;

/** One line more is free below its only child, and what stands under it stays where it is while the
 * child gets longer and shorter. If that needs more, the room grows once and stays so. */
export const keepsRoom: Attachment<HTMLElement> = (element) => {
  const child = element.firstElementChild;
  if (!child) return;
  const height = () => child.getBoundingClientRect().height;
  let room = height() + LINE;
  const keep = () => {
    room = Math.max(room, height());
    element.style.minHeight = `${room}px`;
  };
  keep();
  const watcher = new ResizeObserver(keep);
  watcher.observe(child);
  return () => {
    watcher.disconnect();
    element.style.minHeight = '';
  };
};
