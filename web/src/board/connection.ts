// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Limit, Refusal } from '../wire';
import { type AnyCall, isServerMessage, type ServerMessage } from './checks';
import { LIMITS, VERSION } from './contract';

const SILENCE_MAX_MS = LIMITS.silence_max_seconds * 1_000;
/** From the first knock to the welcome. */
const OPENING_MAX_MS = LIMITS.opening_max_seconds * 1_000;
const LOOK_EVERY_MS = 5_000;
const PAUSE_MAX_MS = 30_000;
/** While somebody looks at it and only has to close another window. */
const ASK_FOR_ROOM_EVERY_MS = 5_000;

type ClientMessage =
  | { type: 'hello'; version: number; sign_in: { type: 'cookie' } }
  | { type: 'call'; id: number; call: AnyCall }
  | { type: 'beat' };

/** What is for whoever asked or watches. */
export type Heard = Exclude<ServerMessage, { type: 'welcome' | 'beat' }>;

type Listener = {
  welcomed(name: string, takesFiles: boolean): void;
  /** False if it is not what was asked for. Then this page and the server do not fit together. */
  heard(message: Heard): boolean;
  lost(): void;
  /** After `lost`: what the server sent must go. It may let her in again in a moment, or never. */
  sentAway?(): void;
  /** After `sentAway`: no other page of this browser holds a new password, and it tries once more. */
  waited?(): void;
  /** A try has failed before anybody was let in. `isCrowded`: only because as many are open under her
   * name as may be. */
  unreached?(isCrowded: boolean): void;
  /** So many are open that there is no room for this one. It asks on by itself. */
  crowdedOut?(limit: Limit): void;
  /** For good: it does not connect again. */
  shutOut(refusal: Refusal | 'unexpected'): void;
};

/** Doubles from 1 s. A random part keeps many pages from coming back at the same moment. */
const pauseMs = (failures: number) =>
  Math.min(1_000 * 2 ** failures, PAUSE_MAX_MS) * (0.5 + Math.random() / 2);

/** One line to one swarm, connected again whenever it breaks. */
export class Connection {
  private socket: WebSocket | undefined;
  private isWelcome = false;
  /** Sent away since the last welcome. */
  private isLastTry = false;
  private openedAt = 0;
  private heardAt = 0;
  private failures = 0;
  private pause: ReturnType<typeof setTimeout> | undefined;
  /** In ms. Before it nobody who looks shortens the pause. */
  private notBefore = 0;
  private readonly closed = new AbortController();

  constructor(
    private readonly address: string,
    private readonly listener: Listener,
  ) {}

  /** Call `close` when nobody needs it any more. */
  open(): void {
    const { signal } = this.closed;
    const clock = setInterval(() => this.look(), LOOK_EVERY_MS);
    signal.addEventListener('abort', () => clearInterval(clock));
    // Somebody is there again, or the network is: no reason to wait for the clock.
    document.addEventListener('visibilitychange', () => this.wake(), { signal });
    window.addEventListener('online', () => this.wake(), { signal });
    // Silence would tell it only much later.
    window.addEventListener('offline', () => this.socket && this.lose(), { signal });
    this.connect();
  }

  close(): void {
    this.closed.abort();
    clearTimeout(this.pause);
    this.leave();
  }

  call(id: number, call: AnyCall): void {
    this.send({ type: 'call', id, call });
  }

  private connect(): void {
    clearTimeout(this.pause);
    this.pause = undefined;
    const socket = new WebSocket(this.address);
    this.socket = socket;
    this.openedAt = this.heardAt = Date.now();
    // An old socket can still speak while a dead line is being closed. Nobody listens to it.
    const ifCurrent = (then: () => void) => () => {
      if (this.socket === socket) then();
    };
    socket.onopen = ifCurrent(() =>
      this.send({ type: 'hello', version: VERSION, sign_in: { type: 'cookie' } }),
    );
    socket.onclose = ifCurrent(() => this.lose());
    socket.onmessage = ({ data }) => ifCurrent(() => this.hear(data))();
  }

  private hear(data: unknown): void {
    this.heardAt = Date.now();
    const message = parsed(data);
    if (!isServerMessage(message)) return this.end('unexpected');
    switch (message.type) {
      case 'beat':
        return this.send({ type: 'beat' });
      case 'welcome':
        this.isWelcome = true;
        this.isLastTry = false;
        return this.listener.welcomed(message.name, message.takes_files);
      case 'refused':
        // Whoever has another password now is sent away in the middle of anything: with the number of
        // a watch answered long ago, or of a call, which may have been stored by an earlier try.
        if (message.id !== null && message.refusal.code !== 'bad_credential') break;
        if (message.refusal.code === 'over_limit') {
          const { limit, seconds } = message.refusal;
          const isKnown = limit === 'connections';
          // Her cookie is good, so another password would be news again.
          if (isKnown) this.isLastTry = false;
          this.listener.crowdedOut?.(limit);
          return this.lose(seconds, isKnown);
        }
        if (message.refusal.code === 'bad_credential' && !this.isLastTry)
          return void this.tryOnceMore();
        return this.end(message.refusal.code === 'malformed' ? 'unexpected' : message.refusal);
    }
    if (!this.listener.heard(message)) this.end('unexpected');
  }

  /** Nobody tells a page that its computer slept, or that the line is dead. */
  private look(): void {
    const silenceMax = this.isWelcome ? SILENCE_MAX_MS : OPENING_MAX_MS;
    if (this.socket && Date.now() - this.heardAt > silenceMax) this.lose();
  }

  private wake(): void {
    if (document.visibilityState === 'hidden') return;
    this.look();
    if (this.pause !== undefined && Date.now() >= this.notBefore) this.connect();
  }

  /** The server can say for how many seconds it is of no use to ask again: so long lines that are
   * dead already count too. But of `ownLines` she can close one, and then there is room at once. */
  private lose(seconds = 0, ownLines = false): void {
    // Not at once, or a server that lets us in and drops us is asked every second.
    if (Date.now() - this.openedAt > PAUSE_MAX_MS) this.failures = 0;
    if (!this.isWelcome) this.listener.unreached?.(ownLines);
    this.leave();
    const least = seconds * 1_000;
    this.notBefore = ownLines ? 0 : Date.now() + least;
    const isLooking = ownLines && document.visibilityState !== 'hidden';
    const pause = isLooking ? ASK_FOR_ROOM_EVERY_MS : least + pauseMs(this.failures);
    this.pause = setTimeout(() => this.connect(), pause);
    if (!ownLines) this.failures += 1;
  }

  private end(refusal: Refusal | 'unexpected'): void {
    this.close();
    this.listener.shutOut(refusal);
  }

  /** Another page of this browser may have changed the password. The server ends the open lines
   * before that page has the new cookie. */
  private async tryOnceMore(): Promise<void> {
    this.isLastTry = true;
    this.leave();
    this.listener.sentAway?.();
    const { signal } = this.closed;
    // Alone, so it waits for every page that shares it. It is let go at once, and rejects only if
    // this line is closed meanwhile.
    await navigator.locks.request(this.address, { signal }, () => {}).catch(() => {});
    if (signal.aborted) return;
    this.listener.waited?.();
    this.connect();
  }

  private leave(): void {
    const { socket, isWelcome } = this;
    this.socket = undefined;
    this.isWelcome = false;
    socket?.close();
    if (isWelcome) this.listener.lost();
  }

  private send(message: ClientMessage): void {
    this.socket?.send(JSON.stringify(message));
  }
}

/** Every other line of this browser that is sent away waits until this is let go, and then finds the
 * new cookie. Two pages can hold them at once. Nobody waits for the lock itself here: behind a line
 * that is waiting it comes late. Gives back what lets it go. */
export const holdLines = (swarm: string) => hold(socketOf(swarm));

/** The browser lets it go too when the page closes. */
export function hold(lock: string): () => void {
  const { promise, resolve } = Promise.withResolvers<null>();
  void navigator.locks.request(lock, { mode: 'shared' }, () => promise);
  return () => resolve(null);
}

export function socketOf(swarm: string): string {
  const url = new URL(`/s/${swarm}/socket`, location.href);
  url.protocol = url.protocol.replace('http', 'ws');
  return url.href;
}

function parsed(data: unknown): unknown {
  try {
    return typeof data === 'string' ? JSON.parse(data) : undefined;
  } catch {
    return undefined;
  }
}
