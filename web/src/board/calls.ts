// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Refused } from './board';
import type { AnyCall, Replies, Watch } from './checks';

type Reply = Replies[keyof Replies] | Refused | 'lost';

type Options = {
  /** Takes the call back, as long as it was not sent. */
  signal?: AbortSignal;
  /** Somebody looks at the place where the answer goes, so it is asked for before the rest. */
  wished?: boolean;
  /** Nothing goes on from the answer, so after a lost connection it is asked for once more. */
  again?: boolean;
  /** In ms. A post or a comment is not sent after this time. */
  until?: number;
};

type Entry = Options & {
  call: AnyCall;
  sent: number;
  /** Of everybody who has asked it. */
  resolve: ((reply: Reply) => void)[];
};

/** Nothing more belongs to these questions, so whoever asks one gets the same answer. */
const PLAIN: readonly AnyCall['type'][] = ['topics', 'swarm', 'subscriptions'];

/** Lower goes first. Changes go in the order they were made and before any reading: "up" and
 * "take back" the other way round would leave a vote. */
const RANKS = { watch: 0, change: 1, wish: 2, look: 3, rest: 4 };

/**
 * The place of each call, and what a lost connection does to it, sent or not:
 * - `dies`: whoever asked starts over, because what it was to go on from may be gone.
 * - `again`: it is sent on the next connection, at its old place. Twice does no harm.
 * - `doubt`: the same, but only once. After that a person decides.
 */
const RULES: Record<AnyCall['type'], { rank: number; loss: 'dies' | 'again' | 'doubt' }> = {
  watch: { rank: RANKS.watch, loss: 'dies' },
  post: { rank: RANKS.change, loss: 'doubt' },
  comment: { rank: RANKS.change, loss: 'doubt' },
  vote: { rank: RANKS.change, loss: 'again' },
  subscribe: { rank: RANKS.change, loss: 'again' },
  unsubscribe: { rank: RANKS.change, loss: 'again' },
  take_back: { rank: RANKS.change, loss: 'again' },
  // By the time of the next connection she may have made another one.
  swap: { rank: RANKS.change, loss: 'dies' },
  read: { rank: RANKS.wish, loss: 'dies' },
  names: { rank: RANKS.wish, loss: 'again' },
  feed: { rank: RANKS.rest, loss: 'dies' },
  ranked: { rank: RANKS.rest, loss: 'again' },
  subscriptions: { rank: RANKS.rest, loss: 'again' },
  topics: { rank: RANKS.rest, loss: 'again' },
  // A part that is there already is not written twice.
  send_part: { rank: RANKS.rest, loss: 'again' },
  swarm: { rank: RANKS.rest, loss: 'again' },
};

/** Which call goes next. The server works on one at a time, so only one is under way, and the
 * others can still change places or be taken back. */
export class Calls {
  private waiting: Entry[] = [];
  private underWay: Entry | undefined;
  /** Counts on over all connections, so an answer from an old one fits no call. */
  private lastId = 0;
  private send: ((id: number, call: AnyCall) => void) | undefined;
  private watches = new Map<number, Watch['source']>();

  /** `lost`: no answer came, and it is not sent again. A post or a comment may be stored. Rejects
   * only with the reason of `signal`. Each question has to wait for the one before it, so the same
   * one is asked only once at a time. */
  ask<K extends AnyCall['type']>(
    call: Extract<AnyCall, { type: K }>,
    options: Options = {},
  ): Promise<Replies[K] | Refused | 'lost'> {
    const { signal } = options;
    return new Promise((resolve, reject) => {
      signal?.throwIfAborted();
      if (!this.send && lossOf({ call, ...options }) === 'dies') {
        resolve('lost');
        return;
      }
      const heard = resolve as Entry['resolve'][number];
      const same = signal ? undefined : this.sameAs(call);
      if (same) {
        same.resolve.push(heard);
        return;
      }
      const entry: Entry = { ...options, call, sent: 0, resolve: [heard] };
      this.waiting.push(entry);
      signal?.addEventListener('abort', () => {
        if (!this.waiting.includes(entry)) return;
        this.waiting = this.waiting.filter((other) => other !== entry);
        reject(signal.reason);
      });
      this.next();
    });
  }

  connected(send: (id: number, call: AnyCall) => void): void {
    this.send = send;
    this.next();
  }

  answered(id: number, reply: Replies[keyof Replies] | Refused): void {
    const entry = this.underWay;
    if (!entry || id !== this.lastId) return;
    this.underWay = undefined;
    if (entry.call.type === 'watch' && reply.type === 'watching') {
      this.watches.set(id, entry.call.source);
    }
    settle(entry, reply);
    this.next();
  }

  disconnected(): void {
    this.send = undefined;
    this.watches.clear();
    if (this.underWay) this.waiting.unshift(this.underWay);
    this.underWay = undefined;
    const isOver = (entry: Entry) =>
      entry.signal?.aborted ||
      lossOf(entry) === 'dies' ||
      (lossOf(entry) === 'doubt' && entry.sent > 1);
    const over = this.waiting.filter(isOver);
    this.waiting = this.waiting.filter((entry) => !isOver(entry));
    for (const entry of over) settle(entry, 'lost');
  }

  /** What the `watch` call with this number watches, on this connection. */
  watched(id: number): Watch['source'] | undefined {
    return this.watches.get(id);
  }

  /** The call under way, whose answer is still to be checked. */
  expected(id: number): AnyCall['type'] | undefined {
    return id === this.lastId ? this.underWay?.call.type : undefined;
  }

  private sameAs({ type }: AnyCall): Entry | undefined {
    if (!PLAIN.includes(type)) return undefined;
    // What she changes goes out before the next question, and the one under way does not know it.
    // What others say does not come in while the server answers, so that knows all of it.
    const isChanging = this.waiting.some((entry) => rankOf(entry) === RANKS.change);
    const open = this.underWay && !isChanging ? [this.underWay, ...this.waiting] : this.waiting;
    return open.find(({ call, signal }) => call.type === type && !signal);
  }

  private next(): void {
    while (this.send && !this.underWay && this.waiting.length > 0) {
      const first = Math.min(...this.waiting.map(rankOf));
      const [entry] = this.waiting.splice(
        this.waiting.findIndex((other) => rankOf(other) === first),
        1,
      );
      if (!entry) return;
      // Asked now and not by a timer: those stand still while a computer sleeps.
      if (entry.until !== undefined && Date.now() > entry.until) {
        settle(entry, 'lost');
        continue;
      }
      this.underWay = entry;
      entry.sent += 1;
      this.lastId += 1;
      this.send(this.lastId, entry.call);
    }
  }
}

const settle = ({ resolve }: Entry, reply: Reply) => {
  for (const heard of resolve) heard(reply);
};

const lossOf = ({ call, again }: Pick<Entry, 'call' | 'again'>) =>
  again ? 'again' : RULES[call.type].loss;

function rankOf({ call, wished, again }: Entry): number {
  // Only the open discussion goes on from a `read`. Any other is for something beside it.
  const rank = call.type === 'read' && again ? RANKS.rest : RULES[call.type].rank;
  return wished ? Math.min(rank, RANKS.look) : rank;
}
