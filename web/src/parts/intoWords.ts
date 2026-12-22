// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Attachment } from 'svelte/attachments';

/** What a press belongs to by itself. */
export const OWN = 'a, button, input, label, textarea, [role="option"], [popover]';

/** Her own press into the words or beside them. The focus alone also comes without her. */
export function hearPress(hear: () => void): Attachment<HTMLElement> {
  return (frame) => {
    const press = ({ target }: MouseEvent) => {
      if (target instanceof Element && (target.closest('textarea') || !target.closest(OWN))) hear();
    };
    frame.addEventListener('click', press);
    return () => frame.removeEventListener('click', press);
  };
}

/** A press in here leaves the caret where it is, also one on nothing or on the scrollbar. */
export const keepFocus: Attachment<HTMLElement> = (frame) => {
  const stay = (event: MouseEvent) => event.preventDefault();
  frame.addEventListener('mousedown', stay);
  return () => frame.removeEventListener('mousedown', stay);
};

/** A press beside the words, anywhere in their frame, leads into them. Or whoever believes to be in
 * the field types single keys, and some of them vote. A frame in another one goes first. */
export function intoWords(focus: () => void): Attachment<HTMLElement> {
  return (frame) => {
    const press = (event: MouseEvent) => {
      const { target } = event;
      if (event.defaultPrevented || !(target instanceof Element) || target.closest(OWN)) return;
      // Something was marked, to be copied.
      if (getSelection()?.toString()) return;
      event.preventDefault();
      focus();
    };
    frame.addEventListener('click', press);
    return () => frame.removeEventListener('click', press);
  };
}
