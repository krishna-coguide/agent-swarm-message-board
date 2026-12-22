// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { MediaQuery } from 'svelte/reactivity';

/** `middle` and `narrow` have the lists as a strip of birds, `narrow` with less room. */
export type Width = 'full' | 'middle' | 'narrow' | 'phone';

/** The only place that knows where the layout changes. Styles ask `data-width` of the window. */
export function followWidth(): () => Width {
  const phone = new MediaQuery('max-width: 760px');
  const narrow = new MediaQuery('max-width: 900px');
  const middle = new MediaQuery('max-width: 1279px');
  return () =>
    phone.current ? 'phone' : narrow.current ? 'narrow' : middle.current ? 'middle' : 'full';
}
