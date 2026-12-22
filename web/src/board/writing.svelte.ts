// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Refusal } from '../wire';
import type { Draft, DraftFile, Queued, Sent } from './board';
import type { Calls } from './calls';
import { LIMITS } from './contract';
import { Delivery, type Letter } from './delivery';
import { isEmpty, joinedWith, type Kept, laterThan, NOTHING, type Text } from './kept';
import type { Mark } from './named';
import type { Queue, Text as InQueue, Wait, Waits } from './queue';
import { filesOf, type Uplink, type Uploads } from './uploads.svelte';

/** What stands in the fields, kept in this browser with each letter. All tabs show the same: she can
 * write in only one of them, so whatever is later than the text here was written elsewhere. */
export class LiveDraft implements Draft {
  private text = $state.raw<Text>(NOTHING);
  /** It was written here, and no other tab has written since. */
  private isOurs = false;

  constructor(
    private readonly on: Mark | null,
    private readonly kept: Kept,
    /** Another tab has written. */
    private readonly arrived: () => void,
  ) {
    this.text = kept.draft(on) ?? NOTHING;
  }

  look(): boolean {
    const text = this.kept.newer(this.on, this.text);
    if (!text) return false;
    this.text = text;
    this.isOurs = false;
    this.arrived();
    return true;
  }

  /** Another tab has written before it heard of what was written here. Only then: files are known by
   * their names, and later the same name can stand for another one. */
  crossed(event: StorageEvent): void {
    const heard = this.isOurs ? this.kept.heard(this.on, event) : null;
    // Only the later text is written once more, so two tabs never correct each other for ever.
    if (!heard || heard.changedAt >= this.text.changedAt) return;
    // It was sent or thrown away by now.
    if (!this.kept.draft(this.on)) return;
    this.text = joinedWith(heard, this.text);
    this.kept.keepDraft(this.on, this.text);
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

  private write(change: Partial<Text>): void {
    this.look();
    const wasEmpty = isEmpty(this.text);
    const { changedAt } = this.text;
    // Files also change by themselves, as when one has gone up, and that is no word of hers.
    const isHers = !change.files || changedAt === 0;
    const text = { ...this.text, ...change, changedAt: isHers ? laterThan(changedAt) : changedAt };
    this.text = isEmpty(text) ? { ...text, changedAt: 0 } : text;
    this.isOurs = true;
    if (!isEmpty(text)) this.kept.keepDraft(this.on, text);
    else if (!wasEmpty) this.kept.keepDraft(this.on, null);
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

  constructor(
    private letter: Letter,
    private readonly post: Post,
  ) {
    const { refusal } = letter;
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
    if (this.known.type === 'unconfirmed') void this.delivery.retry();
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
    if (!this.post.kept.holds(this.letter)) return this.leave();
    this.post.queue.leave(this);
    const { kept, draft, uploads, drop } = this.post;
    const field = draft(this.letter.on);
    field.look();
    uploads(this.letter.on).giveWay(this.call.files.map(({ name }) => name));
    field.show(kept.takeBack(this.letter, field.written));
    drop(this);
  }

  throwAway(): void {
    if (this.known.type !== 'refused') return;
    if (this.post.kept.holds(this.letter)) this.post.kept.dropLetter(this.letter);
    this.leave();
  }

  /** Another tab has written. */
  look(): void {
    const { kept } = this.post;
    if (this.known.type === 'stored') return;
    // A refused one can also have gone out again there.
    if (this.known.type === 'refused' ? !kept.holds(this.letter) : kept.isGone(this.letter))
      this.leave();
  }

  /** The server has let somebody in again. */
  connected(): void {
    if (this.known.type === 'unconfirmed' && this.known.refusal) void this.delivery.start();
  }

  shutOut(refusal: Refusal): void {
    if (this.known.type === 'sending') this.delivery.shutOut(refusal);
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

  private hear(state: Known): void {
    // Written back it would stand here again, or even go out.
    if (state.type !== 'stored' && this.post.kept.isGone(this.letter)) return this.leave();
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
