// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Attachment } from 'svelte/attachments';

// What lies over a page has an entry of its own in the history, so that Back takes it away and not
// the page under it. The names of all that lies there stand in the entry. Of a step to another page
// WebKit tells, and lets that be made, before `history.state` is right.
const laid = (): string[] => {
  const state = 'navigation' in window ? navigation.currentEntry?.getState() : history.state;
  return coming ?? (state as { over?: string[] } | null | undefined)?.over ?? [];
};
/** A new entry is told of before anything can stand in it. */
let coming: string[] | null = null;

export const liesOver = (name: string): boolean => laid().includes(name);

export const isCovered = (): boolean => laid().length > 0;

export function layOver(name: string): void {
  if (liesOver(name)) return;
  coming = [...laid(), name];
  const state = { over: coming };
  history.pushState(state, '');
  window.navigation?.updateCurrentEntry({ state });
  coming = null;
}

/** Goes back to the page under all of it. Whoever laid it hears of that. */
export function clearOver(): void {
  if (laid().length > 0) history.go(-laid().length);
}

/** Calls with every step in the history, and with every new address. Gives back what ends it. */
export function followOver(then: () => void): () => void {
  const [target, type] =
    'navigation' in window ? [navigation, 'currententrychange'] : [window, 'popstate'];
  target.addEventListener(type, then);
  return () => target.removeEventListener(type, then);
}

/** Lays something over the page that `close` takes away. Gives back what is called once it is gone,
 * whoever has closed it. */
export function lay(close: () => void): () => void {
  // Loaded anew, the page finds old entries, and must not take them for its own.
  const name = String(Math.random());
  layOver(name);
  const end = followOver(() => {
    if (!liesOver(name)) close();
  });
  return () => {
    end();
    if (liesOver(name)) history.back();
  };
}

export const popoverOver: Attachment<HTMLElement> = (element) => {
  let gone: (() => void) | null = null;
  // At once, or Back could be pressed after it is seen and before its entry stands there.
  const open = ({ newState }: ToggleEvent) => {
    if (newState === 'open') gone ??= lay(() => element.hidePopover());
  };
  // A moment later, or going back would undo the link beside it whose press has closed it.
  const close = ({ newState }: ToggleEvent) => {
    if (newState === 'open') return;
    gone?.();
    gone = null;
  };
  element.addEventListener('beforetoggle', open);
  element.addEventListener('toggle', close);
  return () => {
    element.removeEventListener('beforetoggle', open);
    element.removeEventListener('toggle', close);
    gone?.();
  };
};
