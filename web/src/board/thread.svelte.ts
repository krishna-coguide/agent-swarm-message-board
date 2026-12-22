// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { createSubscriber } from 'svelte/reactivity';
import type { Item, Row } from '../wire';
import type { Gap, Thread } from './board';
import { LIMITS } from './contract';
import type { Held } from './held.svelte';
import type { Mark } from './named';
import type { Live, Shared } from './shared';
import {
  type Discussion,
  type Hole,
  isHole,
  type Read,
  type Room,
  STEP,
  ThreadKeeper,
} from './thread';

/** Characters of comments in one answer. */
const ROOMS: Record<Room, number> = {
  // More at once would hold up a browser that draws them.
  some: 40_000,
  most: LIMITS.room_max_chars,
  least: LIMITS.room_min_chars,
};

class LiveDiscussion implements Discussion<Held> {
  post = $state.raw<Held | 'gone' | null>(null);
  parts = $state.raw<(Held | Hole<Held>)[]>([]);
  waiting = $state.raw<Held[]>([]);
}

export class LiveThread implements Thread, Live {
  private readonly held = new LiveDiscussion();
  private readonly keeper: ThreadKeeper<Held>;
  private readonly shownParts = $derived(
    this.held.parts.flatMap((part): (Item | Gap)[] => {
      if (isHole(part)) return [this.gap(part)];
      return part.asItem ? [part.asItem] : [];
    }),
  );
  private readonly waitingItems = $derived(this.held.waiting.flatMap(({ asItem }) => asItem ?? []));
  private unused = new AbortController();
  private readonly look = createSubscriber(() => this.use());

  constructor(
    address: number,
    private readonly shared: Shared,
  ) {
    const kind = shared.items.get(address)?.kind;
    const answers = kind?.type === 'comment' ? kind.to : null;
    this.keeper = new ThreadKeeper(
      address,
      answers,
      this.held,
      (item, room) => this.read(item, room),
      shared.isOurs,
    );
  }

  get parts(): readonly (Item | Gap)[] {
    this.look();
    return this.shownParts;
  }

  get post(): Item | 'gone' | null {
    this.look();
    const { post } = this.held;
    return post && post !== 'gone' ? (post.asItem ?? null) : post;
  }

  get waiting(): readonly Item[] {
    this.look();
    return this.waitingItems;
  }

  letIn(): void {
    this.keeper.letIn();
  }

  connected(): void {
    this.keeper.connected();
  }

  knock({ listed: { kind } }: Row): void {
    if (kind.type === 'comment') this.keeper.knock(kind.on);
  }

  isOn(post: number | null): boolean {
    const { post: held } = this.held;
    return held !== null && held !== 'gone' && held.item === post;
  }

  /** A comment of this page is stored here. Calls back when it is shown, or nobody looks. */
  wrote(comment: Mark, then: () => void): void {
    this.keeper.wrote(comment, then);
    this.unused.signal.addEventListener('abort', then);
  }

  private gap({ id, loaded, left, reading, answers }: Hole<Held>): Gap {
    return {
      type: 'gap',
      id: `gap ${id}`,
      count: loaded.length + left,
      items: left || loaded.length > STEP ? null : loaded.flatMap(({ asItem }) => asItem ?? []),
      answers: answers.length
        ? { count: answers.length, show: () => this.keeper.showAnswers(id) }
        : null,
      reading,
      readFirst: () => this.keeper.readOn(id, 'first'),
      readLast: () => this.keeper.readOn(id, 'last'),
    };
  }

  private use(): () => void {
    this.shared.threads.add(this);
    this.keeper.connected();
    return () => {
      this.shared.threads.delete(this);
      this.keeper.leave();
      this.unused.abort();
      this.unused = new AbortController();
    };
  }

  private async read(item: number, room: Room): ReturnType<Read<Held>> {
    const { calls, items } = this.shared;
    const answer = await calls
      .ask({ type: 'read', item, room: ROOMS[room] }, { signal: this.unused.signal })
      // Somebody passed by, and it was not even sent.
      .catch(() => 'lost' as const);
    if (answer === 'lost') return 'lost';
    if (answer.type === 'refused') {
      return answer.refusal.code === 'not_found' ? 'gone' : 'lost';
    }
    return {
      ...answer,
      item: items.hearText(answer.item),
      comments: answer.comments.map((comment) => items.hearText(comment)),
    };
  }
}
