// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Attachment } from 'svelte/attachments';
import { on } from 'svelte/events';

/** Two presses closer together are one. */
export const DOUBLE_MS = 500;

const closedUntil = new WeakMap<Node, number>();
/** For what comes where she may just have pressed: the pointer goes through it at first. */
export function letThrough(element: HTMLElement): void {
  const now = performance.now();
  // By itself it would begin with the last frame, long ago on a busy page, and be over too early.
  const closing = element.animate(
    { pointerEvents: ['none', 'none'] },
    { duration: DOUBLE_MS, fill: 'backwards' },
  );
  closing.startTime = now;
  closedUntil.set(element, now + DOUBLE_MS);
}
/** For what cannot be undone and comes under her hand: the second press of a double one does nothing,
 * by pointer or by key, and a key that is held down never does. */
export const notAtOnce: Attachment<HTMLElement> = (element) => {
  letThrough(element);
  return on(element, 'keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const isEarly = event.target instanceof Element && wasClosed(event.target, event.timeStamp);
    if (isEarly || event.repeat) event.preventDefault();
  });
};
/** By finger it is asked only when that is let go, and may be open by then. */
function wasClosed(element: Element | null, at: number, until = closedUntil): boolean {
  if (!element) return false;
  return (until.get(element) ?? 0) > at || wasClosed(element.parentElement, at, until);
}

/** After "Reload" only the page before this one knows of her first press, and if it is slow she presses
 * again. Until she has done something here, what is drawn takes none before she can have seen it, unless
 * it only leads somewhere. No style can do that: on a busy page it is over before the press is heard. */
const unseenUntil = new WeakMap<Node, number>();
const drawing = new MutationObserver((changes) => {
  const until = performance.now() + DOUBLE_MS;
  for (const { type, target, addedNodes } of changes)
    for (const drawn of type === 'attributes' ? [target] : addedNodes)
      unseenUntil.set(drawn, until);
});
const [load] = performance.getEntriesByType('navigation');
if (load instanceof PerformanceNavigationTiming && load.type === 'reload')
  drawing.observe(document, { childList: true, subtree: true, attributeFilter: ['disabled'] });
addEventListener('keydown', () => drawing.disconnect(), { capture: true, once: true });

/** Further away than a hand moves between the two. */
const ELSEWHERE_PX = 24;

/** A way leads somewhere, and nothing is lost by it. `data-acts` is ground that closes something. */
const WAY = 'a, [data-leads]';
const pressable = (at: Element | null) =>
  at?.closest<HTMLElement>(`button, ${WAY}, [data-acts]`) ?? null;

/** Also when it has been drawn anew in between, or the next one of its kind has moved up. */
function isSame(one: HTMLElement | null, other: HTMLElement | null): boolean {
  if (one === other) return one !== null;
  if (!one || !other || one.isConnected) return false;
  const [words, label] = [one.textContent.trim(), one.ariaLabel];
  return words ? words === other.textContent.trim() : label !== null && label === other.ariaLabel;
}

type Press = { at: number; x: number; y: number; focus: Element | null };
/** The last one that counted, and what it met. */
let last: Press & { on: HTMLElement | null } = {
  at: -DOUBLE_MS,
  x: 0,
  y: 0,
  focus: null,
  // Of a press that loaded the page: something that is gone.
  on: document.createElement('button'),
};
/** The one that is under way. */
let down: (Press & { isStray?: boolean }) | null = null;
let isAgain = false;

addEventListener(
  'pointerdown',
  ({ isPrimary, button, timeStamp: at, clientX: x, clientY: y }) => {
    if (isPrimary && button === 0) down = { at, x, y, focus: document.activeElement };
  },
  true,
);

// A finger that scrolls: no click comes of it, and it is no first press.
addEventListener(
  'pointercancel',
  () => {
    down = null;
    last.at = -DOUBLE_MS;
  },
  true,
);

const comesSecond = ({ at, x, y }: Press): boolean =>
  at - last.at < DOUBLE_MS && Math.hypot(x - last.x, y - last.y) < ELSEWHERE_PX;

/** The press under way is the second of a double one, whatever lies there by now. For whoever listens to
 * `pointerdown`: nothing holds that, and on empty ground an iPhone sends no click. */
export const isSecondPress = (): boolean => down !== null && comesSecond(down);

/** A second press within half a second near the first does nothing on something that was not there at the
 * first. On nothing it changed nothing, and from a way to the next one it goes on. */
function isStray(press: Press, target: Element | null): boolean {
  const on = pressable(target);
  const isSecond = comesSecond(press);
  isAgain = isSecond && isSame(last.on, on);
  if (wasClosed(target, press.at)) return true;
  if (target?.closest('input, textarea, select, label')) return false;
  if (on && !on.matches(WAY) && wasClosed(on, press.at, unseenUntil)) return true;
  if (!isSecond || isAgain) return false;
  const hasLed = press.focus !== last.focus && press.focus?.matches('input, textarea');
  const isDone = last.on?.matches(WAY) ? on !== null && !on.matches(WAY) : last.on !== null;
  // What the first one met still lies there: this one is for its neighbour.
  const isNeighbour = isSame(last.on, pressable(document.elementFromPoint(last.x, last.y)));
  return (isDone || hasLed === true) && !isNeighbour;
}

/** What a press meets the browser knows best, and says it only here: Safari gives a finger beside a button
 * to the button. */
function holdStray(event: MouseEvent): void {
  const { detail, button, timeStamp: at, clientX: x, clientY: y } = event;
  const target = event.target instanceof Element ? event.target : null;
  // Her finger may have been down before this page could hear of it.
  if (detail !== 0 && button === 0 && wasClosed(pressable(target), at, unseenUntil))
    down ??= { at, x, y, focus: document.activeElement };
  // A click of the keyboard, or of a voice, has no press.
  if (!down || detail === 0) {
    isAgain = false;
    return;
  }
  if (down.isStray === undefined) {
    down.isStray = isStray(down, target);
    // A third one is held against the first, too.
    const { on, focus } = down.isStray ? last : { on: pressable(target), focus: down.focus };
    last = { ...down, on, focus };
    if (!down.isStray && on) drawing.disconnect();
  }
  if (down.isStray) {
    event.preventDefault();
    event.stopPropagation();
  }
  if (event.type !== 'click') return;
  // What it leads to comes only now.
  last.at = event.timeStamp;
  down = null;
}
addEventListener('mousedown', holdStray, true);
addEventListener('click', holdStray, true);

/** For what one press does, or only gets ready to, and for a switch, where the second would take back what
 * the first has just done. The browser's own count leaves out a finger in Firefox and in Safari. */
export const isRepeated = () => isAgain;

/** On the button that sends, or opens a menu: a double click is one press too, and as `onmousedown` it does
 * not take the caret out of the field again. */
export function onlyFirst(event: MouseEvent): void {
  if (isRepeated()) event.preventDefault();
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
