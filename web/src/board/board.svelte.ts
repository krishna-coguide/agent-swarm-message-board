import { createSubscriber } from 'svelte/reactivity';
import type { Answers, Call, Follows, Item, Refusal, Row, Source } from '../wire';
import type { Board, Draft, List, Refused, Sent, Thread } from './board';
import { Calls } from './calls';
import { answerChecks, type ServerMessage } from './checks';
import type { Connection } from './connection';
import { Items } from './held.svelte';
import { Kept } from './kept';
import { LiveList } from './list.svelte';
import type { Mark } from './named';
import { keyOf, Registry, Shared } from './shared';
import { LiveThread } from './thread.svelte';
import { LiveDraft, LiveSent, type Post } from './writing.svelte';

const ASK_EVERY_MS = 60_000;
/** While somebody watches how the first ones arrive. */
const ASK_EARLY_EVERY_MS = 5_000;
const EARLY_POSTS = 2;
/** The subscription behind Follow. */
const FOLLOWING = 'following';
const SWARM: Source = { type: 'swarm' };
const NOBODY: Follows = { topics: [], authors: [], posts: [], everything: false };

/** One swarm as one name sees it, for as long as the page is open. */
export class LiveBoard implements Board {
  offlineSince = $state.raw<number | null>(null);
  topics = $state.raw<Answers['topics'] | null>(null);
  busy = $state.raw<Answers['swarm'] | null>(null);
  following = $state.raw<Follows | null>(null);
  private sents = $state.raw<LiveSent[]>([]);

  private readonly calls = new Calls();
  private readonly items = new Items();
  private readonly kept: Kept;
  private readonly shared: Shared;
  private readonly post: Post;
  private readonly lists = new Registry<LiveList>();
  private readonly threads = new Registry<LiveThread>();
  private readonly drafts = new Registry<LiveDraft>();

  private readonly asking = { topics: false, swarm: false, subscriptions: false };
  private askedAt = 0;
  private clock: ReturnType<typeof setInterval> | undefined;

  private marksChanged = () => {};
  private readonly watchMarks = createSubscriber((update) => {
    this.marksChanged = update;
    const hear = () => {
      this.kept.readMarks();
      update();
    };
    // Another tab has written.
    window.addEventListener('storage', hear);
    return () => window.removeEventListener('storage', hear);
  });

  /** `before` is the board of the name that was signed in here until now. */
  constructor(
    readonly swarm: string,
    readonly me: string,
    before: LiveBoard | null,
  ) {
    const { calls, items } = this;
    const kept = new Kept(swarm, me);
    this.kept = kept;
    this.shared = new Shared(calls, items, kept, me, (item) => {
      this.watchMarks();
      return kept.isRead(item);
    });
    this.post = {
      calls,
      kept,
      isOffline: () => this.offlineSince !== null,
      newest: () => items.newest,
      arrived: (answer, on, then) => this.arrived(answer, on, then),
      drop: (sent) => {
        this.sents = this.sents.filter((other) => other !== sent);
      },
      draft: (on) => this.draftAt(on),
    };
    if (before) {
      // The same person goes on, so what stands in the fields stays there.
      for (const [key, draft] of before.drafts.entries()) {
        draft.moveTo(kept);
        this.drafts.get(key, () => draft);
      }
      for (const sent of before.sents) sent.moveTo(this.post);
    }
    const left = kept.letters().map((letter) => new LiveSent(letter, this.post));
    this.sents = [...(before?.sents ?? []), ...left];
  }

  // What the window asks.

  list(source: Source, words: string): List {
    const name = 'name' in source ? source.name : '';
    return this.lists.get(JSON.stringify([source.type, name, words]), () =>
      apart(() => new LiveList(source, words, this.shared)),
    );
  }

  thread(item: number): Thread {
    return this.threads.get(String(item), () => apart(() => new LiveThread(item, this.shared)));
  }

  row(item: number): Row | undefined {
    return this.items.get(item)?.asRow;
  }

  isRead({ listed }: Row): boolean {
    return this.shared.isRead(listed);
  }

  markRead(item: Item): void {
    if (document.visibilityState === 'hidden') {
      // It arrived behind somebody's back.
      document.addEventListener('visibilitychange', () => this.markRead(item), { once: true });
      return;
    }
    this.kept.markRead(item);
    this.marksChanged();
  }

  async ask<K extends Exclude<Call['type'], 'post' | 'comment' | 'feed' | 'read'>>(
    call: Extract<Call, { type: K }>,
    signal?: AbortSignal,
  ): Promise<Answers[K] | Refused> {
    const asked: Call = call;
    const count = asked.type === 'vote' ? this.items.get(asked.item)?.votes(asked.vote) : undefined;
    const answer = await this.calls.ask(call, { signal });
    if (answer === 'lost') throw new Error('these are sent until there is an answer');
    count?.(answer.type === 'voted' ? answer : null);
    this.hear(answer);
    if ('name' in asked && asked.name === FOLLOWING && 'holds' in answer) {
      this.following = answer.holds ?? NOBODY;
    }
    return answer;
  }

  draft(on: number | null): Draft {
    return this.draftAt(on === null ? null : this.markOf(on));
  }

  send(call: Sent['call'], on: number | null): Sent {
    const sent = new LiveSent(
      {
        id: crypto.randomUUID(),
        call,
        on: on === null ? null : this.markOf(on),
        by: this.me,
        at: Date.now(),
        after: this.items.newest,
        refusal: null,
      },
      this.post,
    );
    this.sents = [...this.sents, sent];
    return sent;
  }

  get unsettled(): readonly Sent[] {
    return this.sents;
  }

  // What the connection brings.

  connected(connection: Connection): void {
    this.offlineSince = null;
    this.calls.connected((id, call) => connection.call(id, call));
    // Before anything is read, or what is stored in between would never be heard of.
    for (const type of ['swarm', 'inbox'] as const) {
      void this.calls.ask({ type: 'watch', source: { type } });
    }
    for (const sent of this.sents) sent.connected();
    for (const live of this.shared.live()) live.connected();
    void this.learn('subscriptions');
    void this.learn('swarm');
    this.askedAt = 0;
    this.askAgain();
    this.clock ??= setInterval(() => this.askAgain(), ASK_EARLY_EVERY_MS);
  }

  /** False if it is not what was asked for. */
  heard(message: Exclude<ServerMessage, { type: 'welcome' | 'beat' }>): boolean {
    const expected = message.id === null ? undefined : this.calls.expected(message.id);
    switch (message.type) {
      case 'answer':
        if (!expected || !answerChecks[expected](message.answer)) return false;
        this.calls.answered(message.id, message.answer);
        return true;
      case 'refused':
        if (!expected || message.id === null) return false;
        this.calls.answered(message.id, { type: 'refused', refusal: message.refusal });
        return true;
      case 'new': {
        const { row } = message;
        this.items.hearRow(row);
        const isForInbox = this.calls.watched(message.id)?.type !== 'swarm';
        for (const live of this.shared.live()) live.knock(row, isForInbox);
        return true;
      }
      case 'missed':
        for (const live of this.shared.live()) live.connected();
        return true;
    }
  }

  lost(): void {
    this.offlineSince ??= Date.now();
    this.calls.disconnected();
  }

  shutOut(refusal: Refusal | 'unexpected'): void {
    if (refusal === 'unexpected') return;
    for (const sent of this.sents) sent.shutOut(refusal);
  }

  close(): void {
    clearInterval(this.clock);
    this.clock = undefined;
    this.kept.close();
  }

  // What the parts need.

  private hear(answer: Answers[keyof Answers] | Refused): void {
    switch (answer.type) {
      case 'ranked':
        for (const { row } of answer.rows) this.items.hearRow(row);
        break;
      case 'topics':
        this.topics = answer;
        break;
      case 'swarm':
        this.busy = answer;
        break;
      case 'subscriptions':
        this.following =
          answer.subscriptions.find(({ name }) => name === FOLLOWING)?.follows ?? NOBODY;
        break;
    }
  }

  private async learn(type: 'topics' | 'swarm' | 'subscriptions'): Promise<void> {
    if (this.asking[type]) return;
    this.asking[type] = true;
    await this.ask({ type });
    this.asking[type] = false;
  }

  private askAgain(): void {
    if (this.offlineSince !== null || document.visibilityState === 'hidden') return;
    const { rows, waiting, hasMore } = this.list(SWARM, '');
    const isEarly =
      Array.isArray(rows) && !hasMore && waiting !== 'many' && rows.length + waiting < EARLY_POSTS;
    if (isEarly) void this.learn('swarm');
    if (!isEarly && Date.now() - this.askedAt < ASK_EVERY_MS) return;
    this.askedAt = Date.now();
    void this.learn('topics');
  }

  private arrived(answer: Mark, on: number | null, then: () => void): void {
    this.shared.wrote(answer);
    void this.learn('topics');
    const shown = this.threads
      .entries()
      .map(([, thread]) => thread)
      .filter((thread) => this.shared.threads.has(thread) && thread.isOn(on));
    for (const thread of shown) thread.wrote(answer, then);
    if (shown.length === 0) then();
    // It may stand there as new already, if its answer was lost and it was only found now.
    for (const live of this.shared.live()) live.connected();
  }

  private markOf(item: number): Mark {
    const { posted_at } = this.items.get(item) ?? { posted_at: 0 };
    return { item, posted_at };
  }

  private draftAt(on: Mark | null): LiveDraft {
    return this.drafts.get(on ? keyOf(on) : 'new', () => apart(() => new LiveDraft(on, this.kept)));
  }
}

/** A `$derived` does not hear of state that is made while it runs, and a window may well ask for a
 * list and read it in the same one. A root is a place of its own. */
function apart<Value>(make: () => Value): Value {
  let made: { value: Value } | undefined;
  $effect.root(() => {
    made = { value: make() };
  });
  if (!made) throw new Error('a root runs at once');
  return made.value;
}
