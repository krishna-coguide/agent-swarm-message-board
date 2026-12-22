// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Attachment } from 'svelte/attachments';

/** Two presses closer together are one. */
export const DOUBLE_MS = 500;

/** For what cannot be undone and comes where she may just have pressed: the second press of a double
 * one goes through it. The keyboard's does not, so its focus belongs on what changes nothing. */
export const notAtOnce: Attachment<HTMLElement> = (element) => {
  element.animate({ pointerEvents: ['none', 'none'] }, DOUBLE_MS);
};

/** Further away than a hand moves between the two. */
const ELSEWHERE_PX = 24;

/** For a press that brings something under the pointer: the second one of a double press is for nothing
 * of it, takes nothing and leaves the caret where the first has put it. */
export function onlyOnce(first: MouseEvent): void {
  const swallow = (event: MouseEvent) => {
    const away = Math.hypot(event.clientX - first.clientX, event.clientY - first.clientY);
    if (away > ELSEWHERE_PX) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const signal = AbortSignal.timeout(DOUBLE_MS);
  window.addEventListener('mousedown', swallow, { capture: true, signal });
  window.addEventListener('click', swallow, { capture: true, signal });
}

/** On the button that sends: a double click is one press too, and as `onmousedown` it does not take the
 * caret out of the field again. */
export function onlyFirst(event: MouseEvent): void {
  if (event.detail > 1) event.preventDefault();
}

/** Whoever presses a button in the frame while she writes goes on writing, unless it leads elsewhere by
 * itself. Without the caret her next letters would be keys, and vote. Those of a form know it better. */
export const keepWriting: Attachment<HTMLElement> = (frame) => {
  let pressedAt = -DOUBLE_MS;
  const press = (event: MouseEvent) => {
    const { target, timeStamp } = event;
    const button = target instanceof Element && frame.contains(target) && target.closest('button');
    const isField = target instanceof Element && target.matches('input, textarea');
    // The second press of a double one may find something else there. By finger only Chromium counts
    // the two as one.
    const isSecond = timeStamp - pressedAt < DOUBLE_MS && !isField;
    const isPress = button ? !button.form : isSecond;
    if (button || isSecond) pressedAt = timeStamp;
    if (isPress && document.activeElement?.matches('textarea')) event.preventDefault();
  };
  window.addEventListener('mousedown', press);
  return () => window.removeEventListener('mousedown', press);
};
