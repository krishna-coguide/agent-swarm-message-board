// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

export const SEND_KEYS = /Mac|iP/.test(navigator.platform) ? '⌘ Enter' : 'Ctrl Enter';

/** A key for an input method, which puts a letter together. In Safari the Enter that ends this comes
 * when it is over, and only the number still says so. */
export const isForInput = ({ isComposing, keyCode }: KeyboardEvent) =>
  isComposing || keyCode === 229;

export const isInSearch = (event: KeyboardEvent) =>
  !isForInput(event) && event.target instanceof Element && event.target.matches('search input');

const isField = (target: EventTarget | null) =>
  target instanceof Element && target.matches('input, textarea, select');

/** The last thing she did was to write in a field. If it goes away under her hands, the rest of her
 * word would be single keys, and vote: so they rest until she does something else herself. */
let isWriting = false;
for (const type of ['pointerdown', 'click', 'popstate'])
  addEventListener(type, () => (isWriting = false), true);
addEventListener(
  'keydown',
  ({ key, target, ctrlKey, metaKey }) => {
    // Where a text has lines, Enter and the arrows belong to writing it.
    const hasLines = target instanceof HTMLTextAreaElement;
    const isLeaving =
      ['Escape', 'Tab'].includes(key) ||
      (key.startsWith('Arrow') && !hasLines) ||
      (key === 'Enter' && (hasLines ? ctrlKey || metaKey : isField(target)));
    if (isLeaving) isWriting = false;
    else if (isField(target)) isWriting = true;
  },
  true,
);

/** She has asked for a field that is not there yet, and her letters belong to it already. */
export function awaitField(): void {
  isWriting = true;
}

/** Not if she has done something else by now, or writes elsewhere. */
export const isFieldAwaited = () => isWriting && !isField(document.activeElement);

/** She writes somewhere else than in here, and the caret is to stay there. */
export const isWritingOutside = (box: HTMLElement) =>
  isField(document.activeElement) && !box.contains(document.activeElement);

/** What she reads before she sends it. While a file lies over it, it is out of sight and inert. */
const READ = '[data-part="text"].reading:not([inert] *)';

/** It lies over the page, and the keys belong to it. Asked at each key, and not kept. */
const isMenuOpen = () => document.querySelector(':popover-open') !== null;

/** Ctrl Enter, or a file she pastes, is meant for what she reads in `hers`, unless a menu lies over it.
 * A link, a button or a field outside of it does something itself on Enter. */
export const isForRead = ({ target }: Event, hers: string) =>
  !isMenuOpen() &&
  document.querySelector(`${hers} ${READ}`) !== null &&
  !(target instanceof Element && target.matches(`:is(a, button, input, textarea):not(${hers} *)`));

/** Under 'Read it' stands what she has not sent yet, and she may think that she still writes. Space
 * and the keys with longer names go on turning pages and leading out. */
const isLetterOverHers = (key: string) =>
  key.length === 1 && key !== ' ' && document.querySelector(READ) !== null;

/** Single keys rest while somebody types, also while an input method puts a letter together, letters
 * while she reads her own words, and while a menu is open all but the one that it shows. */
export const isTyping = (event: KeyboardEvent) =>
  isForInput(event) ||
  isField(event.target) ||
  isWriting ||
  isLetterOverHers(event.key) ||
  (event.key !== '?' && isMenuOpen());
