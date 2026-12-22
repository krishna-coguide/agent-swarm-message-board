// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Held } from './held.svelte';
import { hear, letIn, readTalks, type Talk, type Talks } from './followed';
import type { Shared } from './shared';
import { Wants } from './wants';

/** What others say on the posts she follows. It stands in the Inbox. */
export class LiveTalks implements Talks<Held> {
  shown = $state.raw<readonly Talk<Held>[] | null>(null);
  latest = $state.raw<readonly Talk<Held>[]>([]);
  private isReading = false;
  /** She has let in what is only on its way. */
  private takesNext = false;
  private readonly wants = new Wants({ read: () => this.read() });

  constructor(
    private readonly shared: Shared,
    private readonly isOld: (row: Held) => boolean,
    /** Until nobody looks at the Inbox or its number any more. */
    private readonly signal: () => AbortSignal,
  ) {}

  /** Once the Inbox has its mark. */
  ask(): void {
    this.wants.want('read');
  }

  letIn(): void {
    letIn(this);
    this.takesNext = this.isReading;
  }

  private async read(): Promise<'done' | 'lost'> {
    const { calls, items, me } = this.shared;
    const followed = this.shared.followed();
    // It is asked again as soon as that is known.
    if (!followed) return 'done';
    this.isReading = true;
    const talks = await readTalks(
      followed,
      async (posts, before) => {
        const part = { topics: [], authors: [], posts: [...posts], everything: false };
        const answer = await calls
          .ask(
            { type: 'feed', source: { type: 'choices', ...part }, words: null, before },
            { signal: this.signal() },
          )
          .catch(() => 'lost' as const);
        if (answer === 'lost') return 'lost';
        // After a backup a post can be missing. The Inbox comes without them.
        if (answer.type === 'refused') return { rows: [], next: null };
        return { rows: answer.rows.map((row) => items.hearRow(row)), next: answer.next };
      },
      me,
      this.isOld,
    );
    const takes = this.takesNext;
    this.isReading = this.takesNext = false;
    if (talks === 'lost') return 'lost';
    hear(this, talks);
    if (takes) letIn(this);
    return 'done';
  }
}
