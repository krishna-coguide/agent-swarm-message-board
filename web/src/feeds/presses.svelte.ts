// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { apart } from '../board/apart.svelte';
import type { Board } from '../board/board';
import { Registry } from '../board/shared';
import type { Answers, Call, Follows } from '../wire';
import { BegunSentence } from './begunSentence.svelte';
import { carryOut, type Refused } from './carryOut';
import { Offered } from './offered.svelte';
import { isNothing, isSame, NOTHING } from './parts';
import type { Feeds, Outcome, Press } from './press';
import { Shaping } from './shaping.svelte';
import type { Pressed } from './smallLine';
import type { Rows } from './count';

const NONE: Feeds = new Map();
const FOLLOWING = { type: 'subscription', name: 'following' } as const;

/** The sentences that are open in one swarm, and what she has pressed in them. A press goes on when she
 * has left its page. */
export class Presses {
  private readonly all = new Registry<OpenSentence>();
  private readonly begun: BegunSentence;

  constructor(private readonly board: Board) {
    this.begun = new BegunSentence({ swarm: board.swarm, name: board.me });
  }

  /** `name` null: the one that has no name yet. The same one until it is done with, so only where it is
   * opened: it begins with what the feed holds now, or held last if it has ended. Null while her feeds
   * are not known, and if there was none with this name. Reactive. */
  of(name: string | null): OpenSentence | null {
    const { feeds } = this.board;
    if (!feeds) return null;
    const key = name ?? '';
    const follows = name === null ? NOTHING : this.board.lastHeld(name);
    if (!follows) return this.all.known(key) ?? null;
    return this.all.get(key, () =>
      apart(
        () =>
          new OpenSentence(this.board, name, follows, this.begun, (done) => {
            // There may be a new one by now.
            if (this.all.known(key) === done) this.all.delete(key);
          }),
      ),
    );
  }

  /** Before the one without a name is opened: the words it starts with, if she has not begun one. */
  startFrom(from: () => Follows): void {
    this.begun.startFrom(from);
  }

  /** Something she has pressed would be lost with the page. What she makes anew is kept as begun. */
  get isOnItsWay(): boolean {
    return this.all.entries().some(([, { name, running }]) => {
      return running !== null && !(name === null && running.type === 'keeps');
    });
  }

  /** The browser has no room for the one that has no name yet. Reactive. */
  get hasUnkept(): boolean {
    return this.begun.isUnkept;
  }

  /** Her feeds with a name that she has changed and not kept. */
  get changed(): string[] {
    return this.all
      .entries()
      .flatMap(([, { name, shaping }]) => (name && shaping.isChanged ? [name] : []));
  }

  /** What she has made of a sentence would be lost with the page: one without room in the browser, or a
   * feed that she has changed. */
  get hasOnlyHere(): boolean {
    return this.hasUnkept || this.changed.length > 0;
  }

  /** The server lets her in no more, for now or for good. What came from it goes, her words stay. */
  empty(): void {
    for (const [, sentence] of this.all.entries()) sentence.sentAway();
  }

  /** Somebody else is here now, and nothing of hers goes out any more. */
  end(): void {
    for (const [, sentence] of this.all.entries()) sentence.end();
    this.all.clear();
  }
}

/** Why a question was taken back. */
const PRESSED = Symbol('a press goes first');

/** `hasMoved`: she has opened something else since she pressed. */
type OnKept = (name: string, hasMoved: boolean) => void;

export class OpenSentence {
  readonly shaping: Shaping;
  readonly offered: Offered;
  running = $state.raw<Pressed | null>(null);
  private changed = $state.raw<Follows>(NOTHING);
  private isOver = $state.raw(false);
  /** Called with its name once `Keep` has made it or changed it. Null: she is elsewhere. */
  private onkept: OnKept | null = null;
  /** Where she is on the page, and where she was when she pressed. */
  private where: () => unknown = () => null;
  private pressedAt: unknown = null;
  private wasLeft = false;
  /** Her page goes because the server lets her in no more. A moment later she may be here again, and what
   * she has changed has to be too. Not state: while a component goes, Svelte gives the value from before
   * what made it go. */
  private keepsHers = false;
  private hasNames = false;
  private questions = new AbortController();
  private pressing: Promise<undefined> = Promise.resolve(undefined);
  /** Once somebody else is here there is no line for it any more. */
  private readonly line: Pick<Board, 'ask' | 'offlineSince'>;

  constructor(
    private readonly board: Board,
    readonly name: string | null,
    follows: Follows,
    private readonly begun: BegunSentence,
    private readonly drop: (done: OpenSentence) => void,
  ) {
    this.changed = follows;
    const isOver = () => this.isOver;
    this.line = {
      ask: board.ask.bind(board),
      get offlineSince() {
        return isOver() ? 0 : board.offlineSince;
      },
    };
    this.shaping = new Shaping(this, this, name);
    this.offered = new Offered(this, () => this.shaping);
  }

  /** She is at it, also while a post from below it is open. Gives back what she calls when she goes. */
  attend(onkept: OnKept, where: () => unknown = () => null): () => void {
    // Hours can lie between, if a press waited for the line.
    if (this.wasLeft) this.askAnew();
    this.wasLeft = this.keepsHers = false;
    this.onkept = onkept;
    this.where = where;
    const stop = this.name === null ? this.begun.listen() : () => {};
    return () => {
      stop();
      this.onkept = null;
      this.shaping.isClosing = false;
      this.wasLeft = true;
      if (!this.running && !this.keepsHers) this.drop(this);
    };
  }

  sentAway(): void {
    this.keepsHers = this.shaping.isChanged;
    this.askAnew();
  }

  private askAnew(): void {
    this.hasNames = false;
    this.shaping.askAnew();
    this.offered.askAnew();
  }

  end(): void {
    this.isOver = true;
  }

  // Her words.

  get wants(): Follows {
    return this.name === null ? this.begun.wants : this.changed;
  }

  get called(): string {
    return this.name === null ? this.begun.called : '';
  }

  get from(): Follows {
    return this.name === null ? this.begun.from : NOTHING;
  }

  change(change: { wants?: Follows; called?: string }): void {
    if (this.name === null) this.begun.change(change);
    else if (change.wants) this.changed = change.wants;
  }

  // What is around the sentence.

  get feeds(): Feeds {
    return this.board.feeds ?? NONE;
  }

  get isOffline(): boolean {
    return this.board.offlineSince !== null;
  }

  get fitsNothing(): boolean {
    return this.offered.fitsNothing;
  }

  get lacksNames(): boolean {
    return this.offered.lacksNames;
  }

  get best(): Follows | null {
    return this.offered.best;
  }

  get known() {
    const { me, topics: heard, following } = this.board;
    if (!following) return null;
    // The order hangs on it. Without a line it may never come, and names that stand there do not go again.
    const { rows } = this.board.list(FOLLOWING, '');
    if (!(heard && rows) && !this.isOffline && !this.hasNames) return null;
    this.hasNames = true;
    const { topics, total } = heard ?? { topics: [], total: 0 };
    return {
      ...{ me, topics, following },
      hasTopics: heard !== null,
      hasOlder: total > topics.length,
      heard: Array.isArray(rows) ? [...rows] : [],
    };
  }

  readonly ask = async (parts: Follows, signal: AbortSignal): Promise<Rows | null> => {
    const source = { type: 'choices', ...parts } as const;
    const answer = await this.question({ type: 'feed', source, words: null, before: null }, signal);
    return answer.type === 'feed' ? answer.rows : null;
  };

  async membersFrom(start: string, signal: AbortSignal): Promise<readonly string[] | null> {
    const answer = await this.question({ type: 'names', start }, signal);
    return answer.type === 'names' ? answer.names : null;
  }

  async hasTopic(name: string, signal: AbortSignal): Promise<boolean | null> {
    const source = { type: 'topic', name } as const;
    const answer = await this.question({ type: 'feed', source, words: null, before: null }, signal);
    return answer.type === 'feed' ? answer.rows.length > 0 : null;
  }

  /** The page sends one call after the other, so whatever still waits there steps back for a press. */
  private async question<K extends 'feed' | 'names'>(
    call: Extract<Call, { type: K }>,
    signal: AbortSignal,
  ): Promise<Answers[K] | { type: 'refused' }> {
    for (;;) {
      await this.pressing;
      const pressed = this.questions.signal;
      try {
        return await this.board.ask<K>(call, AbortSignal.any([signal, pressed]));
      } catch (reason) {
        if (reason !== PRESSED) throw reason;
      }
    }
  }

  readonly carryOut = async (press: Press, pressed: Pressed): Promise<Outcome | Refused> => {
    this.running = pressed;
    this.pressedAt = this.where();
    const { promise, resolve } = Promise.withResolvers<undefined>();
    this.pressing = promise;
    this.questions.abort(PRESSED);
    this.questions = new AbortController();
    const outcome = await carryOut(this.line, press);
    this.running = null;
    resolve(undefined);
    this.led(pressed, press, outcome);
    return outcome;
  };

  private led(pressed: Pressed, press: Press, outcome: Outcome | Refused): void {
    const isDone = outcome.type === 'done';
    if (isDone && press.type === 'make' && pressed.type === 'keeps') this.board.made(press.name);
    if (isDone && this.name === null && press.type === 'make')
      this.begun.became({ wants: press.wants, called: press.name });
    // Ended meanwhile and made whole again: the line says so, and she has to be here to read it.
    const isKept = isDone && pressed.type === 'keeps' && !outcome.isBack && !this.hasGoneOn(press);
    // The next new one begins at once. One with a name can be pressed again as long as she is at it, and
    // that has to count.
    if ((isKept && this.name === null) || (!this.onkept && isWell(pressed, outcome)))
      this.drop(this);
    if (isKept) this.onkept?.(pressed.name, this.where() !== this.pressedAt);
  }

  /** She has changed the sentence since, and is not led away from it. */
  private hasGoneOn(press: Press): boolean {
    if (this.name === null) return !isNothing(this.wants);
    return press.type !== 'end' && !isSame(this.wants, press.wants);
  }
}

/** Nothing about it is left to say to her. Whatever else has come of it waits until she is here again. */
function isWell({ type }: Pressed, outcome: Outcome | Refused): boolean {
  if (type === 'ends') return outcome.type === 'ended';
  return outcome.type === 'done' && !outcome.isBack;
}
