import type { Board } from '../board/board';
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
};

type Ways = { open: (topic: string) => void; search: (words: string) => void };

/** The one field "Search" while Topics is open: it finds topics first and posts second. */
export class Typing {
  words = $state('');
  /** Where no names stand under the field: what is found and out of sight, and the way there. */
  away = $state.raw<{ says: string; arrow: '↑' | '↓'; show: () => void } | null>(null);
  /** A topic so old that the server did not send it. */
  private older = $state.raw<string | null>(null);
  private asking = new AbortController();
  private asked = Promise.resolve();
  private isAsked = $state(false);
  /** An Enter that waits for the answer. Only the last one counts, and any other key ends it. */
  private wish: object | null = null;
  /** The best one first. */
  readonly hits = $derived.by(() => {
    const { topics, talking } = this.shown();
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
  /** Nothing fits, and whether an older one is called so is not known yet. */
  readonly isUnsure = $derived(this.isAsked && this.canSearch && this.hits.length === 0);
  /** The name that is lit, and that Enter opens. Null if it is "Search posts", or nothing is typed.
   * Undefined as long as nobody knows. */
  readonly best = $derived.by(() => {
    if (this.reached) return this.reached.name;
    return this.hits[0] ?? (this.isUnsure ? undefined : null);
  });

  constructor(
    private readonly board: Board,
    private readonly shown: () => Shown,
    private readonly ways: Ways,
  ) {}

  hear(words: string): void {
    this.words = words;
    this.reached = null;
    this.older = null;
    this.asking.abort();
    this.asking = new AbortController();
    this.isAsked = false;
    this.wish = null;
    this.asked = this.askForOlder(words.trim().toLowerCase(), this.asking.signal);
  }

  press(event: KeyboardEvent): void {
    if (event.isComposing) return;
    this.wish = null;
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (by) {
      event.preventDefault();
      const ways = this.onPage ?? (this.canSearch ? [...this.under, null] : this.under);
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

  private async askForOlder(name: string, signal: AbortSignal): Promise<void> {
    const { topics, total } = this.shown();
    if (topics.length >= total || !/^[a-z0-9][a-z0-9-]*$/.test(name)) return;
    if (topics.some((topic) => topic.name === name)) return;
    this.isAsked = true;
    await new Promise((resolve) => setTimeout(resolve, REST_MS));
    if (signal.aborted) return;
    const source = { type: 'topic', name } as const;
    const answer = await this.board
      .ask({ type: 'feed', source, words: null, before: null }, signal)
      // Something else is typed by now.
      .catch(() => null);
    if (signal.aborted) return;
    this.isAsked = false;
    if (answer?.type !== 'feed' || answer.rows.length === 0) return;
    // Nothing takes the light from what is lit.
    if (this.best) this.light(this.best);
    this.older = name;
  }
}
