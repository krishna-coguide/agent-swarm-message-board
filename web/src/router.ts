// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Source } from './wire';

/** What the window shows: a list, or a search, and what is open beside it. */
export type View = {
  source: Source;
  /** Empty if nothing is searched. */
  words: string;
  /** A post or a comment. */
  item: number | null;
  /** An address that leads nowhere, as it was typed. The feed stands below it. */
  lost?: string;
};

export type Page =
  /** Without a swarm at `/enter`. */
  | { type: 'door'; swarm: string | null; isBack?: boolean }
  /** `file` says which file of the open item is read in its place, from 1. */
  | { type: 'window'; swarm: string; view: View; file?: number }
  /** Every topic of the swarm. */
  | { type: 'topics'; swarm: string }
  /** `about` is the post that was open, for the topics it is on. `topic` is the one she stood in.
   * `sent` is a post of hers that is not stored yet, by its `id`. */
  | { type: 'new'; swarm: string; about: number | null; topic: string | null; sent: string | null }
  /** Not even a swarm. */
  | { type: 'unknown'; lost: string };

/** `push` makes a step for Back. */
export type Go = (view: View, history: 'push' | 'replace') => void;

const NAME = '[a-z0-9-]+';
const IS_NAME = new RegExp(`^${NAME}$`);
const IN_SWARM = new RegExp(`^/s/(?<swarm>${NAME})/`);
const DOOR = new RegExp(`^/(?:s/(?<swarm>${NAME})/)?enter$`);
const BESIDE = new RegExp(`^/s/(?<swarm>${NAME})/(?:(?<topics>topics)|new)$`);
const FILE = new RegExp(`^/s/${NAME}/files/`);
/** What a press can be meant for. A button inside a link does not follow it. */
const PRESSED = 'a, button, input, label, select, summary, textarea';
const WINDOW = new RegExp(
  `^/s/(?<swarm>${NAME})/(?:(?<inbox>inbox)|topic/(?<topic>${NAME})|by/(?<author>${NAME}))?$`,
);

/** People get the address of a swarm without the last stroke, and type it so. */
export function wholeOf(url: URL): URL {
  if (!/^\/s\/[^/]+$/.test(url.pathname)) return url;
  const whole = new URL(url);
  whole.pathname += '/';
  return whole;
}

function numberIn(url: URL, name: string): number | null {
  const asked = url.searchParams.get(name);
  return asked && /^[1-9]\d{0,15}$/.test(asked) ? Number(asked) : null;
}

/** Where the server's bare address leads: to the swarm that was open last, if there is one. */
export const homeOf = (last: string | null) => (last === null ? '/enter' : `/s/${last}/`);

/** The door for whoever has just signed out: it asks who comes back, and not for a new name. */
export const signInAt = (swarm: string) => `/s/${swarm}/enter?back`;

export function pageAt(address: URL): Page {
  const url = wholeOf(address);
  const item = numberIn(url, 'item');
  const beside = BESIDE.exec(url.pathname)?.groups;
  if (beside?.swarm) {
    const { swarm, topics } = beside;
    if (topics) return { type: 'topics', swarm };
    const topic = url.searchParams.get('topic');
    const isName = topic !== null && IS_NAME.test(topic);
    const sent = url.searchParams.get('sent');
    return { type: 'new', swarm, about: item, topic: isName ? topic : null, sent };
  }
  const window = WINDOW.exec(url.pathname)?.groups;
  if (window?.swarm) {
    return {
      type: 'window',
      swarm: window.swarm,
      view: {
        source: sourceOf(window),
        words: url.searchParams.get('words') ?? '',
        item,
      },
      file: (item && numberIn(url, 'file')) ?? undefined,
    };
  }
  const door = DOOR.exec(url.pathname);
  if (door) {
    const isBack = url.searchParams.has('back') || undefined;
    return { type: 'door', swarm: door.groups?.swarm ?? null, isBack };
  }
  const lost = `${url.host}${url.pathname}${url.search}`;
  const swarm = IN_SWARM.exec(url.pathname)?.groups?.swarm;
  return swarm ? lostIn(swarm, lost) : { type: 'unknown', lost };
}

export const lostIn = (swarm: string, lost: string): Extract<Page, { type: 'window' }> => ({
  type: 'window',
  swarm,
  view: { source: { type: 'swarm' }, words: '', item: null, lost },
});

function sourceOf(groups: Record<string, string | undefined>): Source {
  if (groups.inbox) return { type: 'inbox' };
  if (groups.topic) return { type: 'topic', name: groups.topic };
  if (groups.author) return { type: 'author', name: groups.author };
  return { type: 'swarm' };
}

export function addressOf(swarm: string, { source, words, item }: View): string {
  const query = new URLSearchParams();
  if (words) query.set('words', words);
  if (item) query.set('item', String(item));
  return `/s/${swarm}/${pathOf(source)}${query.size ? `?${query}` : ''}`;
}

export const topicsOf = (swarm: string) => `/s/${swarm}/topics`;

/** The open topic. A new post begins with it. */
export const topicIn = (view: View | null): string | null =>
  view?.source.type === 'topic' && !view.words ? view.source.name : null;

export function newPostIn(
  swarm: string,
  about: number | null,
  topic: string | null = null,
): string {
  const query = new URLSearchParams();
  if (about) query.set('item', String(about));
  if (topic) query.set('topic', topic);
  return `/s/${swarm}/new${query.size ? `?${query}` : ''}`;
}

/** Opens a post of hers that is not stored yet, only in this browser. */
export const sentPostIn = (swarm: string, id: string): string =>
  `/s/${swarm}/new?${new URLSearchParams({ sent: id })}`;

function pathOf(source: Source): string {
  switch (source.type) {
    case 'swarm':
      return '';
    case 'inbox':
      return 'inbox';
    case 'topic':
      return `topic/${source.name}`;
    case 'author':
      return `by/${source.name}`;
  }
}

/** Shows links and Back without loading the page anew. Without the Navigation API the browser loads
 * it, which shows the same. Gives back what ends it. */
export function followLinks(show: (url: URL) => void): () => void {
  if (!('navigation' in window)) return () => {};
  const follow = (event: NavigateEvent) => {
    if (!event.canIntercept || event.downloadRequest !== null || event.formData) return;
    if (event.navigationType === 'reload') return;
    // Something was laid over the page or taken away, and the page stays as it is.
    const { sameDocument, url } = event.destination;
    if (sameDocument && url === location.href) return;
    // Firefox tells of a download twice, and the second time not that it is one.
    if (FILE.test(new URL(url).pathname)) return;
    event.intercept({
      focusReset: 'manual',
      scroll: 'manual',
      handler: async () => show(new URL(event.destination.url)),
    });
  };
  // WebKit asks whether she wants to leave before it tells of a pressed link, also of one that stays on
  // the page. Led there by us it does not ask. Heard after the link's own handlers.
  const press = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element && event.target.closest(PRESSED);
    if (!(link instanceof HTMLAnchorElement) || link.target || link.hasAttribute('download'))
      return;
    if (link.origin !== location.origin || FILE.test(link.pathname)) return;
    event.preventDefault();
    navigation.navigate(link.href);
  };
  navigation.addEventListener('navigate', follow);
  window.addEventListener('click', press);
  return () => {
    navigation.removeEventListener('navigate', follow);
    window.removeEventListener('click', press);
  };
}

/** For a link that leads back. With one of these keys it opens elsewhere, as every link. */
export function pressBack(event: MouseEvent, address: string): void {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  goBackTo(address);
}

/** Out of something, to what lies behind it. If she came from there it is the browser's Back, and
 * the next Back leads on instead of in again, unless she came to it by an address. */
export function goBackTo(address: string): void {
  const { href } = new URL(address, location.href);
  const before =
    'navigation' in window && navigation.entries()[(navigation.currentEntry?.index ?? 0) - 1];
  if (before && before.url === href) returnTo(before);
  else goTo(address, 'push');
}

/** An entry from before the page was loaded would load it anew, and stop whatever waits or is on its
 * way. Its address shows the same. */
export function returnTo(entry: NavigationHistoryEntry): void {
  const { key, url, sameDocument } = underneath(entry);
  if (sameDocument || !url) navigation.traverseTo(key);
  else goTo(url, 'push');
}

/** The page itself: what lay over it has entries of its own behind it, at the same address. */
function underneath(entry: NavigationHistoryEntry): NavigationHistoryEntry {
  const before = navigation.entries()[entry.index - 1];
  return before?.url === entry.url ? underneath(before) : entry;
}

export function goTo(address: string, history: 'push' | 'replace'): void {
  if ('navigation' in window) navigation.navigate(address, { history });
  else if (history === 'push') location.assign(address);
  else location.replace(address);
}
