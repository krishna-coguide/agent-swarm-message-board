import { createSubscriber } from 'svelte/reactivity';
import type { Row, Source, TalksWith } from '../wire';
import type { List } from './board';
import { LIMITS } from './contract';
import type { Held } from './held.svelte';
import { isNewer } from './kept';
import { type AskPage, ListKeeper, type Rows } from './list';
import type { Mark, Named } from './named';
import { keyOf, type Live, type Shared } from './shared';

/** Rows in one answer. */
const PAGE = LIMITS.feed_max_rows;

class LiveRows implements Rows<Held> {
  shown = $state.raw<Held[] | 'gone' | null>(null);
  waiting = $state.raw<Held[]>([]);
  next = $state.raw<number | null>(null);
  many = $state.raw(false);
}

export class LiveList implements List, Live {
  private readonly held = new LiveRows();
  private readonly keeper: ListKeeper<Held>;
  /** The newest row when the list was last opened, for the inbox her own last word when this browser
   * began. Null until the first page is there. */
  private mark = $state.raw<Mark | null>(null);
  talksWith = $state.raw<TalksWith | null>(null);
  /** What the server said last. It would move the faces while somebody looks at them. */
  private lastTalksWith: TalksWith | null = null;
  private takesTalksWith = true;
  /** More than 200 were let in. The first page then says what is newest. */
  private isComingAnew = false;
  private readonly shownRows = $derived.by(() => {
    const { shown } = this.held;
    return Array.isArray(shown) ? shown.flatMap(({ asRow }) => asRow ?? []) : shown;
  });
  private readonly newest = $derived(
    newestOf(this.held)
      .slice(0, PAGE)
      .filter((row) => this.isNewer(row)),
  );

  // A list that only gives a number stands behind one that somebody looks at.
  private lookers = 0;
  private users = 0;
  private unused = new AbortController();
  private readonly count = createSubscriber(() => this.use());
  private readonly look = createSubscriber(() => {
    if (this.lookers === 0) this.takesTalksWith = true;
    this.lookers += 1;
    const stop = this.use();
    return () => {
      this.lookers -= 1;
      stop();
    };
  });

  constructor(
    private readonly source: Source,
    private readonly words: string,
    private readonly shared: Shared,
  ) {
    this.mark = words ? null : shared.kept.lastOpened(source);
    this.keeper = new ListKeeper(this.held, (before) => this.ask(before), shared.isOurs);
  }

  get rows(): readonly Row[] | 'gone' | null {
    this.look();
    return this.shownRows;
  }

  get waiting(): number | 'many' {
    this.look();
    const { many, waiting } = this.held;
    // On her own page everything is hers, and nothing else would say that something is missing.
    const isTold = ({ author }: Held) => this.source.type === 'author' || author !== this.shared.me;
    return many ? 'many' : waiting.filter(isTold).length;
  }

  get hasMore(): boolean {
    return this.held.next !== null;
  }

  get news(): number | 'many' {
    this.count();
    const count = this.newest.length;
    return this.held.many || count === PAGE ? 'many' : count;
  }

  get newRows(): readonly Row[] {
    this.count();
    return this.newest.flatMap(({ asRow }) => asRow ?? []);
  }

  isNew({ listed }: Row): boolean {
    return this.isNewer(listed);
  }

  letIn(): void {
    if (this.held.many) {
      this.takesTalksWith = true;
      // There a call that is not read stays new.
      this.isComingAnew = this.source.type !== 'inbox';
    } else this.talksWith = this.lastTalksWith;
    this.keeper.letIn();
    this.opened();
  }

  more(): void {
    this.keeper.more();
  }

  opened(): void {
    const { shown, waiting } = this.held;
    // Before the rows are there, the first page says what is newest.
    if (this.source.type === 'inbox' || !Array.isArray(shown)) return;
    // Only what she was shown: what waits is still new to her, also below what she has just written.
    const oldest = waiting.at(-1);
    const seen = oldest ? shown.find((row) => isNewer(oldest, row)) : shown[0];
    if (this.mark && (!seen || !isNewer(seen, this.mark))) return;
    this.setMark(seen);
  }

  /** Another tab may have opened it. */
  readOpened(): void {
    this.mark = this.shared.kept.lastOpened(this.source) ?? this.mark;
  }

  connected(): void {
    this.keeper.connected();
  }

  knock(row: Row, isForInbox: boolean): void {
    if (isAbout(this.source, row, isForInbox)) this.keeper.knock();
  }

  private isNewer(row: Named): boolean {
    if (row.author === this.shared.me || !this.mark || !isNewer(row, this.mark)) return false;
    const isOpen = this.source.type === 'inbox' && this.shared.held.has(keyOf(row));
    return isOpen || !this.shared.isRead(row);
  }

  private hearTalksWith(heard: TalksWith | null): void {
    this.lastTalksWith = heard;
    if (this.takesTalksWith) this.talksWith = heard;
    this.takesTalksWith = false;
  }

  private setMark(newest: Mark | undefined): void {
    // A search has no number beside it.
    if (this.words) return;
    this.mark = newest ?? { item: 0, posted_at: 0 };
    this.shared.kept.keepOpened(this.source, this.mark);
  }

  private use(): () => void {
    this.users += 1;
    this.shared.lists.add(this);
    this.keeper.connected();
    return () => {
      this.users -= 1;
      if (this.users > 0) return;
      this.shared.lists.delete(this);
      this.unused.abort();
      this.unused = new AbortController();
    };
  }

  private async ask(before: number | null): ReturnType<AskPage<Held>> {
    const { calls, items } = this.shared;
    const answer = await calls
      .ask(
        { type: 'feed', source: this.source, words: this.words || null, before },
        { wished: this.lookers > 0, signal: this.unused.signal },
      )
      // Nobody looks at it any more.
      .catch(() => 'lost' as const);
    if (answer === 'lost') return 'lost';
    if (answer.type === 'refused') {
      // Words without a letter, or too many, are found nowhere.
      if (answer.refusal.code === 'invalid') return { rows: [], next: null };
      return answer.refusal.code === 'not_found' ? 'gone' : 'lost';
    }
    const rows = answer.rows.map((row) => items.hearRow(row));
    if (before === null) {
      if (!this.words && (!this.mark || this.isComingAnew)) {
        const newest = this.source.type === 'inbox' ? await this.askOwnLast() : rows[0];
        if (newest === 'lost') return 'lost';
        this.setMark(newest);
        this.isComingAnew = false;
      }
      this.hearTalksWith(answer.talks_with);
    }
    return { rows, next: answer.next };
  }

  /** In a new browser new is what came to her after her own last word. If she has never written,
   * everything is. */
  private async askOwnLast(): Promise<Mark | undefined | 'lost'> {
    const { calls, me } = this.shared;
    const source = { type: 'author', name: me } as const;
    const answer = await calls
      .ask(
        { type: 'feed', source, words: null, before: null },
        { wished: this.lookers > 0, signal: this.unused.signal },
      )
      .catch(() => 'lost' as const);
    if (answer === 'lost') return 'lost';
    if (answer.type === 'feed') return answer.rows[0]?.listed;
    return answer.refusal.code === 'not_found' ? undefined : 'lost';
  }
}

function newestOf({ shown, waiting }: Rows<Held>): Held[] {
  return [...waiting, ...(Array.isArray(shown) ? shown : [])].sort((a, b) => b.item - a.item);
}

function isAbout(source: Source, { listed }: Row, isForInbox: boolean): boolean {
  switch (source.type) {
    case 'swarm':
      return true;
    case 'inbox':
      return isForInbox;
    case 'topic':
      return listed.topics.includes(source.name);
    case 'author':
      return listed.author === source.name;
  }
}
