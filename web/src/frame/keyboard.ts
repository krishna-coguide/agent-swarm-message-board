// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { createSubscriber } from 'svelte/reactivity';

/** No keyboard is lower. Less is a bar of the browser that comes or goes. */
const LEAST_PX = 100;

/** What the keyboard of a phone leaves of the page, in px. */
export type Uncovered = { top: number; height: number; covered: number };

/** Null while no keyboard lies over the page, and while somebody has zoomed in. Neither the page
 * nor its units get smaller under a keyboard, and iOS pushes the page up besides. */
export function followKeyboard(): () => Uncovered | null {
  const view = window.visualViewport;
  if (!view) return () => null;
  const follow = createSubscriber((update) => {
    view.addEventListener('resize', update);
    view.addEventListener('scroll', update);
    return () => {
      view.removeEventListener('resize', update);
      view.removeEventListener('scroll', update);
    };
  });
  return () => {
    follow();
    const covered = document.documentElement.clientHeight - view.height;
    if (view.scale !== 1 || covered < LEAST_PX) return null;
    return { top: view.offsetTop, height: view.height, covered };
  };
}
