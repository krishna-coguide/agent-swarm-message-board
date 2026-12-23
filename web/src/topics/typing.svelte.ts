// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board } from '../board/board';
import { isForInput } from '../parts/keys';
import type { Topic } from '../wire';
import { found } from './places';

/** So long nobody has pressed a key: a name is whole then, and only that is asked for. */
const REST_MS = 300;

/** So many names stand under the field. */
const SHOWN = 3;

/** What the page shows while somebody types. */
type Shown = {
  readonly topics: readonly Topic[];
  /** Also those that the server did not send. */
  readonly total: number;
  readonly talking: readonly Topic[];
  /** Where something is new for her. */
  readonly news: readonly string[];
};

type Ways = { open: (topic: string) => void; search: (words: string) => void };

/** The one field "Search" while Topics is open: it finds topics first and posts second. */
export class Typing {
  words = $state('');
  /** Where no names stand under the field: what is found and out of sight, and the way there. */
  away = $state.raw<{ says: string; arrow: '↑' | '↓'; show: () => void } | null>(null);
  /** The typed name, if only the server can say whether there is a topic so old. */
  private readonly asksFor = $derived.by(() => {
    const shown = this.shown();
    const name = this.words.trim().toLowerCase();
    if (!shown || shown.topics.length >= shown.total) return null;
    if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) return null;
    return shown.topics.some((topic) => topic.name === name) ? null : name;
  });
  /** What the server says to that. */
  private isThere = $state<boolean | null>(null);
  /** A topic so old that the list of all does not have it. */
  private readonly older = $derived(this.isThere ? this.asksFor : null);
  /** That, unless it stands on the page: whoever follows it can have something new there. */
  readonly beside = $derived.by(() => {
    const isOnPage = this.older !== null && this.shown()?.news.includes(this.older);
    return isOnPage ? null : this.older;
  });
  private asking = new AbortController();
  private asked = Promise.resolve();
  /** An Enter that waits for the answer. Only the last one counts, and any other key ends it,
   * and so does a line that breaks. */
  wish: object | null = null;
  /** The best one first. */
  readonly hits = $derived.by(() => {
    const { topics, talking } = this.shown() ?? { topics: [], talking: [] };
    const hits = found(
      topics.map(({ name }) => name),
      this.words,
      (name) => talking.some((topic) => topic.name === name),
    );
    return this.older === null ? hits : [this.older, ...hits];
  });
  readonly under = $derived.by(() => {
    const first = this.hits.slice(0, SHOWN);
    const { best } = this;
    // What is lit stays in sight when an older one comes above it.
    return !best || first.includes(best) ? first : [...first.slice(0, -1), best];
  });
  /** With the field at the head of the page: what is found, in the order in which it stands there. */
  onPage = $state.raw<string[] | null>(null);
  /** What the arrows have reached. */
  private reached = $state.raw<{ name: string | null } | null>(null);
  readonly canSearch = $derived.by(() => this.board.offlineSince === null);
  /** Nothing fits, and nobody can say yet that no topic is called so. */
  readonly isUnsure = $derived.by(() => {
    const isOpen = !this.shown() || (this.asksFor !== null && this.isThere === null);
    return isOpen && this.hits.length === 0;
  });
  /** The name that is lit, and that Enter opens. Null if it is "Search posts", or nothing is typed.
   * Undefined as long as nobody knows. */
  readonly best = $derived.by(() => {
    if (this.reached) return this.reached.name;
    return this.hits[0] ?? (this.isUnsure ? undefined : null);
  });

  constructor(
    private readonly board: Board,
    /** Null until the page is there. */
    private readonly shown: () => Shown | null,
    private readonly isMade: Promise<unknown>,
    private readonly left: { words: string },
    private readonly ways: Ways,
  ) {
    if (left.words) this.hear(left.words);
  }

  hear(words: string): void {
    this.words = words;
    this.left.words = words;
    this.reached = null;
    this.isThere = null;
    this.asking.abort();
    this.asking = new AbortController();
    this.wish = null;
    this.asked = this.askForOlder(this.asking.signal);
  }

  press(event: KeyboardEvent): void {
    if (isForInput(event)) return;
    this.wish = null;
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (by) {
      event.preventDefault();
      const { beside, onPage, under } = this;
      const inSight = onPage && beside !== null ? [beside, ...onPage] : onPage;
      const ways = inSight ?? (this.canSearch ? [...under, null] : under);
      const next = ways[(this.best === undefined ? -1 : ways.indexOf(this.best)) + by];
      if (next !== undefined) this.light(next);
    } else if (event.key === 'Enter' && this.words.trim()) void this.enter(event.target);
    else if (event.key === 'Escape') {
      this.hear('');
      if (event.target instanceof HTMLElement) event.target.blur();
    }
  }

  light(name: string | null): void {
    this.reached = { name };
  }

  open(topic: string): void {
    this.ways.open(topic);
  }

  search(): void {
    this.ways.search(this.words.trim());
  }

  private async enter(field: EventTarget | null): Promise<void> {
    if (this.best === undefined) {
      if (!this.canSearch) return;
      const wish = (this.wish = {});
      const { href } = location;
      await this.asked;
      // She has gone elsewhere. The field can outlive the page and keep the focus.
      const isHere = location.href === href && document.activeElement === field;
      if (this.wish !== wish || !isHere) return;
    }
    if (this.best) {
      // As after a click: the next key is for the topic and not for the field.
      if (field instanceof HTMLElement) field.blur();
      this.open(this.best);
    } else if (this.canSearch) this.search();
  }

  private async askForOlder(signal: AbortSignal): Promise<void> {
    await this.isMade;
    const name = this.asksFor;
    if (signal.aborted || name === null) return;
    await new Promise((resolve) => setTimeout(resolve, REST_MS));
    if (signal.aborted) return;
    const source = { type: 'topic', name } as const;
    const answer = await this.board
      .ask({ type: 'feed', source, words: null, before: null }, signal)
      // Something else is typed by now.
      .catch(() => null);
    if (signal.aborted) return;
    // Nothing takes the light from what is lit.
    if (this.best) this.light(this.best);
    // Refused, nobody has said anything to it.
    this.isThere = answer?.type === 'feed' ? answer.rows.length > 0 : null;
  }
}
