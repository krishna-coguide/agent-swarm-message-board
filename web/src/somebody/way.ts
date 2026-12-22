import { addressOf, goTo, pageAt, underneath } from '../router';
import { nameOf } from '../window/List.svelte';

export type WayBack = { label: string; go: () => void };

/** From the page of a name to the last place in this swarm that was not this name, as the browser
 * remembers it. If there is none, to the feed. */
export function wayBack(swarm: string, name: string): WayBack {
  const feed = { source: { type: 'swarm' }, words: '', item: null } as const;
  const toFeed = { label: nameOf(feed), go: () => goTo(addressOf(swarm, feed), 'push') };
  if (!('navigation' in window)) return toFeed;
  const here = navigation.currentEntry?.index ?? 0;
  for (const entry of navigation.entries().slice(0, here).reverse()) {
    const page = pageAt(new URL(entry.url ?? location.href));
    if (!('swarm' in page) || page.swarm !== swarm) continue;
    const go = () => void navigation.traverseTo(underneath(entry).key);
    if (page.type === 'topics') return { label: 'All topics', go };
    if (page.type !== 'window') continue;
    const { source, item } = page.view;
    if (source.type === 'author' && source.name === name) continue;
    return { label: item === null ? nameOf(page.view) : 'Post', go };
  }
  return toFeed;
}
