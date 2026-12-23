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

/** Two swarms give out the same numbers. */
export type OpenIn = { swarm: string; item: number };

export type Page =
  /** Without a swarm at `/enter`. */
  | { type: 'door'; swarm: string | null; isBack?: boolean }
  /** `file` says which file of the open item is read in its place, from 1. The Inbox is that of all
   * swarms, also beside one of them: `elsewhere` is open there, in another one, or what is `kept`. So is a
   * search if it `isInAll`. */
  | {
      type: 'window';
      swarm: string;
      view: View;
      file?: number;
      elsewhere?: OpenIn;
      kept?: string;
      isInAll?: boolean;
    }
  /** Every topic of the swarm. */
  | { type: 'topics'; swarm: string }
  /** `about` is the post that was open, for the topics it is on. `topic` is the one she stood in.
   * `sent` is a post of hers that is not stored yet, by its `id`. */
  | { type: 'new'; swarm: string; about: number | null; topic: string | null; sent: string | null }
  /** All swarms together. What is open beside the list says its swarm. */
  | {
      type: 'all';
      list: 'feed' | 'inbox';
      /** Empty if nothing is searched. */
      words: string;
      open: OpenIn | null;
      file?: number;
      /** A swarm of which no post is named: her own words in it are, if it is closed. */
      kept: string | null;
    }
  /** A new post while no swarm is open: its topic says which one it is for. `open` is what she was
   * reading, and `sent` a post of hers that is not stored yet, by its `id`. */
  | { type: 'newAmong'; open: { swarm: string; item: number } | null; sent: string | null }
  /** Somebody's page while she reads all swarms together. `item` is a sentence of his that is open. */
  | { type: 'person'; swarm: string; name: string; item: number | null; file?: number }
  /** Not even a swarm. */
  | { type: 'unknown'; lost: string };

/** `push` makes a step for Back. */
export type Go = (view: View, history: 'push' | 'replace') => void;

const NAME = '[a-z0-9-]+';
/** They name no swarm. What stands beside them says its own: `/?in=atlas&item=52`. */
const BARE = /^\/(?<inbox>inbox)?$/;
/** Of a post for which no swarm is chosen yet. */
const NEW = '/new';
/** Of somebody. The swarm in which he has that name stands beside it: `/by/heron?in=atlas`. */
const PERSON = new RegExp(`^/by/(?<name>${NAME})$`);
const IS_NAME = new RegExp(`^${NAME}$`);
const IN_SWARM = new RegExp(`^/s/(?<swarm>${NAME})/`);
const DOOR = new RegExp(`^/(?:s/(?<swarm>${NAME})/)?enter$`);
const BESIDE = new RegExp(`^/s/(?<swarm>${NAME})/(?:(?<topics>topics)|new)$`);
const FILE = new RegExp(`^/s/${NAME}/files/`);
/** Of hers. Both words of the house have an address without `feed/`. */
const FEED = `(?<following>following)|feed/(?!(?:following|inbox)$)(?<feed>${NAME})`;
const WINDOW = new RegExp(
  `^/s/(?<swarm>${NAME})/(?:(?<inbox>inbox)|(?<all>search)|topic/(?<topic>${NAME})|by/(?<author>${NAME})|${FEED})?$`,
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

/** An address without a swarm leads to the one that it names or else to the one that was open last, with
 * the same list and search. With several swarms (`mine`) the feed is a page of its own, of all of them. */
export function wayInto(url: URL, last: string | null, mine: readonly string[]): string | null {
  if (url.pathname === NEW) {
    if (mine.length > 1) return null;
    const [open, sent] = [openIn(url), url.searchParams.get('sent')];
    // Of one that is not hers nothing goes along. Without any it leads to that one's door.
    const swarm = last ?? open?.swarm;
    if (swarm === undefined) return '/enter';
    return sent
      ? sentPostIn(swarm, sent)
      : newPostIn(swarm, open?.swarm === swarm ? open.item : null);
  }
  const name = PERSON.exec(url.pathname)?.groups?.name;
  if (name) return intoPerson(name, url, mine);
  const open = openIn(url);
  const kept = keptIn(url);
  const at = open?.swarm ?? kept;
  const beside = WINDOW.exec(url.pathname)?.groups;
  // She has signed out of it, and none of its posts is asked for.
  if (kept !== null && mine.length > 0 && !mine.includes(kept)) {
    const without = new URL(url.pathname, url);
    return wayInto(without, last, mine) ?? without.pathname;
  }
  if (beside?.inbox && at !== null) {
    if (at !== beside.swarm && mine.length > 1 && mine.includes(at)) return null;
    const list = inboxOf(at, at, open?.item);
    return open ? withFile(list, url) : list;
  }
  if (beside?.all) {
    const words = url.searchParams.get('words') ?? '';
    const isHers = open === null || open.swarm === beside.swarm || mine.includes(open.swarm);
    if (words && mine.length > 1 && isHers) return null;
    // Without words nothing is searched, and with one swarm that one alone.
    const [swarm = '', item] = open
      ? [open.swarm, open.item]
      : [beside.swarm, numberIn(url, 'item')];
    const list = addressOf(swarm, { source: { type: 'swarm' }, words, item });
    return item === null ? list : withFile(list, url);
  }
  const bare = BARE.exec(url.pathname);
  if (!bare) return null;
  // One that is not hers has a door.
  if (mine.length > 1 && isAll(url) && (at === null || mine.includes(at))) return null;
  const named = url.searchParams.get('in');
  const isNamed = named !== null && IS_NAME.test(named);
  const swarm = isNamed ? named : last;
  if (swarm === null) return '/enter';
  const source = { type: bare.groups?.inbox ? 'inbox' : 'swarm' } as const;
  const words = url.searchParams.get('words') ?? '';
  // Alone it says nothing: each swarm has a number of its own.
  const item = isNamed ? numberIn(url, 'item') : null;
  const list = addressOf(swarm, { source, words, item });
  return item === null ? list : withFile(list, url);
}

function intoPerson(name: string, url: URL, mine: readonly string[]): string | null {
  const swarm = swarmIn(url) ?? (mine.length > 1 ? null : mine[0]);
  if (swarm === undefined) return '/enter';
  // Nobody can say who is meant. The search shows everybody of that name, each with his swarm.
  if (swarm === null) return besideAll(name);
  if (mine.length > 1 && mine.includes(swarm)) return null;
  const item = numberIn(url, 'item');
  const his = addressOf(swarm, { source: { type: 'author', name }, words: '', item });
  return item === null ? his : withFile(his, url);
}

function withFile(list: string, url: URL): string {
  const file = numberIn(url, 'file');
  return `${list}${file ? `&file=${file}` : ''}${url.hash}`;
}

/** The door for whoever has just signed out: it asks who comes back, and not for a new name. */
export const signInAt = (swarm: string) => `/s/${swarm}/enter?back`;

/** The feed or the Inbox of all swarms or a search through them, also with something open beside it. */
const isAll = (url: URL) =>
  BARE.test(url.pathname) && (openIn(url) || keptIn(url) || !url.searchParams.has('in'));

function swarmIn({ searchParams }: URL): string | null {
  const swarm = searchParams.get('in');
  return swarm !== null && IS_NAME.test(swarm) ? swarm : null;
}

/** Whether that swarm is closed, only the page knows. */
function keptIn({ searchParams }: URL): string | null {
  const swarm = searchParams.get('in');
  const isAlone = !searchParams.has('item') && !searchParams.get('words');
  return swarm !== null && IS_NAME.test(swarm) && isAlone ? swarm : null;
}

function openIn(url: URL): OpenIn | null {
  const [swarm, item] = [url.searchParams.get('in'), numberIn(url, 'item')];
  return swarm !== null && IS_NAME.test(swarm) && item ? { swarm, item } : null;
}

/** Without a swarm only the list. */
export function besideAll(
  words: string,
  swarm: string | null = null,
  item: number | null = null,
): string {
  const query = new URLSearchParams();
  if (words) query.set('words', words);
  if (swarm) query.set('in', swarm);
  if (swarm && item) query.set('item', String(item));
  return `/${query.size ? `?${query}` : ''}`;
}

/** The Inbox of all swarms, beside this one or beside none. What is open says its swarm if it is not
 * this one. */
export function inboxOf(
  within: string | null,
  swarm: string | null = null,
  item: number | null = null,
): string {
  const query = new URLSearchParams();
  if (swarm && swarm !== within) query.set('in', swarm);
  if (swarm && item) query.set('item', String(item));
  return `${within === null ? '' : `/s/${within}`}/inbox${query.size ? `?${query}` : ''}`;
}

/** A search through all swarms, while she stays in this one. What is open says its swarm if it is not this
 * one. */
export function searchIn(
  within: string,
  words: string,
  swarm: string | null = null,
  item: number | null = null,
): string {
  const query = new URLSearchParams({ words });
  if (swarm && swarm !== within) query.set('in', swarm);
  if (swarm && item) query.set('item', String(item));
  return `/s/${within}/search?${query}`;
}

export function pageAt(address: URL): Page {
  const url = wholeOf(address);
  const item = numberIn(url, 'item');
  if (isAll(url)) {
    const open = openIn(url);
    const words = url.searchParams.get('words') ?? '';
    const list = url.pathname === '/' || words ? 'feed' : 'inbox';
    const file = (open && numberIn(url, 'file')) ?? undefined;
    return { type: 'all', list, words, open, file, kept: keptIn(url) };
  }
  if (url.pathname === NEW)
    return { type: 'newAmong', open: openIn(url), sent: url.searchParams.get('sent') };
  const name = PERSON.exec(url.pathname)?.groups?.name;
  const his = swarmIn(url);
  if (name && his) {
    const file = (item && numberIn(url, 'file')) ?? undefined;
    return { type: 'person', swarm: his, name, item, file };
  }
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
    const elsewhere = window.inbox || window.all ? openIn(url) : null;
    const kept = window.inbox ? keptIn(url) : null;
    return {
      type: 'window',
      swarm: window.swarm,
      view: {
        source: sourceOf(window),
        words: url.searchParams.get('words') ?? '',
        item: elsewhere ? null : item,
      },
      file: (item && numberIn(url, 'file')) ?? undefined,
      ...(elsewhere && { elsewhere }),
      ...(kept && { kept }),
      ...(window.all && { isInAll: true }),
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
  const feed = groups.following ?? groups.feed;
  if (feed) return { type: 'subscription', name: feed };
  return { type: 'swarm' };
}

export function addressOf(swarm: string, { source, words, item }: View): string {
  const query = new URLSearchParams();
  if (words) query.set('words', words);
  if (item) query.set('item', String(item));
  return `/s/${swarm}/${pathOf(source)}${query.size ? `?${query}` : ''}`;
}

/** The same where all swarms are read together: whoever goes to somebody stays among them. */
export function addressAmong(swarm: string, view: View): string {
  const { source, words, item } = view;
  if (source.type !== 'author' || words) return addressOf(swarm, view);
  const query = new URLSearchParams({ in: swarm });
  if (item) query.set('item', String(item));
  return `/${pathOf(source)}?${query}`;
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

/** Beside what is open in the feed of all swarms. */
export const newPostAmong = (open: { swarm: string; item: number } | null): string =>
  open ? `${NEW}?${new URLSearchParams({ in: open.swarm, item: String(open.item) })}` : NEW;

/** One that was begun there. Its swarm is found by it. */
export const sentPostAmong = (id: string): string => `${NEW}?${new URLSearchParams({ sent: id })}`;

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
    case 'subscription':
      return source.name === 'following' ? 'following' : `feed/${source.name}`;
  }
}

/** What a step of `putInPlace` says of itself. She only passes the one, and stays at the other. */
const [PASSED, PUT] = ['passed', 'put'];

/** Shows links and Back without loading the page anew. Without the Navigation API the browser loads
 * it, which shows the same. `isPut`: she stays at this address, wherever it would lead whoever opens it.
 * Gives back what ends it. */
export function followLinks(show: (url: URL, isPut: boolean) => void): () => void {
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
      handler: async () => {
        if (event.info !== PASSED) show(new URL(event.destination.url), event.info === PUT);
      },
    });
  };
  // WebKit asks whether she wants to leave before it tells of a pressed link, also of one that stays on
  // the page. Led there by us it does not ask. Heard after the link's own handlers.
  const press = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element && event.target.closest('a');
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

/** For a link out of the door of a swarm. With one of these keys it opens elsewhere, as every link. */
export function pressOut(event: MouseEvent, address: string, swarm: string): void {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  void putInPlace(address, swarm);
}

/** In place of all she had open in that swarm last, which shows nothing else now, so that Back leads to
 * where she was before it. If that is `address` itself she goes back there: it would stand there twice.
 * On the way nothing is shown: of a swarm she has just left, that address would lead to the door. And with
 * one swarm left she is not led on into it, or its first post would open under her next letters. */
export async function putInPlace(address: string, swarm: string): Promise<void> {
  if (!('navigation' in window)) return goTo(address, 'replace');
  const { href } = new URL(address, location.href);
  const behind = navigation.entries().slice(0, navigation.currentEntry?.index);
  const isInside = ({ url, sameDocument }: NavigationHistoryEntry) => {
    const page = sameDocument && url !== null && pageAt(new URL(url));
    return page && 'swarm' in page && page.swarm === swarm;
  };
  const at = behind.findLastIndex((entry) => !isInside(entry));
  const [before, first] = [behind[at], behind[at + 1]];
  if (before?.sameDocument && before.url === href) {
    const { finished } = navigation.traverseTo(underneath(before).key, { info: PUT });
    if (await finished?.then(() => true).catch(() => false)) return;
  } else if (first)
    await navigation.traverseTo(first.key, { info: PASSED }).finished?.catch(() => {});
  // If that has come to nothing, she still gets out.
  navigation.navigate(address, { history: 'replace', info: PUT });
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
