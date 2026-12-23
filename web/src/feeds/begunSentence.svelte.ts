// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { isFollows, isString, object } from '../board/checks';
import { parse, sentenceKey } from '../board/kept';
import { type Remembered, swarms } from '../remembered';
import type { Follows } from '../wire';
import { isNothing, isSame, NOTHING } from './parts';

type Begun = {
  wants: Follows;
  /** The name as far as she has typed it. */
  called: string;
  /** What stood in it before she touched it. */
  from: Follows;
};

const NONE: Begun = { wants: NOTHING, called: '', from: NOTHING };

const isBegun = object<Begun>({ wants: isFollows, called: isString, from: isFollows });

/** The sentence of a feed that has no name yet. This browser keeps it like a draft: what she did last,
 * in whichever tab, stands in all of them. */
export class BegunSentence {
  /** Null: nothing is begun, and it says what it would start from. */
  private begun = $state.raw<Begun | null>(NONE);
  /** Nothing, or what she follows if she goes on from that. Asked each time, so an untouched sentence never
   * says anything else than the list it stands over. */
  private start = $state.raw(() => NOTHING);
  /** The browser has no room for it, so it would be lost with the page. Reactive. */
  isUnkept = $state.raw(false);
  private readonly key: string;
  /** What this tab has last seen or written in the browser. */
  private seen: string | null = null;

  constructor(private readonly who: Remembered) {
    this.key = sentenceKey(who.swarm, who.name);
    this.look();
  }

  get wants(): Follows {
    return this.begun?.wants ?? this.start();
  }

  get from(): Follows {
    return this.begun?.from ?? this.start();
  }

  get called(): string {
    return this.begun?.called ?? '';
  }

  /** While somebody sees it. Returns what ends the listening. */
  listen(): () => void {
    const end = new AbortController();
    const look = () => this.look();
    // A tab that slept may have missed the first one.
    for (const sign of ['storage', 'focus'])
      window.addEventListener(sign, look, { signal: end.signal });
    document.addEventListener('visibilitychange', look, { signal: end.signal });
    look();
    return () => end.abort();
  }

  /** One that is begun already stays, unless it says the same. */
  startFrom(start: () => Follows): void {
    this.look();
    const isBegun = this.seen !== null || this.isUnkept;
    this.start = start;
    if (!isBegun || this.isLikeFrom(this)) this.drop(null);
  }

  /** Without any word in it there is none, and the name goes too. Nor is there one that says again what it
   * started from. */
  change(change: Partial<Omit<Begun, 'from'>>): void {
    this.look();
    const { wants, called, from } = this;
    const begun = { wants, called, from, ...change };
    if (isNothing(begun.wants)) return this.drop({ ...NONE, from });
    if (this.isLikeFrom(begun)) return this.drop(null);
    this.begun = begun;
    this.isUnkept = !this.keep(begun);
  }

  /** This has become a feed. That can take hours without a connection, and what she has made of the
   * sentence since then stays. */
  became({ wants, called }: Omit<Begun, 'from'>): void {
    this.look();
    if (called === this.called && isSame(wants, this.wants)) this.drop();
  }

  /** Or what it would start from now. If that is nothing, what she has put together again stays. */
  private isLikeFrom({ wants, called, from }: Begun): boolean {
    const start = this.start();
    return !called && (isSame(wants, start) || (isSame(wants, from) && !isNothing(start)));
  }

  private drop(leaves: Begun | null = NONE): void {
    // One that had no room may have another beside it, which another tab has kept.
    if (localStorage.getItem(this.key) === this.seen) localStorage.removeItem(this.key);
    this.seen = null;
    this.begun = leaves;
    this.isUnkept = false;
  }

  /** Takes over what another tab has made of it since. Nobody writes without having looked, so what the
   * browser keeps is always the last. */
  private look(): void {
    if (this.isUnkept || !this.isHere) return;
    const lies = localStorage.getItem(this.key);
    // Not put in again, or whatever hangs on her words would be asked for with every letter of the name.
    if (lies === this.seen) return;
    this.seen = lies;
    if (lies === null) this.begun = null;
    else this.begun = parse(lies, isBegun) ?? this.begun;
  }

  private keep(begun: Begun): boolean {
    // Whoever has signed out leaves nothing behind.
    if (!this.isHere) return false;
    const text = JSON.stringify(begun);
    try {
      localStorage.setItem(this.key, text);
      this.seen = text;
      return true;
    } catch {
      return false;
    }
  }

  private get isHere(): boolean {
    const { swarm, name } = this.who;
    return swarms().some((one) => one.swarm === swarm && one.name === name);
  }
}
