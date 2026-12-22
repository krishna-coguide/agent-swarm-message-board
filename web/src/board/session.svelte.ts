import { remember, swarms } from '../remembered';
import type { Session } from './board';
import { LiveBoard } from './board.svelte';
import { Connection, socketOf } from './connection';

/** One swarm in this page, whoever is signed in to it. */
export class LiveSession implements Session {
  board = $state.raw<LiveBoard | null>(null);
  refusal = $state.raw<Session['refusal']>(null);
  /** Since when each try to come in has failed, in ms. A board says so itself. */
  offlineSince = $state.raw<number | null>(null);
  /** The same as `board`. While nobody is let in it holds only what she typed. */
  private last = $state.raw<LiveBoard | null>(null);
  /** Of other names, for whose words this browser had no room. They wait here for them. */
  private left: LiveBoard[] = [];
  private connection: Connection | undefined;

  constructor(readonly swarm: string) {
    this.connect();
  }

  get writing(): Session['writing'] {
    return this.last;
  }

  /** Closing the page would lose words of somebody, whoever is signed in now. */
  get hasUnkept(): boolean {
    return [this.last, ...this.left].some((board) => board?.unkept);
  }

  /** Also when the door has let somebody in again. */
  connect(): void {
    this.connection?.close();
    this.refusal = null;
    this.offlineSince = null;
    const connection = new Connection(socketOf(this.swarm), {
      welcomed: (name, takesFiles) => {
        const known = swarms().find(({ swarm }) => swarm === this.swarm);
        if (known && known.name !== name) {
          // Another program on this host can set a cookie. A name that signed in here, in this tab
          // or another, was remembered before, so this is nobody's wish: no word goes out under it.
          connection.close();
          this.leave('foreign');
          return;
        }
        remember({ swarm: this.swarm, name });
        if (this.last?.me !== name) {
          this.last?.empty();
          if (this.last?.unkept) this.left.push(this.last);
          else this.last?.close();
          this.last = this.left.find(({ me }) => me === name) ?? new LiveBoard(this.swarm, name);
          this.left = this.left.filter((board) => board !== this.last);
        }
        this.board = this.last;
        this.offlineSince = null;
        this.board.connected(connection, takesFiles);
      },
      heard: (message) => this.last?.heard(message) ?? false,
      lost: () => this.last?.lost(),
      sentAway: () => this.leave(null),
      unreached: () => (this.offlineSince ??= Date.now()),
      shutOut: (refusal) => {
        this.last?.shutOut(refusal);
        // A page that is too old says so beside what stands there.
        if (refusal === 'unexpected' || refusal.code === 'version') this.refusal = refusal;
        else this.leave(refusal);
      },
    });
    this.connection = connection;
    connection.open();
  }

  close(): void {
    this.connection?.close();
    this.last?.close();
  }

  /** Nothing of the swarm stays on a screen that others can see. */
  private leave(refusal: Session['refusal']): void {
    this.refusal = refusal;
    this.board = null;
    this.last?.empty();
  }
}
