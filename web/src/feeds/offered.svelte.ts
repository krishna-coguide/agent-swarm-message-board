// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { untrack } from 'svelte';
import { apart } from '../board/apart.svelte';
import { LIMITS } from '../board/contract';
import { Registry } from '../board/shared';
import type { Follows, Topic } from '../wire';
import { Asked } from './asked.svelte';
import { beside, type Choices, choicesOf, type Group } from './choices';
import type { Rows } from './count';
import type { Shaping } from './shaping.svelte';

type Known = {
  me: string;
  /** Those used last. */
  topics: readonly Topic[];
  /** False: nobody has said yet which there are. */
  hasTopics: boolean;
  /** There are more than these. */
  hasOlder: boolean;
  following: Follows;
  /** The first page of all she follows. */
  heard: Rows;
};

export type Swarm = {
  /** Null until all of it is there. */
  readonly known: Known | null;
  /** Members whose names begin so. Null if the server has refused it. */
  membersFrom(start: string, signal: AbortSignal): Promise<readonly string[] | null>;
  /** A topic of exactly this name. */
  hasTopic(name: string, signal: AbortSignal): Promise<boolean | null>;
};

type Look = { members: readonly string[]; older: boolean };

/** So long nobody has pressed a key. */
const REST_MS = 150;

const NONE: Choices = { groups: [], fitsNothing: false, best: null };

/** The names she can put into an open sentence. They stay as they are until she types, or takes a word
 * in or out: what the page hears meanwhile moves no row under her eyes. */
export class Offered {
  private readonly looks = new Registry<Asked<Look>>();

  constructor(
    private readonly swarm: Swarm,
    private readonly shaping: () => Shaping,
  ) {}

  /** Who is in the swarm may be asked about again. */
  askAnew(): void {
    this.looks.clear();
  }

  private readonly isKnown = $derived.by(() => this.swarm.known !== null);
  private readonly hasTopics = $derived.by(() => this.swarm.known?.hasTopics ?? false);

  /** As it was at her last key or press. */
  private readonly asOf = $derived.by(() => {
    const { choosing, wants } = this.shaping();
    if (!choosing || !this.isKnown) return null;
    const known = untrack(() => this.swarm.known);
    // Once the topics are heard of, they come in without a key.
    return known && { ...known, hasTopics: this.hasTopics, typed: choosing.typed, wants };
  });

  /** Null: it is not known yet whether any name fits. */
  private readonly found = $derived.by(
    () => this.asOf && this.choicesFor(this.asOf.typed, this.look()),
  );

  private choicesFor(typed: string, look: Look | null): Choices | null {
    if (!this.asOf) return null;
    const older = look?.older ? [quiet(lettersOf(typed))] : [];
    return choicesOf({
      ...this.asOf,
      typed,
      topics: [...this.asOf.topics, ...older],
      names: look && { typed, found: look.members },
    });
  }

  /** Until it is known, what the letters before the last ones have brought. */
  private readonly shown = $derived.by((): Choices => {
    if (!this.asOf) return NONE;
    if (this.found) return this.found;
    const letters = lettersOf(this.asOf.typed);
    for (let length = letters.length - 1; length > 0; length -= 1) {
      const typed = letters.slice(0, length);
      const choices = this.choicesFor(typed, this.looks.known(typed)?.known ?? null);
      if (choices) return choices;
    }
    return this.choicesFor('', null) ?? NONE;
  });

  get groups(): readonly Group[] {
    return this.shown.groups;
  }

  /** There are more than those that stand here, and nobody can say which. */
  get lacksNames(): boolean {
    return this.isKnown && !this.hasTopics;
  }

  get fitsNothing(): boolean {
    return this.shown.fitsNothing;
  }

  /** What fits her letters best. Null as well while it is still looked for. */
  get best(): Follows | null {
    return this.found?.best ?? null;
  }

  /** The word above or below the marked one. Null: there is none. */
  beside(by: 1 | -1): Follows | null {
    return beside(this.groups, this.shaping().hand, by);
  }

  private look(): Look | null {
    if (!this.asOf) return null;
    const { topics, hasTopics, hasOlder } = this.asOf;
    const letters = lettersOf(this.asOf.typed);
    if (!letters || !hasTopics) return null;
    // Nothing and nobody is called otherwise.
    const isName = /^[a-z0-9][a-z0-9-]*$/.test(letters) && letters.length <= LIMITS.name_max_chars;
    if (!isName) return { members: [], older: false };
    const isOlder = hasOlder && !topics.some(({ name }) => name === letters);
    const look = this.looks.get(letters, () =>
      apart(
        () =>
          new Asked(async (signal) => {
            const [members, older] = await Promise.all([
              this.swarm.membersFrom(letters, signal),
              isOlder && this.swarm.hasTopic(letters, signal),
            ]);
            return members && older !== null ? { members, older } : null;
          }),
      ),
    );
    look.look(REST_MS);
    return look.known;
  }
}

const lettersOf = (typed: string) => typed.trim().toLowerCase();

/** Only its name is known, and that nothing has moved in it for long. */
const quiet = (name: string): Topic => ({
  name,
  posts: 0,
  last_item: 0,
  last: 0,
  hours: [],
  recent_authors: [],
});
