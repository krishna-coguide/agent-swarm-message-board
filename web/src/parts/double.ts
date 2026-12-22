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

/** `data-acts` is ground that closes something when it is pressed. */
const BUTTON = 'button, [data-acts]';
const buttonAt = ({ target }: Event) =>
  target instanceof Element ? target.closest<HTMLElement>(BUTTON) : null;
/** A way leads somewhere, and nothing is lost by it. */
function kindAt({ target }: Event): 'field' | 'way' | 'button' | null {
  const isIn = (what: string) => target instanceof Element && target.closest(what) !== null;
  if (isIn('input, textarea, select, label')) return 'field';
  return isIn('a, [data-leads]') ? 'way' : isIn(BUTTON) ? 'button' : null;
}

/** Also when it has been drawn anew in between, or the next one of its kind has moved up. */
function isSame(one: HTMLElement | null, other: HTMLElement | null): boolean {
  if (one === other) return one !== null;
  if (!one || !other || one.isConnected) return false;
  const [words, label] = [one.textContent.trim(), one.ariaLabel];
  return words ? words === other.textContent.trim() : label !== null && label === other.ariaLabel;
}

/** The last press, and what it was meant for. */
const last = {
  ...{ at: -DOUBLE_MS, x: 0, y: 0 },
  ...{ on: null as HTMLElement | null, kind: null as ReturnType<typeof kindAt> },
  /** Where the caret was before it. */
  focus: null as Element | null,
  /** The second of a double one, on the same button. */
  isRepeated: false,
  /** Or on something that has come under it only since the first. */
  isStray: false,
  isDown: false,
};

addEventListener(
  'pointerdown',
  (event) => {
    if (!event.isPrimary) return;
    const { timeStamp: at, clientX: x, clientY: y } = event;
    const on = buttonAt(event);
    const isSecond = at - last.at < DOUBLE_MS && Math.hypot(x - last.x, y - last.y) < ELSEWHERE_PX;
    const kind = kindAt(event);
    // A press on nothing changes nothing: what the next one meets was there before, and she has missed it.
    // From a way to the next one, or to a word that she marks, it goes on as well.
    const { activeElement: focus } = document;
    const hasLed = focus !== last.focus && focus?.matches('input, textarea');
    const isDone = last.kind === 'button' || (last.kind === 'way' && kind === 'button') || hasLed;
    const isRepeated = isSecond && isSame(last.on, on);
    const isStray = isSecond && isDone && kind !== 'field' && !isRepeated;
    // A third one is held against the first, too.
    if (!isStray) Object.assign(last, { on, kind, focus });
    Object.assign(last, { at, x, y, isRepeated, isStray, isDown: true });
  },
  true,
);

// A finger that scrolls: no click comes of it, and it is no first press.
addEventListener(
  'pointercancel',
  () => Object.assign(last, { at: -DOUBLE_MS, isDown: false }),
  true,
);

/** All that a press does belongs to what it met when it went down. By finger that comes only when it is
 * let go, and the browser then looks anew what lies there. A click of the keyboard has no press. */
function holdStray(event: MouseEvent): void {
  if (!last.isDown || event.detail === 0) return;
  if (event.type === 'click') last.isDown = false;
  const on = buttonAt(event);
  if (!last.isStray && (on === null || isSame(last.on, on))) return;
  event.preventDefault();
  event.stopPropagation();
}
addEventListener('mousedown', holdStray, true);
addEventListener('click', holdStray, true);

/** For what one press does, or only gets ready to. The browser's own count leaves out a finger in Firefox
 * and in Safari. */
export const isRepeated = ({ detail }: MouseEvent) => detail > 0 && last.isRepeated;

/** On the button that sends: a double click is one press too, and as `onmousedown` it does not take the
 * caret out of the field again. */
export function onlyFirst(event: MouseEvent): void {
  if (isRepeated(event)) event.preventDefault();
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
