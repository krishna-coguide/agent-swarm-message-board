// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Refusal } from '../wire';
import type { Draft, DraftFile, Queued, Sent } from './board';
import type { Calls } from './calls';
import { LIMITS } from './contract';
import { Delivery, type Letter, LONG_AGO } from './delivery';
import { isEmpty, joinedWith, type Kept, laterThan, NOTHING, type Text } from './kept';
import type { Mark } from './named';
import type { Queue, Text as InQueue, Wait, Waits } from './queue';
import { filesOf, type Uplink, type Uploads } from './uploads.svelte';

/** Where one text is kept. */
export type Shelf = {
  read(): Text | null;
  /** What another tab has made of it since. Null if there is nothing newer. */
  newer(than: Text): Text | null;
  /** What another tab has just written of it, also if it is written over by now. Null if it is another
   * text, or if this one was sent or thrown away since. */
  heard(event: StorageEvent): Text | null;
  /** Null: nothing is left of it. */
  keep(text: Text | null): void;
};

/** What stands in the fields, kept in this browser with each letter. All tabs show the same: she can
 * write in only one of them, so whatever is later than the text here was written elsewhere. */
export class LiveDraft implements Draft {
  private text = $state.raw<Text>(NOTHING);
  /** It was written here, and no other tab has written since. */
  private isOurs = false;

  constructor(
    private readonly shelf: Shelf,
    /** Another tab has written. */
    private readonly arrived: () => void,
  ) {
    this.text = shelf.read() ?? NOTHING;
  }

  look(): boolean {
    const text = this.shelf.newer(this.text);
    if (!text) return false;
    this.text = text;
    this.isOurs = false;
    this.arrived();
    return true;
  }

  /** Another tab has written before it heard of what was written here. Only then: files are known by
   * their names, and later the same name can stand for another one. */
  crossed(event: StorageEvent): void {
    const heard = this.isOurs ? this.shelf.heard(event) : null;
    // Only the later text is written once more, so two tabs never correct each other for ever.
    if (!heard || heard.changedAt >= this.text.changedAt) return;
    this.text = joinedWith(heard, this.text);
    this.shelf.keep(this.text);
    this.arrived();
  }

  get title(): string {
    return this.text.title;
  }
  set title(title: string) {
    this.write({ title });
  }

  get body(): string {
    return this.text.body;
  }
  set body(body: string) {
    this.write({ body });
  }

  get topics(): readonly string[] {
    return this.text.topics;
  }
  set topics(topics: readonly string[]) {
    this.write({ topics: [...topics] });
  }

  get new_topics(): readonly string[] {
    return this.text.new_topics;
  }
  set new_topics(new_topics: readonly string[]) {
    this.write({ new_topics: [...new_topics] });
  }

  get files(): readonly DraftFile[] {
    return this.text.files;
  }
  set files(files: readonly DraftFile[]) {
    // A field that is only opened says them too, and another tab may have written since.
    if (!areSame(files, this.files)) this.write({ files: [...files] });
  }

  get to(): number | null {
    return this.text.to;
  }
  set to(to: number | null) {
    this.write({ to });
  }

  get about(): number | null {
    return this.text.about;
  }
  set about(about: number | null) {
    this.write({ about });
  }

  get awaitsPlace(): boolean {
    return this.text.awaitsPlace;
  }
  set awaitsPlace(awaitsPlace: boolean) {
    this.write({ awaitsPlace });
  }

  get changedAt(): number | null {
    return this.text.changedAt || null;
  }

  get written(): Text | null {
    return isEmpty(this.text) ? null : this.text;
  }

  /** Stands in the fields now, and is kept already. */
  show(text: Text): void {
    this.text = text;
    this.isOurs = true;
  }

  /** Before anything is written. Answers as `look`. */
  catchUp(): boolean {
    return this.look();
  }

  protected write(change: Partial<Text>): void {
    this.catchUp();
    const wasEmpty = isEmpty(this.text);
    const { changedAt } = this.text;
    // Files also change by themselves, as when one has gone up, and that is no word of hers.
    const isHers = !change.files || changedAt === 0;
    const text = { ...this.text, ...change, changedAt: isHers ? laterThan(changedAt) : changedAt };
    if (text.topics.length + text.new_topics.length > 0) text.awaitsPlace = false;
    this.text = isEmpty(text) ? { ...text, awaitsPlace: false, changedAt: 0 } : text;
    this.isOurs = true;
    if (!isEmpty(text)) this.shelf.keep(text);
    else if (!wasEmpty) this.shelf.keep(null);
  }
}

const areSame = (some: readonly DraftFile[], others: readonly DraftFile[]) =>
  some.length === others.length &&
  some.every(({ name, file, size, kind, remarks }, at) => {
    const other = others[at];
    if (kind?.type !== other?.kind?.type || String(remarks) !== String(other?.remarks))
      return false;
    return name === other?.name && file === other.file && size === other.size;
  });

/** Brings a post that its swarm did not take back to where it was begun, and calls `drop` once it is
 * there. False if it cannot be there. */
export type BringBack = (letter: Letter, drop: () => void) => boolean;

/** What a text on its way needs from its board. */
export type Post = {
  readonly calls: Calls;
  readonly kept: Kept;
  readonly queue: Queue<LiveSent>;
  readonly waits: () => Waits<LiveSent> | null;
  readonly isOffline: () => boolean;
  /** The highest number heard of. */
  readonly newest: () => number;
  /** Calls back when the page shows it. `hasRow`: until then a row in the feed stands for it. */
  readonly arrived: (answer: Mark, on: number | null, hasRow: boolean, then: () => void) => void;
  readonly drop: (sent: LiveSent) => void;
  readonly draft: (on: Mark | null) => LiveDraft;
  readonly uploads: (on: Mark | null) => Uploads;
  readonly uplink: Uplink;
  /** For one that was begun while no swarm was open. */
  readonly bringBack: BringBack;
  /** They are in the swarm, in a text that is stored. */
  readonly sentAgain: (files: readonly DraftFile[]) => void;
  /** Of a text that needs them no more. */
  readonly forgetFiles: (sent: LiveSent) => void;
};

/** What a delivery says of it. */
type Known = Exclude<Sent['state'], { type: 'waiting' | 'queued' }>;

/** One text on its way, or refused, until it is stored or the person has decided. */
export class LiveSent implements Sent, InQueue {
  private known = $state.raw<Known>({ type: 'sending' });
  /** Stored, and the page does not show it yet. */
  private isArriving = $state.raw(false);
  /** Until the server has answered what the queue sent, and the page shows it. */
  private waited = $state.raw<Queued | null>(null);
  readonly uploads: Sent['uploads'];
  private delivery: Delivery;
  /** As long as it is kept, the one she is in with. */
  private signIn: string | null;

  constructor(
    private letter: Letter,
    private readonly post: Post,
  ) {
    const { refusal } = letter;
    this.signIn = post.kept.signInFor(letter, null);
    this.uploads = filesOf(letter.call.files, post.uplink);
    this.delivery = this.deliveryOf(letter);
    // What an earlier page was refused waits for the person and not in the queue.
    if (refusal) this.known = { type: 'refused', refusal };
    else void this.delivery.start();
  }

  get call(): Sent['call'] {
    return this.letter.call;
  }

  get on(): number | null {
    return this.letter.on?.item ?? null;
  }

  get id(): string {
    return this.letter.id;
  }

  get whom(): string | null {
    return this.letter.whom;
  }

  get about(): number | null {
    return this.letter.about;
  }

  get from(): string | null {
    return this.letter.from;
  }

  /** What is kept of it, if it was begun while no swarm was open and this one did not take it. */
  get returning(): Letter | null {
    return this.letter.from !== null && this.known.type === 'refused' ? this.letter : null;
  }

  get by(): string {
    return this.letter.by;
  }

  get written(): number {
    return this.letter.written;
  }

  get at(): number {
    return this.letter.at;
  }

  get state(): Sent['state'] {
    const waits = this.post.waits();
    if (waits?.texts.includes(this)) return queuedBy(waits);
    if (!this.isArriving && this.known.type !== 'sending') return this.known;
    if (this.post.isOffline()) return { type: 'waiting' };
    return this.waited ? { type: 'sending', waited: this.waited } : { type: 'sending' };
  }

  retry(): void {
    if (this.known.type === 'unconfirmed' && !this.known.isSignedOut) void this.delivery.retry();
    if (this.state.type !== 'refused') return;
    if (!this.post.queue.refusal) void this.send();
    else if (this.post.kept.holds(this.letter)) this.post.queue.join(this);
    else this.leave();
  }

  /** A refused text once more. */
  async send(waited: Wait | null = null): Promise<void> {
    const { kept, newest } = this.post;
    const letter = kept.renew(this.letter, newest());
    if (!letter) return this.leave();
    this.letter = letter;
    this.waited = waited && queuedBy(waited);
    this.known = { type: 'sending' };
    this.delivery = this.deliveryOf(letter);
    await this.delivery.start();
  }

  takeBack(): void {
    if (this.known.type !== 'refused') return;
    if (this.returning && this.giveBack(this.post.bringBack)) return;
    if (!this.post.kept.holds(this.letter)) return this.leave();
    this.post.queue.leave(this);
    const { kept, draft, uploads, drop } = this.post;
    const field = draft(this.letter.on);
    field.look();
    uploads(this.letter.on).giveWay(this.call.files.map(({ name }) => name));
    field.show(kept.takeBack(this.letter, field.written));
    drop(this);
  }

  /** False if it stays, because it cannot be there. */
  giveBack(bringBack: BringBack): boolean {
    const { kept, queue, drop } = this.post;
    if (!kept.holds(this.letter)) {
      this.leave();
      return true;
    }
    if (!bringBack(this.letter, () => kept.dropLetter(this.letter))) return false;
    queue.leave(this);
    drop(this);
    return true;
  }

  throwAway(): void {
    if (this.known.type !== 'refused') return;
    if (this.post.kept.holds(this.letter)) this.post.kept.dropLetter(this.letter);
    this.leave();
  }

  /** Another tab has written. */
  look(): void {
    const { kept } = this.post;
    if (this.known.type === 'stored' || this.hasSignedOut()) return;
    // A refused one can also have gone out again there.
    if (this.known.type === 'refused' ? !kept.holds(this.letter) : kept.isGone(this.letter))
      this.leave();
  }

  /** The server has let somebody in again. */
  connected(): void {
    if (this.known.type === 'unconfirmed' && this.known.refusal) void this.delivery.start();
  }

  shutOut(refusal: Refusal): void {
    const { type } = this.known;
    const isClosed =
      refusal.code === 'swarm_closed' && (type === 'sending' || type === 'unconfirmed');
    if (isClosed) this.letter.at = LONG_AGO;
    // Nothing else would keep that while a file it needs is sent once more.
    if (isClosed) this.hear(type === 'sending' ? this.known : { type: 'unconfirmed', refusal });
    if (type === 'sending') this.delivery.shutOut(refusal);
  }

  leaveSheet(): void {
    if (this.letter.from !== null) this.leave();
  }

  sheetGone(): void {
    // Every other one is kept, and stands there again.
    if (this.known.type === 'unconfirmed' && this.known.isSignedOut) this.leave();
  }

  /** What would show it is gone. A stored one needs nothing more. */
  letGo(): void {
    if (this.isArriving) this.post.drop(this);
  }

  private deliveryOf(letter: Letter): Delivery {
    return new Delivery(
      letter,
      this.post.calls,
      LIMITS,
      this.post.newest,
      (files, signal) => this.post.uplink.bring(files, signal),
      (state) => this.hear(state),
    );
  }

  /** Nothing of it is on this page any more. */
  private leave(): void {
    this.delivery.stop();
    this.post.queue.leave(this);
    this.post.forgetFiles(this);
    this.post.drop(this);
  }

  /** In another tab, and nobody knows whether this one has arrived. A post that was begun while no swarm
   * was open stands on a page that stays, and has its words nowhere else now. */
  private hasSignedOut(): boolean {
    const { known, letter } = this;
    if (known.type === 'unconfirmed' && known.isSignedOut) return true;
    if (known.type === 'refused' || letter.from === null) return false;
    const before = this.signIn;
    this.signIn = this.post.kept.signInFor(letter, before);
    if (before === null || this.signIn !== null) return false;
    this.delivery.stop();
    this.known = { type: 'unconfirmed', refusal: null, isSignedOut: true };
    return true;
  }

  private hear(state: Known): void {
    // Written back it would stand here again, or even go out.
    if (state.type !== 'stored') {
      if (this.hasSignedOut()) return;
      if (this.post.kept.isGone(this.letter)) return this.leave();
    }
    this.known = state;
    if (state.type !== 'sending' && state.type !== 'stored') this.waited = null;
    if (state.type === 'refused' && state.refusal.code === 'files_missing') {
      const { files } = state.refusal;
      for (const { upload } of this.uploads.list)
        if (upload.hash && files.includes(upload.hash)) upload.stage = 'gone';
    }
    if (state.type !== 'stored') this.post.kept.keepLetter(this.letter);
    if (state.type === 'refused' && state.refusal.code === 'over_limit')
      this.post.queue.refused(this, state.refusal);
    if (state.type !== 'stored') return;
    this.post.kept.dropLetter(this.letter);
    this.post.sentAgain(this.call.files);
    this.post.forgetFiles(this);
    this.isArriving = true;
    this.post.arrived(state.answer, this.on, this.waited !== null, () => {
      this.isArriving = false;
      this.post.drop(this);
    });
  }
}

const queuedBy = ({ refusal, until, isAgain }: Wait): Queued => ({
  type: 'queued',
  limit: refusal.limit,
  until,
  isAgain,
});
