// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import type { Attached, Item } from '../wire';
import type { Board } from './board';
import { LIMITS } from './contract';
import type { Kept, TakingMark } from './kept';
import type { Mark } from './named';

/** What the post cannot say of a file its author takes back. `asked`: no answer so far. `refused`:
 * the server could not delete it. `gone`: it answered that the swarm has it no longer. `twice`: that
 * it still has it, because the same file was sent a second time. */
export type Taking = TakingMark['taking'] | 'gone' | 'twice';

/** The files that the reader takes back. What is not over is kept in this browser, because the post
 * can say already that a file was taken back while the server still has it. */
export class Takings {
  private readonly all = new SvelteMap<string, { on: Mark; file: string; taking: Taking }>();
  private readonly underWay = new SvelteSet<string>();
  private connections = 0;

  constructor(
    private readonly kept: Kept,
    private readonly ask: Board['ask'],
  ) {
    for (const mark of kept.takings()) this.all.set(keyOf(mark.on, mark.file), mark);
  }

  of(on: Mark, file: string): Taking | null {
    return this.all.get(keyOf(on, file))?.taking ?? null;
  }

  async take(on: Mark, file: string): Promise<void> {
    // Before it goes out, or a crash in between would forget it.
    this.set(on, file, 'asked');
    await this.once(on, file, () => this.settle(on, file));
  }

  /** With each connection. Twice does no harm. */
  connected(): void {
    this.connections += 1;
    for (const { on, file, taking } of this.all.values())
      if (isOpen(taking)) void this.once(on, file, () => this.askAgain(on, file));
  }

  /** She has sent them in another text since. */
  sentAgain(files: readonly Attached[]): void {
    for (const { on, file, taking } of this.all.values())
      if (taking === 'gone' && files.some((sent) => sent.file === file))
        this.set(on, file, 'twice');
  }

  /** Its author has seen the answers. */
  leave(item: Item): void {
    for (const { file } of item.files) {
      const taking = this.of(item, file);
      if (taking === 'gone' || taking === 'twice') this.all.delete(keyOf(item, file));
    }
  }

  /** What is under way is sent again by itself. */
  private async once(on: Mark, file: string, work: () => Promise<void>): Promise<void> {
    const key = keyOf(on, file);
    if (this.underWay.has(key)) return;
    this.underWay.add(key);
    await work();
    this.underWay.delete(key);
  }

  private async askAgain(on: Mark, file: string): Promise<void> {
    const found = await this.read(on);
    if (found.type === 'read' && found.item.posted_at === on.posted_at) {
      await this.settle(on, file);
    } else if (found.type === 'read' || found.refusal.code === 'not_found') {
      // After a power cut another post can have the number, and the same file.
      this.set(on, file, null);
    }
  }

  private async settle(on: Mark, file: string): Promise<void> {
    const answer = await this.ask({ type: 'take_back', item: on.item, file });
    const { connections } = this;
    // The page says that it is gone when the server does.
    await this.read(on);
    if (answer.type === 'taken_back') {
      if (answer.also_in.length) return this.set(on, file, 'twice');
      // Nobody has it any more, whatever was said of it beside another post.
      for (const one of this.all.values()) if (one.file === file) this.set(one.on, file, 'gone');
      return;
    }
    const { code } = answer.refusal;
    if (code === 'cannot_store') {
      this.set(on, file, 'refused');
      // There was a new one since the answer, and `connected` has passed over what was under way.
      if (connections !== this.connections) await this.askAgain(on, file);
    }
    if (code === 'not_found' || code === 'not_yours') this.set(on, file, null);
  }

  private read({ item }: Mark) {
    return this.ask({ type: 'read', item, room: LIMITS.room_min_chars });
  }

  private set({ item, posted_at }: Mark, file: string, taking: Taking | null): void {
    const on = { item, posted_at };
    if (taking) this.all.set(keyOf(on, file), { on, file, taking });
    else this.all.delete(keyOf(on, file));
    this.kept.keepTaking(on, file, taking && isOpen(taking) ? taking : null);
  }
}

const keyOf = ({ item, posted_at }: Mark, file: string) => `${item}/${posted_at}/${file}`;

const isOpen = (taking: Taking): taking is TakingMark['taking'] =>
  taking === 'asked' || taking === 'refused';
