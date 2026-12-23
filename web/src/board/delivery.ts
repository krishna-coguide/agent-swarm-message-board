// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Answers, Attached, Item, Refusal } from '../wire';
import type { Refused, Sent } from './board';
import type { Calls } from './calls';
import type { LIMITS } from './contract';
import type { Mark } from './named';

const MINUTE_MS = 60_000;
/** Only so long after Send the page tries by itself. */
const BY_ITSELF_MS = 5 * MINUTE_MS;
/** In place of when a text was sent, once its swarm has closed. She was told to take her words along, so
 * it must not go out by itself if that opens again. Her own Retry first looks whether it is there. */
export const LONG_AGO = 0;

/** What is kept of a text on its way, so that a crash does not lose it. */
export type Letter = {
  readonly id: string;
  readonly call: Sent['call'];
  /** The post a comment stands on. With its time, because numbers are given out again. */
  readonly on: Mark | null;
  /** Whom a comment answers. Null if that is herself, or not known. */
  readonly whom: string | null;
  /** What a post was written about. It is not sent. */
  readonly about: number | null;
  /** The post was begun while no swarm was open, as the draft with this ID. */
  readonly from: string | null;
  readonly by: string;
  /** When she pressed, in ms. It stays the same however often the text goes out. */
  readonly written: number;
  /** When it was sent, or refused, in ms. */
  at: number;
  /** The newest number the page knew then. What it became has a higher one. */
  after: number;
  /** The server did not take it. Then it is not sent again, and waits for the person. */
  refusal: Refusal | null;
};

type State = Exclude<Sent['state'], { type: 'waiting' | 'queued' }>;

/**
 * Brings one text to the server once. As long as no answer came nobody knows whether it is stored,
 * and `unconfirmed` says exactly that: never that it was not sent.
 */
export class Delivery {
  private control = new AbortController();
  private refusal: Refusal | null = null;
  /** How long the server takes the same text for the same item. One minute less, because a call
   * can be slow to arrive. */
  private readonly sameItemMs: number;
  private hasBroughtFiles = false;
  private isOver = false;

  constructor(
    readonly letter: Letter,
    private readonly calls: Pick<Calls, 'ask'>,
    private readonly limits: Pick<typeof LIMITS, 'same_item_within_seconds' | 'room_min_chars'>,
    private readonly newest: () => number,
    /** Sends files once more, by their hashes. False if one of them cannot come before `signal`. */
    private readonly bringFiles: (
      files: readonly string[],
      signal: AbortSignal,
    ) => Promise<boolean>,
    /** Also when the letter has changed, so keep it each time. */
    private readonly changed: (state: State) => void,
  ) {
    this.sameItemMs = limits.same_item_within_seconds * 1_000 - MINUTE_MS;
  }

  /** For a text just written, and for one that an earlier page has left behind. */
  start(): Promise<void> {
    return this.bring(this.letter.at + BY_ITSELF_MS);
  }

  /** A person has asked for it, however late it is. */
  async retry(): Promise<void> {
    this.changed({ type: 'sending' });
    if (Date.now() > this.letter.at + this.sameItemMs) {
      const found = await this.find();
      if (found === 'lost') {
        this.changed({ type: 'unconfirmed', refusal: null });
        return;
      }
      if (found) {
        this.changed({ type: 'stored', answer: answerFor(found) });
        return;
      }
      // It is not there, so this is a first try again.
      this.letter.at = Date.now();
      this.letter.after = this.newest();
      this.changed({ type: 'sending' });
    }
    await this.bring(this.letter.at + this.sameItemMs);
  }

  /** The server let nobody in. That says nothing about a try before it. */
  shutOut(refusal: Refusal): void {
    this.refusal = refusal;
    this.control.abort();
  }

  /** Nothing goes out any more. What is on the way already can still be stored. */
  stop(): void {
    this.isOver = true;
    this.control.abort();
  }

  private async bring(until: number): Promise<void> {
    if (this.isOver) return;
    this.control = new AbortController();
    this.refusal = null;
    const { signal } = this.control;
    const clock = setTimeout(() => this.control.abort(), until - Date.now());
    const reply = await this.calls
      .ask(toSend(this.letter.call), { signal, until })
      .catch(() => 'lost' as const);
    clearTimeout(clock);
    // Of a stopped one only that it is stored is still worth a word.
    if (this.isOver && (reply === 'lost' || reply.type === 'refused')) return;
    if (reply === 'lost') this.changed({ type: 'unconfirmed', refusal: this.refusal });
    else if (reply.type === 'refused') {
      if (await this.hasBroughtMissing(reply.refusal)) return this.start();
      this.letter.refusal = reply.refusal;
      // It is certain that nothing is stored. A time that the refusal names counts from here.
      this.letter.at = Date.now();
      this.changed(reply);
    } else this.changed({ type: 'stored', answer: reply });
  }

  /** The server may have let a file go before the text came. Only once, or two who need the same
   * room would push each other out for ever. */
  private async hasBroughtMissing(refusal: Refusal): Promise<boolean> {
    if (refusal.code !== 'files_missing' || this.hasBroughtFiles) return false;
    this.hasBroughtFiles = true;
    // It is certain that nothing is stored, so the time begins anew, for the files and the text
    // together.
    const at = Date.now();
    const over = new AbortController();
    const clock = setTimeout(() => over.abort(), BY_ITSELF_MS);
    const areThere = await this.bringFiles(refusal.files, over.signal).catch(() => false);
    clearTimeout(clock);
    // No clock rings while a computer sleeps. And the swarm may have closed meanwhile.
    if (!areThere || Date.now() > at + BY_ITSELF_MS || this.letter.at === LONG_AGO) return false;
    this.letter.at = at;
    this.letter.after = this.newest();
    this.changed({ type: 'sending' });
    return true;
  }

  /** Looks among what this name has written since. */
  private async find(): Promise<Item | 'lost' | null> {
    const { by, after } = this.letter;
    let before: number | null = null;
    do {
      const source = { type: 'author', name: by } as const;
      const page: Answers['feed'] | Refused | 'lost' = await this.calls.ask(
        { type: 'feed', source, words: null, before },
        { wished: true },
      );
      if (page === 'lost' || page.type === 'refused') return 'lost';
      for (const { listed } of page.rows) {
        if (listed.item <= after) return null;
        const answer = await this.calls.ask({
          type: 'read',
          item: listed.item,
          // Only the item itself is of interest.
          room: this.limits.room_min_chars,
        });
        if (answer === 'lost' || answer.type === 'refused') return 'lost';
        if (this.became(answer.item)) return answer.item;
      }
      before = page.next;
    } while (before !== null);
    return null;
  }

  private became({ kind, body, topics, files }: Item): boolean {
    const { call } = this.letter;
    const isSame = ({ file, name }: Attached, index: number) =>
      file === files[index]?.file && name === files[index].name;
    if (body !== call.body) return false;
    if (files.length !== call.files.length || !call.files.every(isSame)) return false;
    if (call.type === 'comment') return kind.type === 'comment' && kind.to === call.to;
    const wanted = new Set([...call.topics, ...call.new_topics]);
    return (
      kind.type === 'post' &&
      kind.title === call.title &&
      wanted.size === topics.length &&
      topics.every((topic) => wanted.has(topic))
    );
  }
}

/** The server knows the sizes itself. */
function toSend(call: Sent['call']) {
  return { ...call, files: call.files.map(({ file, name }) => ({ file, name })) };
}

function answerFor({ item, posted_at, kind, author, mentions }: Item) {
  const told = mentions.filter((name) => name !== author);
  const known = { item, posted_at, new: false, told, unknown_mentions: [] };
  return kind.type === 'post'
    ? { type: 'posted' as const, ...known, new_topics: [] }
    : { type: 'commented' as const, ...known, on: kind.on, before: null };
}
