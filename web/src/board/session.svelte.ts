// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { mark, remember, swarms } from '../remembered';
import type { Session } from './board';
import { LiveBoard } from './board.svelte';
import { Connection, socketOf } from './connection';
import { nowhere } from './stood';

/** One swarm in this page, whoever is signed in to it. */
export class LiveSession implements Session {
  board = $state.raw<LiveBoard | null>(null);
  refusal = $state.raw<Session['refusal']>(null);
  /** Since when each try to come in has failed, in ms. A board says so itself. */
  offlineSince = $state.raw<number | null>(null);
  crowd = $state.raw<Session['crowd']>(null);
  /** Sent away, and the line waits for a page of this browser that holds a new password. */
  isAway = $state.raw(false);
  /** The same as `board`. While nobody is let in it holds only what she typed. */
  private last = $state.raw<LiveBoard | null>(null);
  /** Of other names, for whose words this browser had no room. They wait here for them. */
  private left: LiveBoard[] = [];
  private connection: Connection | undefined;

  constructor(readonly swarm: string) {
    void this.connect();
  }

  get writing(): Session['writing'] {
    return this.last;
  }

  /** Closing the page would lose words of somebody, whoever is signed in now. */
  get hasUnkept(): boolean {
    return [this.last, ...this.left].some((board) => board?.unkept);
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
          this.last = this.left.find(({ me }) => me === name) ?? new LiveBoard(this.swarm, name);
          this.left = this.left.filter((board) => board !== this.last);
        }
        this.board = this.last;
        this.offlineSince = null;
        if (this.crowd) this.crowd = 'gone';
        this.board.connected(connection, takesFiles);
        resolve(null);
      },
      heard: (message) => this.last?.heard(message) ?? false,
      lost: () => this.last?.lost(),
      sentAway: () => {
        // Whatever new password was made here, it was used now or replaced.
        if (this.last) mark({ swarm: this.swarm, name: this.last.me }, 'untried', false);
        this.leave(null);
        this.isAway = true;
      },
      waited: () => (this.isAway = false),
      unreached: () => (this.offlineSince ??= Date.now()),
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
        if (refusal === 'unexpected' || refusal.code === 'version') this.refusal = refusal;
        else this.leave(refusal);
        this.crowd = null;
        resolve(refusal);
      },
    });
    this.connection = connection;
    connection.open();
    return promise;
  }

  /** While the door signs her in with another password. What she typed stays. */
  rest(): void {
    this.connection?.close();
    this.connection = undefined;
    this.leave(null);
    this.isAway = false;
  }

  /** She has seen that there is room, if there is. */
  goThrough(): void {
    if (this.crowd === 'gone') this.crowd = null;
  }

  close(): void {
    this.connection?.close();
    this.last?.close();
  }

  /** Nothing of the swarm stays on a screen that others can see. */
  private leave(refusal: Session['refusal']): void {
    this.refusal = refusal;
    this.crowd = null;
    this.board = null;
    this.last?.empty();
    if (refusal === null) return;
    for (const board of [this.last, ...this.left]) if (board) board.stood = nowhere();
  }
}
