// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { addressOf, goTo, pageAt, returnTo } from '../router';
import { nameOf } from '../window/List.svelte';

export type WayBack = { label: string; go: () => void };

/** To the last place in this swarm that was a list, as the browser remembers it, but from the page
 * of a name not to that name again. If there is none, to the feed with `item` open. */
export function wayBack(
  swarm: string,
  name: string | null = null,
  item: number | null = null,
): WayBack {
  const feed = { source: { type: 'swarm' }, words: '', item } as const;
  const toFeed = { label: nameOf(feed), go: () => goTo(addressOf(swarm, feed), 'push') };
  if (!('navigation' in window)) return toFeed;
  const here = navigation.currentEntry?.index ?? 0;
  for (const entry of navigation.entries().slice(0, here).reverse()) {
    const page = pageAt(new URL(entry.url ?? location.href));
    if (!('swarm' in page) || page.swarm !== swarm) continue;
    const go = () => returnTo(entry);
    if (page.type === 'topics') return { label: 'All topics', go };
    if (page.type !== 'window') continue;
    const { source, item: opened } = page.view;
    if (source.type === 'author' && source.name === name) continue;
    return { label: opened === null ? nameOf(page.view) : 'Post', go };
  }
  return toFeed;
}
