// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Refusal } from '../wire';

const MINUTE_MS = 60_000;
/** Woken later than this, or so long without a line, nothing goes out by itself any more. */
const LATE_MAX_MS = 5 * MINUTE_MS;
/** By chance on top where the whole swarm waits, or every page would come in the same second. */
const SPREAD_MAX_MS = 20_000;
/** A clock set to the time itself would stand still while the computer sleeps, and ring too late. */
const LOOK_EVERY_MS = 5_000;

export type OverLimit = Extract<Refusal, { code: 'over_limit' }>;

export type Text = {
  /** When she pressed, in ms. */
  readonly written: number;
  /** Done once it is known what became of it, also if that is `unconfirmed`. If the server is still
   * over its limit, it calls `refused` before. */
  send(waited: Wait): Promise<void>;
};

/** What everything that waits has in common. */
export type Wait = {
  readonly refusal: OverLimit;
  /** The full minute, in ms. */
  readonly until: number;
  /** One of them went out, and the server took nothing again. */
  readonly isAgain: boolean;
};

export type Waits<T> = Wait & {
  /** In the order they were written. Never empty. */
  readonly texts: readonly T[];
};

/**
 * The texts of one board that the server takes later. What waits here is kept as a refused text, so
 * whatever ends this queue, a crash too, leaves it to the person and never sends it.
 */
export class Queue<T extends Text> {
  private waits: Waits<T> | null = null;
  private goesAt = 0;
  private underWay: T | undefined;
  private clock: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly hasLine: () => boolean,
    private readonly changed: (waits: Waits<T> | null) => void,
  ) {}

  /** While something waits, a text written now is not sent but joins with this. */
  get refusal(): OverLimit | null {
    return this.waits?.refusal ?? null;
  }

  join(text: T): void {
    if (this.waits) this.put({ ...this.waits, texts: inOrder([...this.waits.texts, text]) });
  }

  /** The server took nothing. The new time is for all of them. */
  refused(text: T, refusal: OverLimit): void {
    const { texts = [], isAgain = false } = this.waits ?? {};
    const until = fullMinuteAfter(Date.now(), refusal.seconds);
    this.goesAt = until + (refusal.limit === 'items' ? 0 : Math.random() * SPREAD_MAX_MS);
    this.put({
      texts: inOrder([...texts, text]),
      refusal,
      until,
      isAgain: isAgain || text === this.underWay,
    });
  }

  /** She has taken it back. */
  leave(text: T): void {
    if (!this.waits) return;
    const texts = this.waits.texts.filter((other) => other !== text);
    this.put(texts.length > 0 ? { ...this.waits, texts } : null);
  }

  /** Nothing goes by itself any more. */
  end(): void {
    this.put(null);
  }

  private look(): void {
    const late = Date.now() - this.goesAt;
    if (late > LATE_MAX_MS) this.end();
    else if (late >= 0 && !this.underWay && this.hasLine()) void this.sendFirst();
  }

  private async sendFirst(): Promise<void> {
    const { waits } = this;
    const first = waits?.texts[0];
    if (!waits || !first) return;
    this.underWay = first;
    this.leave(first);
    await first.send(waits);
    this.underWay = undefined;
    this.look();
  }

  private put(waits: Waits<T> | null): void {
    this.waits = waits;
    if (waits) this.clock ??= setInterval(() => this.look(), LOOK_EVERY_MS);
    else {
      clearInterval(this.clock);
      this.clock = undefined;
    }
    this.changed(waits);
  }
}

/** The server says how long at least, so never the minute before. In ms. */
export const fullMinuteAfter = (at: number, seconds: number) =>
  Math.ceil((at + seconds * 1_000) / MINUTE_MS) * MINUTE_MS;

const inOrder = <T extends Text>(texts: T[]) => texts.sort((a, b) => a.written - b.written);
