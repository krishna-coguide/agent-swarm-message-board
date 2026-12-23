// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { SvelteMap } from 'svelte/reactivity';
import { LIMITS } from '../board/contract';
import type { Follows } from '../wire';
import type { Refused } from './carryOut';
import { type Counted, counted } from './count';
import { saidOf, UNNAMED } from './names';
import { carriedOver, countOf, isNothing, isSame, NOTHING, plus, shared, without } from './parts';
import type { Feeds, Outcome, Press } from './press';
import type { Done, Hand, Moment, Pressed } from './smallLine';
import { type AskRows, Tried, type Tries } from './tried.svelte';

/** Whoever holds the presses outlives the page of the feed. If she comes back while one is under way,
 * she gets the open sentence again and no second one. */
export type Around = {
  readonly ask: AskRows;
  /** By name, as last heard, and after a press before its answer is given here. A sentence is opened only
   * once there is something here, or its feed would look ended. */
  readonly feeds: Feeds;
  readonly isOffline: boolean;
  /** No topic and nobody has a name like the one she looks for. */
  readonly fitsNothing: boolean;
  /** Which topics there are has not been heard of yet. */
  readonly lacksNames: boolean;
  /** What fits her letters best. Null: nothing does, or it is not known yet. */
  readonly best: Follows | null;
  /** Without an answer yet: from the moment of the press, or a second one would slip through. */
  readonly running: Pressed | null;
  /** It also clears the begun sentence that has become a feed: she may be on another page by then. */
  carryOut(press: Press, pressed: Pressed): Promise<Outcome | Refused>;
};

/** Her words, wherever they are kept. */
export type Words = {
  readonly wants: Follows;
  readonly called: string;
  /** Of a new one: what stood in it before she touched it. */
  readonly from: Follows;
  change(change: { wants?: Follows; called?: string }): void;
};

/** A sentence while it is open: what she does to it, and what follows from that for all that shows it. */
export class Shaping {
  /** What the feed holds. Null: it has no name yet. */
  private saw = $state.raw<Follows | null>(null);
  /** What she has marked herself. */
  private marked = $state.raw<Hand | null>(null);
  done = $state.raw<Done | null>(null);
  private chooses = $state.raw<{ typed: string } | null>(null);
  private naming = $state.raw<{ isOdd: boolean } | null>(null);
  private last = $state.raw<Moment['last']>(null);
  /** Those that have ended here, and what brings them back. */
  readonly ended = new SvelteMap<string, Follows>();
  /** Its end is under way. It goes from her feeds before that is answered here, and keeps its row. */
  private ending = $state.raw<readonly [string, Follows] | null>(null);
  private tried: Tried;
  /** It is kept, and what it brings now is on its way. Then the sentence closes by itself. */
  isClosing = $state(false);

  constructor(
    private readonly around: Around,
    private readonly words: Words,
    /** Null: a new one. */
    readonly name: string | null = null,
  ) {
    this.tried = $state.raw(new Tried(around.ask));
    if (name !== null) this.saw = words.wants;
  }

  get wants(): Follows {
    return this.words.wants;
  }

  get called(): string {
    return this.words.called;
  }

  get isNaming(): boolean {
    return this.naming !== null;
  }

  get running(): Pressed | null {
    return this.around.running;
  }

  /** Those with a name, also the ones that have ended here. */
  get others(): [string, Follows][] {
    const { ended, ending } = this;
    const { feeds } = this.around;
    const named = [...feeds].filter(([name]) => !UNNAMED.includes(name));
    const gone = [...ended];
    if (ending && !ended.has(ending[0])) gone.push([...ending]);
    return [...named, ...gone.filter(([name]) => !feeds.has(name))];
  }

  get names(): string[] {
    return this.others.map(([name]) => name);
  }

  /** Here, in a terminal or in another tab. */
  readonly isEnded = $derived.by(
    () => this.name !== null && (this.ended.has(this.name) || !this.around.feeds.has(this.name)),
  );
  /** Without a word there is nothing to do but choose. */
  readonly choosing = $derived.by(() => {
    if (this.isEnded) return null;
    return this.chooses ?? (isNothing(this.wants) ? { typed: '' } : null);
  });
  /** What would happen if she pressed now. While she types, that is the name that fits best. */
  readonly hand = $derived.by((): Hand | null => {
    const { marked } = this;
    // It can have ended elsewhere, under her hand.
    if (marked?.type === 'ends' && !this.names.includes(marked.name)) return null;
    if (marked || !this.choosing) return marked;
    const { best } = this.around;
    return best && { type: 'adds', part: best };
  });
  /** Of a new one only what she follows still: that is what she could take to be over. */
  private readonly takenOut = $derived.by(() => {
    const out = without(this.stood, this.wants);
    return this.saw ? out : shared(out, this.around.feeds.get('following') ?? NOTHING);
  });
  /** By her, not by somebody else since. Emptied and then ended, it comes back as it was. */
  readonly isChanged = $derived.by(() => {
    if (!this.saw || (this.isEnded && isNothing(this.wants))) return false;
    return !isSame(this.saw, this.wants);
  });
  private readonly isOver = $derived.by(() => countOf(this.wants) > LIMITS.subscription_max_parts);
  /** How many she has, if there is no room for one more with a name. */
  readonly noRoom = $derived.by(() => {
    const named = [...this.around.feeds.keys()].filter((name) => !UNNAMED.includes(name)).length;
    return named >= LIMITS.agent_max_subscriptions - 1 ? named : null;
  });
  private readonly full = $derived.by(() => (this.name === null ? this.noRoom : null));

  /** A new one has no room. Her others stand below it, and stay when one of them has ended. */
  readonly needsRoom = $derived.by(
    () => this.name === null && (this.full !== null || this.ended.size > 0 || this.ending !== null),
  );

  /** What it would have brought. Null until the answer is there. */
  readonly rows = $derived.by(() => this.tried.rowsOf(this.wants));

  /** Whatever was answered is forgotten, and asked for again while somebody looks at it. */
  askAnew(): void {
    this.tried = new Tried(this.around.ask);
  }

  /** Of a single word, for the list she chooses from. Reactive. */
  rowsOf(part: Follows): Tries {
    return this.tried.rowsOf(part);
  }

  /** What her last press has led to. Somebody can have made room meanwhile, or left the name free. */
  private readonly led = $derived.by(() => {
    const { last, noRoom, around } = this;
    if (last?.outcome.type === 'full' && (noRoom ?? 0) < last.outcome.named) return null;
    if (last?.outcome.type === 'taken' && !around.feeds.has(last.pressed.name)) return null;
    return last;
  });

  /** With the word under her hand and without it, once both answers are there. */
  private readonly compared = $derived.by(() => {
    const { hand, wants, rows } = this;
    if (!hand || hand.type === 'ends' || !rows || rows === 'refused') return null;
    const isNew = hand.type === 'adds';
    const other = isNew ? plus(wants, hand.part) : without(wants, hand.part);
    const others = this.tried.rowsOf(other, true);
    if (!others || others === 'refused') return null;
    return { hand, withIt: isNew ? others : rows, without: isNew ? rows : others };
  });

  /** The numbers of the rows that would go with the word under her hand. */
  readonly leaving = $derived.by((): readonly number[] => {
    if (!this.compared) return [];
    const { withIt, without } = this.compared;
    const stays = without.map(({ listed }) => listed.item);
    return withIt.map(({ listed }) => listed.item).filter((item) => !stays.includes(item));
  });

  /** What stands on the one spot. Null: nothing does. */
  readonly button = $derived.by((): Pressed['type'] | null => {
    if (this.isEnded) return 'bringsBack';
    const isEmpty = isNothing(this.wants);
    if (this.name !== null && isEmpty) return 'ends';
    if (this.choosing || isEmpty) return null;
    if (this.name !== null) return this.isChanged || this.isClosing ? 'keeps' : 'ends';
    return this.full === null ? 'keeps' : null;
  });

  /** No press counts while another one is on its way, or without a line: what she pressed an hour ago is
   * no longer in her mind. */
  readonly takesPresses = $derived.by(() => !this.around.running && !this.around.isOffline);

  /** It stands there and takes no press. */
  readonly isResting = $derived.by(() => {
    if (!this.takesPresses) return true;
    if (this.button !== 'keeps') return false;
    if (this.isClosing && !this.isChanged) return true;
    return this.isOver || (this.name === null && !this.said.isFree);
  });

  private readonly said = $derived.by(() =>
    saidOf(this.called, this.naming?.isOdd ?? false, this.around.feeds),
  );

  momentAt(now: number): Moment {
    const { name, hand, takenOut, isChanged, led, full, compared, rows, wants } = this;
    const { isOffline, running } = this.around;
    // The first word has nothing to be compared with.
    const isFirst = isNothing(wants) && compared;
    let counts: Counted | null =
      rows && rows !== 'refused' && !isNothing(wants) ? counted([rows], now) : null;
    if (compared) {
      const { withIt, without } = compared;
      counts = counted(isFirst ? [withIt] : [withIt, without], now);
    }
    return {
      name,
      // Without both answers the line speaks of the sentence as it stands.
      hand: hand?.type === 'ends' ? hand : isFirst ? null : (compared?.hand ?? null),
      wants,
      counted: counts,
      choosing: this.choosing && {
        fitsNothing: this.around.fitsNothing,
        lacksNames: this.around.lacksNames,
      },
      naming: this.naming && this.said,
      takenOut,
      isChanged,
      parts: { count: countOf(wants), most: LIMITS.subscription_max_parts },
      running,
      isOffline,
      last:
        led ??
        (this.isEnded && name !== null
          ? { pressed: { type: 'ends', name }, outcome: { type: 'ended', brings: wants } }
          : null),
      full,
      places: LIMITS.agent_max_subscriptions,
    };
  }

  // What she does. What was said of her last press goes with the next key or press, not when she only
  // points at something.

  point(hand: Hand | null): void {
    this.marked = hand;
  }

  /** `typed`: what she looks for. */
  choose(typed = ''): void {
    if (this.isEnded) return;
    this.acts();
    this.naming = null;
    this.chooses = { typed };
  }

  stopChoosing(): void {
    this.acts();
    this.chooses = null;
  }

  take(part: Follows): void {
    const wants = plus(this.wants, part);
    if (countOf(wants) > LIMITS.subscription_max_parts) return;
    this.chooses = null;
    this.edit(wants, { type: 'added', part });
  }

  takeOut(part: Follows): void {
    this.edit(without(this.wants, part), { type: 'takenOut', part });
  }

  /** Where it stood before. */
  putBack(part: Follows): void {
    const wants = plus(this.wants, part);
    this.edit(plus(shared(this.stood, wants), wants), { type: 'added', part });
  }

  private get stood(): Follows {
    return this.saw ?? this.words.from;
  }

  /** The caret goes into the name, or out of it. */
  call(isNaming: boolean): void {
    this.acts();
    this.naming = isNaming ? { isOdd: false } : null;
  }

  type(called: string, isOdd: boolean): void {
    this.acts();
    this.naming = { isOdd };
    this.words.change({ called });
  }

  async keep(): Promise<void> {
    if (this.button !== 'keeps' || this.isResting) return;
    const { saw, wants, called } = this;
    const name = this.name ?? called;
    await this.press(
      { type: 'keeps', name },
      saw ? { type: 'change', name, saw, wants } : { type: 'make', name, wants },
    );
  }

  /** This one, or another one that she has. */
  async end(name: string): Promise<void> {
    const saw = this.around.feeds.get(name);
    if (!saw || !this.takesPresses) return;
    await this.press({ type: 'ends', name }, { type: 'end', name, saw });
  }

  async bringBack(name: string): Promise<void> {
    const wants = this.ended.get(name) ?? (name === this.name ? this.left : null);
    if (!wants || !this.takesPresses) return;
    await this.press({ type: 'bringsBack', name }, { type: 'make', name, wants, isBack: true });
  }

  /** Of one that has ended elsewhere: her sentence, or what the feed held if she has emptied that. */
  private get left(): Follows | null {
    return isNothing(this.wants) ? this.saw : this.wants;
  }

  private acts(): void {
    this.last = null;
    this.marked = null;
    this.done = null;
  }

  /** Not once it has ended: what comes back then is known already. */
  private edit(wants: Follows, done: Done): void {
    if (this.isEnded) return;
    this.acts();
    this.done = done;
    this.set(wants);
  }

  private set(wants: Follows): void {
    this.words.change({ wants });
  }

  private async press(pressed: Pressed, press: Press): Promise<void> {
    // What is under her hand stays: the line goes on saying it until there is an answer.
    this.last = null;
    this.done = null;
    this.ending = press.type === 'end' ? [press.name, press.saw] : null;
    const before = this.wants;
    const outcome = await this.around.carryOut(press, pressed);
    this.ending = null;
    this.marked = null;
    this.last = { pressed, outcome };
    const { name } = pressed;
    if (outcome.type === 'ended') {
      const { brings } = outcome;
      // Of a sentence without words all of it comes back.
      const isThis = name === this.name && !isNothing(this.wants);
      this.ended.set(name, isThis ? carriedOver(brings, before, this.wants) : brings);
    }
    if (outcome.type === 'done') this.ended.delete(name);
    // It stands there again as a whole.
    if (name === this.name && pressed.type === 'bringsBack') this.chooses = null;
    if (name === this.name) this.settle(outcome, before);
  }

  /** What the feed holds by now. A press can take hours without a connection, so what she has done to
   * the sentence since then is put onto it. */
  private settle(outcome: Outcome | Refused, before: Follows): void {
    const goOn = (saw: Follows, wants: Follows) => {
      this.saw = saw;
      this.set(carriedOver(wants, before, this.wants));
    };
    switch (outcome.type) {
      case 'done':
      case 'other':
        return goOn(outcome.follows, outcome.follows);
      case 'over':
        return goOn(outcome.follows, outcome.whole);
      case 'refused':
        if (outcome.press.type === 'change') goOn(outcome.press.saw, outcome.press.wants);
        return;
      case 'ended':
      case 'taken':
      case 'full':
    }
  }
}
