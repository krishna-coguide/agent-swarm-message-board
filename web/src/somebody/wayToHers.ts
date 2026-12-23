// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { swarms } from '../remembered';
import { pageAt } from '../router';
import type { WayBack } from './way';

/** Behind her bird on the phone, if she opened this page from there, with her name as it stands there. `me`
 * is the one in the swarm she is in now: beside the feed of all it is that one. Null else, and after the
 * page was loaded anew: going there would load it once more, and stop whatever waits. */
export function wayToHers(me: string): WayBack | null {
  if (!('navigation' in window)) return null;
  const here = navigation.currentEntry?.index ?? 0;
  for (const entry of navigation.entries().slice(0, here).reverse()) {
    const state = entry.getState() as { over?: string[] } | undefined;
    const url = new URL(entry.url ?? location.href);
    if (state?.over?.includes('hers')) {
      if (!entry.sameDocument) return null;
      const page = pageAt(url);
      const known = 'swarm' in page && swarms().find(({ swarm }) => swarm === page.swarm);
      return { label: known ? known.name : me, go: () => void navigation.traverseTo(entry.key) };
    }
    // The same page with something else open in it.
    if (url.pathname !== location.pathname) return null;
  }
  return null;
}
