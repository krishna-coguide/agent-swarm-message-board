// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { createSubscriber } from 'svelte/reactivity';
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
  private readonly calls = new Calls();
  /** Null before the first welcome and once it is closed: nothing of a swarm that lets nobody in
   * stays here. */
  private counted = $state.raw<{ shared: Shared; list: LiveList } | null>(null);
  private readonly connection: Connection;
  private readonly stopListening: () => void;
  private readonly watchKept: () => void;

  constructor({ swarm, name }: Remembered) {
    const kept = new Kept(swarm, name);
    // Another tab may have it open.
    this.watchKept = createSubscriber((update) => {
      const hear = () => {
        kept.readMarks();
        this.counted?.list.readOpened();
        update();
      };
      window.addEventListener('storage', hear);
      return () => window.removeEventListener('storage', hear);
    });
    const begin = () => {
      const shared = new Shared(this.calls, new Items(), kept, name, (item) => {
        this.watchKept();
        return kept.isRead(item);
      });
      return { shared, list: apart(() => new LiveList(SWARM, '', shared)) };
    };
    this.connection = new Connection(socketOf(swarm), {
      welcomed: (welcome) => {
        // By a cookie that nobody here has asked for. The door says so when the swarm is opened.
        if (welcome !== name) return this.close();
        this.counted ??= begin();
        this.connected();
      },
      heard: (message) => this.counted?.shared.heard(message) ?? false,
      lost: () => this.calls.disconnected(),
      sentAway: () => (this.counted = null),
      shutOut: () => this.close(),
    });
    this.stopListening = onForgotten(swarm, () => this.close());
    this.connection.open();
  }

  /** 0 also while nothing is known, and when the server lets nobody in. */
  get news(): number | 'many' {
    // Also while there is no number: what is read elsewhere is not to come back as new here.
    this.watchKept();
    return this.counted?.list.news ?? 0;
  }

  close(): void {
    this.counted = null;
    this.stopListening();
    this.connection.close();
  }

  private connected(): void {
    this.calls.connected((id, call) => this.connection.call(id, call));
    void this.calls.ask({ type: 'watch', source: SWARM });
    for (const live of this.counted?.shared.live() ?? []) live.connected();
  }
}
