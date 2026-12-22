// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { isBoolean, isCount, isNames, isString, listOf, object } from '../board/checks';
import { read } from '../board/kept';
import { keyOf, type Remembered, swarms } from '../remembered';
import type { Follows } from '../wire';
import { isNothing, isSame, NOTHING } from './parts';

type Begun = {
  wants: Follows;
  /** The name as far as she has typed it. */
  called: string;
};

const NONE: Begun = { wants: NOTHING, called: '' };

const isBegun = object<Begun>({
  wants: object<Follows>({
    topics: isNames,
    authors: isNames,
    posts: listOf(isCount),
    everything: isBoolean,
  }),
  called: isString,
});

/** The sentence of a feed that has no name yet. This browser keeps it like a draft: what she did last,
 * in whichever tab, stands in all of them. */
export class BegunSentence {
  private begun = $state.raw(NONE);
  /** The browser has no room for it, so it would be lost with the page. Reactive. */
  isUnkept = $state.raw(false);
  // Not under `draft/`: whatever stands there without a number is a New post.
  private readonly key: string;
  /** What this tab has last seen or written in the browser. */
  private seen: string | null = null;

  constructor(private readonly who: Remembered) {
    this.key = keyOf(who.swarm, who.name, 'sentence');
    this.look();
  }

  get wants(): Follows {
    return this.begun.wants;
  }

  get called(): string {
    return this.begun.called;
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

  /** Without any word in it there is none, and the name goes too. */
  change(change: Partial<Begun>): void {
    this.look();
    const begun = { ...this.begun, ...change };
    if (isNothing(begun.wants)) return this.drop();
    this.begun = begun;
    this.isUnkept = !this.keep(begun);
  }

  /** This has become a feed. That can take hours without a connection, and what she has made of the
   * sentence since then stays. */
  became({ wants, called }: Begun): void {
    this.look();
    if (called === this.called && isSame(wants, this.wants)) this.drop();
  }

  private drop(): void {
    // One that had no room may have another beside it, which another tab has kept.
    if (localStorage.getItem(this.key) === this.seen) localStorage.removeItem(this.key);
    this.seen = null;
    this.begun = NONE;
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
    const kept = lies === null ? NONE : read(this.key, isBegun);
    if (kept) this.begun = kept;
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
