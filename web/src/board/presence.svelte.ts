// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import type { LiveSession } from './session.svelte';

/** A swarm that has not answered so long after another one is late, and the others go on without it. */
export const LATE_MS = 1_000;

/** It has something in a list, or soon will. */
export const isInside = ({ board, refusal, isAway, hasLine }: LiveSession) =>
  board !== null || (hasLine && !refusal && !isAway);

/** Of a list of several swarms: which of them are in it, and which are waited for. */
export class Presence {
  private readonly late = new SvelteSet<string>();
  private readonly clocks = new SvelteMap<string, ReturnType<typeof setTimeout>>();
  private readonly loaded = new SvelteMap<string, unknown>();
  readonly inside = $derived.by(() => this.known().filter(isInside));

  constructor(private readonly known: () => readonly LiveSession[]) {}

  /** `loaded` is another one after each answer. */
  hear(parts: readonly { swarm: string; loaded: unknown }[]): void {
    for (const { swarm, loaded } of parts) {
      if (this.loaded.get(swarm) === loaded) continue;
      this.loaded.set(swarm, loaded);
      this.answered(swarm);
    }
    const isIn = (name: string) => parts.some(({ swarm }) => swarm === name);
    for (const swarm of this.loaded.keys()) if (!isIn(swarm)) this.loaded.delete(swarm);
  }

  isAwaited({ swarm, board, silence }: LiveSession): boolean {
    // A page that is too old is not silent, and yet nothing comes any more.
    return silence === null && !board?.offlineSince && !this.late.has(swarm);
  }

  waitFor(swarms: readonly string[]): void {
    // On a slow line all of them take long, and none is late before one has answered.
    if ([...this.loaded.values()].every((loaded) => loaded === null)) return;
    for (const swarm of swarms) {
      if (this.clocks.has(swarm)) continue;
      this.clocks.set(
        swarm,
        setTimeout(() => this.late.add(swarm), LATE_MS),
      );
    }
  }

  /** Nobody looks at the list any more. */
  rest(): void {
    for (const swarm of [...this.clocks.keys()]) this.answered(swarm);
    this.loaded.clear();
  }

  private answered(swarm: string): void {
    clearTimeout(this.clocks.get(swarm));
    this.clocks.delete(swarm);
    this.late.delete(swarm);
  }
}
