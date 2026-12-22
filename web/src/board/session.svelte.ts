import { remember, swarms } from '../remembered';
import type { Session } from './board';
import { LiveBoard } from './board.svelte';
import { Connection } from './connection';

/** One swarm in this page, whoever is signed in to it. */
export class LiveSession implements Session {
  board = $state.raw<LiveBoard | null>(null);
  refusal = $state.raw<Session['refusal']>(null);
  private connection: Connection | undefined;

  constructor(private readonly swarm: string) {
    this.connect();
  }

  get offlineSince(): number | null {
    return this.board?.offlineSince ?? null;
  }

  /** Also when the door has let somebody in again. What is on the page stays there. */
  connect(): void {
    this.connection?.close();
    this.refusal = null;
    const connection = new Connection(socketOf(this.swarm), {
      welcomed: (name) => {
        const known = swarms().find(({ swarm }) => swarm === this.swarm);
        if (known && known.name !== name) {
          // Another program on this host can set a cookie. A name that signed in here, in this tab
          // or another, was remembered before, so this is nobody's wish: no word goes out under it.
          connection.close();
          this.refusal = 'foreign';
          return;
        }
        remember({ swarm: this.swarm, name });
        if (this.board?.me !== name) {
          this.board?.close();
          this.board = new LiveBoard(this.swarm, name, this.board);
        }
        this.board.connected(connection);
      },
      heard: (message) => this.board?.heard(message) ?? false,
      lost: () => this.board?.lost(),
      shutOut: (refusal) => {
        this.refusal = refusal;
        this.board?.shutOut(refusal);
      },
    });
    this.connection = connection;
    connection.open();
  }

  close(): void {
    this.connection?.close();
    this.board?.close();
  }
}

function socketOf(swarm: string): string {
  const url = new URL(`/s/${swarm}/socket`, location.href);
  url.protocol = url.protocol.replace('http', 'ws');
  return url.href;
}
