// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { swarms } from '../remembered';
import { addressOf, goTo, pageAt, returnTo } from '../router';
import { nameIn } from '../window/List.svelte';

export type WayBack = { label: string; go: () => void };

/** To the last place that was a list, as the browser remembers it, in this swarm or of all of them, but
 * from the page of a name not to that name again. If there is none, to the feed with `item` open. */
export function wayBack(
  swarm: string,
  name: string | null = null,
  item: number | null = null,
): WayBack {
  const feed = { source: { type: 'swarm' }, words: '', item } as const;
  const isSeveral = swarms().length > 1;
  const toFeed = {
    label: nameIn(swarm, feed, isSeveral),
    go: () => goTo(addressOf(swarm, feed), 'push'),
  };
  if (!('navigation' in window)) return toFeed;
  const here = navigation.currentEntry?.index ?? 0;
  for (const entry of navigation.entries().slice(0, here).reverse()) {
    const page = pageAt(new URL(entry.url ?? location.href));
    const go = () => returnTo(entry);
    if (page.type === 'all' && isSeveral) {
      const label = page.words ? 'Results' : 'Feed';
      return { label: page.open ? 'Post' : label, go };
    }
    if (!('swarm' in page) || page.swarm !== swarm) continue;
    if (page.type === 'topics') return { label: 'All topics', go };
    if (page.type !== 'window') continue;
    const { source, item: opened } = page.view;
    if (source.type === 'author' && source.name === name) continue;
    return { label: opened === null ? nameIn(swarm, page.view, isSeveral) : 'Post', go };
  }
  return toFeed;
}
