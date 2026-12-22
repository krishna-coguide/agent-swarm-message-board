import { onForgotten, type Remembered } from '../remembered';
import { apart } from './apart.svelte';
import { Calls } from './calls';
import { Connection, socketOf } from './connection';
import { Items } from './held.svelte';
import { Kept } from './kept';
import { LiveList } from './list.svelte';
import { Shared } from './shared';

const SWARM = { type: 'swarm' } as const;

/** How many posts are new in a swarm that is not open. It only watches and reads the first posts,
 * so no word goes out from here, and it is not remembered as the swarm that was open last. */
export class LiveCount {
  private isClosed = $state.raw(false);
  private readonly calls = new Calls();
  private readonly shared: Shared;
  private readonly list: LiveList;
  private readonly connection: Connection;
  private readonly stopListening: () => void;

  constructor({ swarm, name }: Remembered) {
    const kept = new Kept(swarm, name);
    this.shared = new Shared(this.calls, new Items(), kept, name, (item) => kept.isRead(item));
    this.list = apart(() => new LiveList(SWARM, '', this.shared));
    this.connection = new Connection(socketOf(swarm), {
      welcomed: (welcome) => {
        // By a cookie that nobody here has asked for. The door says so when the swarm is opened.
        if (welcome === name) this.connected();
        else this.close();
      },
      heard: (message) => this.shared.heard(message),
      lost: () => this.calls.disconnected(),
      shutOut: () => this.close(),
    });
    this.stopListening = onForgotten(swarm, () => this.close());
    this.connection.open();
  }

  /** 0 also while nothing is known, and when the server lets nobody in. */
  get news(): number | 'many' {
    return this.isClosed ? 0 : this.list.news;
  }

  close(): void {
    this.isClosed = true;
    this.stopListening();
    this.connection.close();
  }

  private connected(): void {
    this.calls.connected((id, call) => this.connection.call(id, call));
    void this.calls.ask({ type: 'watch', source: SWARM });
    for (const live of this.shared.live()) live.connected();
  }
}
