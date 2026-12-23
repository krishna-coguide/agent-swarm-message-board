// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { untrack } from 'svelte';

/** Makes the page long enough to be scrolled so far. */
export function makeRoom(box: Element, room: HTMLElement, wanted: number): void {
  // Not from the height that can be scrolled: that is never less than the box.
  const end = room.getBoundingClientRect().top - box.getBoundingClientRect().top;
  const below = parseFloat(getComputedStyle(box).paddingBottom);
  const most = end + box.scrollTop + below - box.clientHeight;
  room.style.height = `${Math.max(wanted - most, 0)}px`;
}

/** Brings one comment into sight and, once the reader has done something, keeps it where it stands
 * on the screen, whatever comes in above it or is drawn late. A browser does so only once the
 * page is scrolled. `room` lies below the comments: without it the page could not scroll far enough
 * when little stands under the comment. Once `isSeen` it stays where it is from the beginning. */
export function hold(
  comments: HTMLElement,
  room: HTMLElement,
  item: number,
  isOn: () => boolean,
  isSeen: () => boolean,
) {
  const box = comments.parentElement;
  if (!box) return;
  const leaving = new AbortController();
  const { signal } = leaving;

  const find = () =>
    isOn() ? comments.querySelector<HTMLElement>(`[data-comment="${item}"]`) : null;

  // She may have gone elsewhere before it began.
  let isOpening = box.scrollTop <= 0;
  // Where it stands in the page and on the screen.
  let top = isOpening ? 0 : (untrack(find)?.offsetTop ?? 0);
  let place = top - box.scrollTop;
  let width = box.clientWidth;

  for (const type of ['pointerdown', 'keydown', 'wheel'])
    addEventListener(type, () => (isOpening = false), { capture: true, passive: true, signal });

  // The text of the post above it, for which she can ask.
  const text = box.querySelector('.text');
  /** What stands in the place of that text until it comes is out of sight. */
  let isPast = false;

  // If the comment stands elsewhere in the page than before, something came in and the browser cut
  // the scrolling short. That was not the reader, and it is put right below.
  const follow = () => {
    const bars = text?.querySelector('.bars')?.getBoundingClientRect();
    if (bars) isPast = bars.bottom <= box.getBoundingClientRect().top;
    if (find()?.offsetTop === top) place = top - box.scrollTop;
  };
  box.addEventListener('scroll', follow, { passive: true, signal });

  const watcher = new ResizeObserver((entries) => {
    const held = find();
    if (!held) return;
    // She reads the text from its beginning, so the comment goes down. Not if she reads or writes
    // something else by then, nor if it is the width that has changed.
    const makesWay =
      !isPast &&
      !document.activeElement?.matches('textarea') &&
      entries.some(({ target }) => target === text) &&
      box.clientWidth === width;
    if (isOpening) {
      if (!isSeen()) held.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    } else if (!makesWay) {
      const wanted = held.offsetTop - place;
      makeRoom(box, room, wanted);
      // What comes in below moves nothing, and must not stop a scrolling that is under way.
      if (held.offsetTop !== top) box.scrollTo({ top: wanted, behavior: 'instant' });
    }
    top = held.offsetTop;
    place = top - box.scrollTop;
    width = box.clientWidth;
  });
  watcher.observe(comments);
  if (text) watcher.observe(text);

  // A text can be shorter than the bars that stood for it, and at the end of the page the browser
  // then cuts the scrolling. That was not the reader either, but once the next text has come nobody
  // can tell.
  const texts = new MutationObserver(() => {
    const wanted = top - place;
    if (!find() || wanted <= box.scrollHeight - box.clientHeight + 1) return;
    makeRoom(box, room, wanted);
    box.scrollTo({ top: wanted, behavior: 'instant' });
  });
  if (isSeen()) texts.observe(comments, { childList: true, subtree: true });

  return () => {
    leaving.abort();
    watcher.disconnect();
    texts.disconnect();
  };
}
