// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Refused } from '../../src/feeds/carryOut';
import type { Rows } from '../../src/feeds/count';
import { NOTHING } from '../../src/feeds/parts';
import type { Outcome, Press } from '../../src/feeds/press';
import { Shaping } from '../../src/feeds/shaping.svelte';
import { type Pressed, smallLineOf, spokenLine } from '../../src/feeds/smallLine';
import type { Follows } from '../../src/wire';

const now = () => Math.floor(Date.now() / 1000);

/** Every topic has brought one post that is ten days old, and as many of today as its name is long. No
 * two have names of the same length. */
function rowsOf({ topics }: Follows): Rows {
  const rows = topics.flatMap((name) => {
    const post = (item: number, ago: number) =>
      ({
        listed: { item: name.length * 100 + item, posted_at: now() - ago, topics: [name] },
      }) as Rows[0];
    return [...Array.from(name, (_, item) => post(item, 1)), post(99, 864_000)];
  });
  return rows.toSorted((a, b) => b.listed.posted_at - a.listed.posted_at);
}

/** An open sentence without anything drawn. `name` null: a new one, with these words in it. */
export class Shaped {
  feeds: ReadonlyMap<string, Follows>;
  isOffline = $state.raw(false);
  fitsNothing = $state.raw(false);
  readonly lacksNames = false;
  readonly best = null;
  running = $state.raw<Pressed | null>(null);
  wants = $state.raw<Follows>(NOTHING);
  called = $state.raw('');
  from = $state.raw<Follows>(NOTHING);
  readonly pressed: Press[] = [];
  readonly asked: string[] = [];
  readonly takenBack: string[] = [];
  /** No answer comes to a question about these. */
  silent: string[] = [];
  /** The server refuses a question about these. */
  refused: string[] = [];
  answer: (outcome: Outcome | Refused) => void = () => {};
  readonly shaping: Shaping;
  /** A single word that somebody looks at, as in the list of names. */
  looksAt = $state.raw<Follows | null>(null);
  readonly found = $derived.by(() => this.looksAt && this.shaping.rowsOf(this.looksAt));

  constructor(feeds: ReadonlyMap<string, Follows>, name: string | null, wants: Follows) {
    this.feeds = $state.raw(feeds);
    this.wants = wants;
    this.shaping = new Shaping(this, this, name);
    // Somebody looks at all of it.
    $effect.root(() => {
      $effect(() => void [this.seen(), this.shaping.leaving, this.found]);
    });
  }

  ask = (parts: Follows, signal: AbortSignal): Promise<Rows | null> => {
    const key = parts.topics.join(' ');
    this.asked.push(key);
    signal.addEventListener('abort', () => this.takenBack.push(key));
    if (this.silent.includes(key)) return new Promise(() => {});
    return Promise.resolve(this.refused.includes(key) ? null : rowsOf(parts));
  };

  carryOut = (press: Press): Promise<Outcome | Refused> => {
    this.pressed.push(press);
    const { promise, resolve } = Promise.withResolvers<Outcome | Refused>();
    this.answer = resolve;
    return promise;
  };

  change({ wants, called }: { wants?: Follows; called?: string }): void {
    if (wants) this.wants = wants;
    if (called !== undefined) this.called = called;
  }

  seen() {
    const { shaping } = this;
    const { button, isResting, wants } = shaping;
    const line = spokenLine(smallLineOf(shaping.momentAt(now()), now()));
    return { line, button, isResting, topics: wants.topics.join(' ') };
  }
}
