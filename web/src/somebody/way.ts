// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { swarms } from '../remembered';
import { addressOf, besideAll, goTo, pageAt, returnTo } from '../router';
import { nameIn } from '../window/List.svelte';

export type WayBack = { label: string; go: () => void };

/** To the last place that was a list, as the browser remembers it, in this swarm or of all of them, but
 * from somebody's page not to him again. If there is none, to the feed with `item` open. No
 * `swarm`: in any, or else to the feed of all. */
export function wayBack(
  swarm: string | null,
  person: { swarm: string; name: string } | null = null,
  item: number | null = null,
): WayBack {
  const feed = { source: { type: 'swarm' }, words: '', item } as const;
  const isSeveral = swarms().length > 1;
  const toFeed = {
    label: swarm === null ? 'Feed' : nameIn(swarm, feed, isSeveral),
    go: () => goTo(swarm === null ? besideAll('') : addressOf(swarm, feed), 'push'),
  };
  if (!('navigation' in window)) return toFeed;
  const here = navigation.currentEntry?.index ?? 0;
  for (const entry of navigation.entries().slice(0, here).reverse()) {
    const page = pageAt(new URL(entry.url ?? location.href));
    const go = () => returnTo(entry);
    if (page.type === 'all' && isSeveral) {
      const list = page.list === 'inbox' ? 'Inbox' : 'Feed';
      const label = page.words ? 'Results' : list;
      return { label: page.open ? 'Post' : label, go };
    }
    if (page.type === 'person' && isSeveral) {
      if (page.swarm === person?.swarm && page.name === person.name) continue;
      return { label: page.item === null ? page.name : 'Post', go };
    }
    if (!('swarm' in page) || page.swarm === null) continue;
    if (swarm !== null && page.swarm !== swarm) continue;
    if (page.type === 'topics') return { label: 'All topics', go };
    if (page.type !== 'window') continue;
    const { source } = page.view;
    const opened = page.elsewhere ?? page.view.item;
    if (source.type === 'author' && source.name === person?.name && page.swarm === person.swarm)
      continue;
    return { label: opened === null ? nameIn(page.swarm, page.view, isSeveral) : 'Post', go };
  }
  return toFeed;
}
