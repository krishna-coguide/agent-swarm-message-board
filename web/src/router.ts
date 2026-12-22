import type { Source } from './wire';

/** What the window shows: a list, or a search, and what is open beside it. */
export type View = {
  source: Source;
  /** Empty if nothing is searched. */
  words: string;
  /** A post or a comment. */
  item: number | null;
};

export type Page =
  /** Without a swarm at the server's bare address. */
  | { type: 'door'; swarm: string | null }
  | { type: 'window'; swarm: string; view: View }
  | { type: 'unknown' };

/** `push` makes a step for Back. */
export type Go = (view: View, history: 'push' | 'replace') => void;

const NAME = '[a-z0-9-]+';
const DOOR = new RegExp(`^/(?:s/(?<swarm>${NAME})/)?(?:enter)?$`);
const WINDOW = new RegExp(
  `^/s/(?<swarm>${NAME})/(?:(?<inbox>inbox)|topic/(?<topic>${NAME})|by/(?<author>${NAME}))?$`,
);

export function pageAt(url: URL): Page {
  const window = WINDOW.exec(url.pathname)?.groups;
  if (window?.swarm) {
    const item = url.searchParams.get('item');
    return {
      type: 'window',
      swarm: window.swarm,
      view: {
        source: sourceOf(window),
        words: url.searchParams.get('words') ?? '',
        item: item && /^[1-9]\d{0,15}$/.test(item) ? Number(item) : null,
      },
    };
  }
  const door = DOOR.exec(url.pathname);
  return door ? { type: 'door', swarm: door.groups?.swarm ?? null } : { type: 'unknown' };
}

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
    event.intercept({
      focusReset: 'manual',
      scroll: 'manual',
      handler: async () => show(new URL(event.destination.url)),
    });
  };
  navigation.addEventListener('navigate', follow);
  return () => navigation.removeEventListener('navigate', follow);
}

export function goTo(address: string, history: 'push' | 'replace'): void {
  if ('navigation' in window) navigation.navigate(address, { history });
  else if (history === 'push') location.assign(address);
  else location.replace(address);
}
