// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { mark, markRefused, remember, swarms } from '../remembered';
import type { Session, Silence, Unkept } from './board';
import { LiveBoard } from './board.svelte';
import { Connection, socketOf } from './connection';
import { Kept } from './kept';
import { nowhere } from './stood';
import type { BringBack } from './writing.svelte';

/** Whoever has only changed her password is back before. */
const AWAY_MAX_MS = 1_000;

/** Only loading the page anew helps, whatever the swarm. */
export const isTooOld = (refusal: Session['refusal']): boolean =>
  refusal === 'unexpected' ||
  (refusal !== null && refusal !== 'foreign' && refusal.code === 'version');

type LineOf = { board: LiveBoard } | { refusal: NonNullable<Session['refusal']> };

/** Of several places taken together. Only one thing is said: words before files, and those before
 * feeds. */
export function unkeptIn(parts: readonly Unkept[]): Unkept {
  if (parts.includes('words')) return 'words';
  const [file, ...others] = parts.filter((part) => part === 'file' || part === 'files');
  if (file) return others.length > 0 ? 'files' : file;
  const feeds = parts.filter((part) => typeof part === 'number').reduce((sum, one) => sum + one, 0);
  return feeds || (parts.includes('new feed') ? 'new feed' : null);
}

/** One swarm in this page, whoever is signed in to it. */
export class LiveSession implements Session {
  board = $state.raw<LiveBoard | null>(null);
  refusal = $state.raw<Session['refusal']>(null);
  /** Since when each try to come in has failed, in ms. A board says so itself. */
  offlineSince = $state.raw<number | null>(null);
  crowd = $state.raw<Session['crowd']>(null);
  /** Sent away, and neither back nor refused for good. */
  isAway = $state.raw(false);
  /** As long as it is away because another page of this browser holds a new password. */
  private isHeld = $state.raw(false);
  /** It has been held for so long that it has to be said. */
  private isHeldLong = $state.raw(false);
  private awayClock: ReturnType<typeof setTimeout> | undefined;
  /** The last try failed because as many are open as may be, also beside what is loaded. */
  private isCrowded = $state.raw(false);
  /** The same as `board`. While nobody is let in it holds only what she typed. */
  private last = $state.raw<LiveBoard | null>(null);
  /** Of other names, for whose words this browser had no room. They wait here for them. */
  private left: LiveBoard[] = [];
  private connection = $state.raw<Connection>();

  constructor(
    readonly swarm: string,
    private readonly bringBack: BringBack,
    private readonly lostByUpdate: () => Unkept,
  ) {
    void this.connect();
  }

  get writing(): Session['writing'] {
    return this.last;
  }

  /** Of whoever is signed in, or was last. */
  get mine(): LiveBoard | null {
    return this.last;
  }

  /** What closing the page would lose, whoever is signed in now. */
  get unkept(): Unkept {
    return unkeptIn([this.last, ...this.left].map((board) => board?.unkept ?? null));
  }

  /** Null while its line is there, and while nothing is known yet. */
  get silence(): Silence | null {
    const { board, refusal } = this;
    if (refusal === 'unexpected' || isTooOld(refusal)) return null;
    if (refusal) return { type: 'refused', refusal };
    if (this.isCrowded) return { type: 'crowded' };
    const since = board ? board.offlineSince : this.offlineSince;
    if (since !== null) return { type: 'unreached', since };
    return this.isAway && this.isHeldLong ? { type: 'elsewhere' } : null;
  }

  /** Another tab holds a new password, and for so long that it has to be said. Nothing comes here before
   * she has gone on there. */
  get waitsForTab(): boolean {
    return this.isAway && this.isHeld && this.isHeldLong;
  }

  /** False before `connect` and after `rest`. */
  get hasLine(): boolean {
    return this.connection !== undefined;
  }

  /** Also when the door has let somebody in again. Answers with the refusal, or null once the
   * server knows her, also if there is no room for her yet. */
  connect(): Promise<Session['refusal']> {
    const { promise, resolve } = Promise.withResolvers<Session['refusal']>();
    this.connection?.close();
    this.refusal = null;
    this.isAway = false;
    this.offlineSince = null;
    this.crowd = null;
    this.isCrowded = false;
    const connection = new Connection(socketOf(this.swarm), {
      welcomed: (name, takesFiles) => {
        const known = swarms().find(({ swarm }) => swarm === this.swarm);
        if (known && known.name !== name) {
          // Another program on this host can set a cookie. A name that signed in here, in this tab
          // or another, was remembered before, so this is nobody's wish: no word goes out under it.
          connection.close();
          this.leave('foreign');
          return resolve('foreign');
        }
        remember({ swarm: this.swarm, name });
        if (this.last?.me !== name) {
          this.last?.empty();
          this.last?.giveWay();
          if (this.last?.unkept) this.left.push(this.last);
          else this.last?.close();
          this.last =
            this.left.find(({ me }) => me === name) ??
            new LiveBoard(
              this.swarm,
              name,
              this.bringBack,
              () => this.isCrowded,
              this.lostByUpdate,
            );
          this.left = this.left.filter((board) => board !== this.last);
        }
        this.board = this.last;
        this.offlineSince = null;
        if (this.crowd) this.crowd = 'gone';
        this.isAway = false;
        this.isCrowded = false;
        this.board.connected(connection, takesFiles);
        resolve(null);
      },
      heard: (message) => this.last?.heard(message) ?? false,
      lost: () => this.last?.lost(),
      sentAway: () => {
        // Whatever new password was made here, it was used now or replaced.
        if (this.last) mark({ swarm: this.swarm, name: this.last.me }, 'untried', false);
        this.leave(null);
        this.isAway = this.isHeld = true;
        this.isHeldLong = false;
        // The server has just spoken.
        this.offlineSince = null;
        clearTimeout(this.awayClock);
        this.awayClock = setTimeout(() => (this.isHeldLong = this.isHeld), AWAY_MAX_MS);
      },
      waited: () => (this.isHeld = false),
      unreached: (isCrowded) => {
        this.isCrowded = isCrowded;
        this.offlineSince ??= Date.now();
      },
      crowdedOut: (limit) => {
        // What is loaded already stays as it is.
        if (limit !== 'connections') return;
        if (!this.board) this.crowd = 'there';
        // The server counts only the lines of whoever it knows.
        resolve(null);
      },
      shutOut: (refusal) => {
        this.last?.shutOut(refusal);
        // A page that is too old says so beside what stands there.
        if (isTooOld(refusal)) this.refusal = refusal;
        else this.leave(refusal);
        this.crowd = null;
        this.isAway = false;
        resolve(refusal);
      },
    });
    this.connection = connection;
    connection.open();
    return promise;
  }

  /** The board of `name` as soon as its line is open, or why she is not let in. Null if neither is
   * known in time, or somebody else is let in. */
  lineOf(name: string, patience: number): Promise<LineOf | null> {
    const { promise, resolve } = Promise.withResolvers<LineOf | null>();
    const late = setTimeout(() => resolve(null), patience);
    const stop = $effect.root(() => {
      $effect(() => {
        const { board, refusal } = this;
        if (refusal) resolve({ refusal });
        else if (board && board.me !== name) resolve(null);
        else if (board?.offlineSince === null) resolve({ board });
      });
    });
    return promise.finally(() => {
      clearTimeout(late);
      stop();
    });
  }

  /** While the door signs her in with another password. What she typed stays. */
  rest(): void {
    this.connection?.close();
    this.connection = undefined;
    this.leave(null);
  }

  /** She has seen that there is room, if there is. */
  goThrough(): void {
    if (this.crowd === 'gone') this.crowd = null;
  }

  close(): void {
    clearTimeout(this.awayClock);
    this.connection?.close();
    this.last?.empty();
    this.last?.close();
  }

  /** Nothing of the swarm stays on a screen that others can see. */
  private leave(refusal: Session['refusal']): void {
    this.refusal = refusal;
    this.isAway = this.isCrowded = false;
    this.crowd = null;
    this.board = null;
    this.last?.empty();
    if (refusal === null) return;
    // Whoever has signed out by now leaves nothing behind.
    const who = swarms().find(({ swarm }) => swarm === this.swarm);
    if (who && who.name === (this.last?.me ?? who.name)) markRefused(who);
    // Closed before this page has heard anything else of it.
    if (who && !this.last && typeof refusal === 'object' && refusal.code === 'swarm_closed')
      new Kept(who.swarm, who.name).closed();
    for (const board of [this.last, ...this.left]) if (board) board.stood = nowhere();
  }
}
