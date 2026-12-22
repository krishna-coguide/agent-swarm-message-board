import type { Refusal } from '../wire';
import type { Draft, DraftFile, Sent } from './board';
import type { Calls } from './calls';
import { LIMITS } from './contract';
import { Delivery, type Letter } from './delivery';
import { type Kept, NOTHING, type Text } from './kept';
import type { Mark } from './named';
import { filesOf, type Uplink, type Uploads } from './uploads.svelte';

/** What stands in the fields, kept in this browser with each letter. */
export class LiveDraft implements Draft {
  private text = $state.raw<Text>(NOTHING);

  constructor(
    private readonly on: Mark | null,
    private kept: Kept,
  ) {
    this.text = kept.draft(on) ?? NOTHING;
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
  }

  /** The same person goes on under another name. */
  moveTo(kept: Kept): void {
    this.kept = kept;
    if (!isEmpty(this.text)) kept.keepDraft(this.on, this.text);
  }

  private write(change: Partial<Text>): void {
    const text = { ...this.text, ...change, changedAt: Date.now() };
    this.text = isEmpty(text) ? { ...text, changedAt: 0 } : text;
    this.kept.keepDraft(this.on, isEmpty(text) ? null : text);
  }
}

const areSame = (some: readonly DraftFile[], others: readonly DraftFile[]) =>
  some.length === others.length &&
  some.every(({ name, file, size }, at) => {
    const other = others[at];
    return name === other?.name && file === other.file && size === other.size;
  });

const isEmpty = ({ title, body, topics, new_topics, files }: Text) =>
  title === '' && body === '' && topics.length + new_topics.length + files.length === 0;

/** What a text on its way needs from its board. */
export type Post = {
  readonly calls: Calls;
  readonly kept: Kept;
  readonly isOffline: () => boolean;
  /** The highest number heard of. */
  readonly newest: () => number;
  /** Calls back when the page shows it. */
  readonly arrived: (answer: Mark, on: number | null, then: () => void) => void;
  readonly drop: (sent: LiveSent) => void;
  readonly draft: (on: Mark | null) => LiveDraft;
  readonly uploads: (on: Mark | null) => Uploads;
  readonly uplink: Uplink;
  /** Of a text that is stored or thrown away. */
  readonly forgetFiles: (sent: LiveSent) => void;
};

/** One text on its way, or refused, until it is stored or the person has decided. */
export class LiveSent implements Sent {
  private known = $state.raw<Exclude<Sent['state'], { type: 'waiting' }>>({ type: 'sending' });
  /** Stored, and the page does not show it yet. */
  private isArriving = $state.raw(false);
  /** Another name has signed in since. This browser keeps it no more, it stands only on the page. */
  isOver = false;
  readonly uploads: Sent['uploads'];
  private readonly delivery: Delivery;

  constructor(
    private readonly letter: Letter,
    private post: Post,
  ) {
    const { calls, kept, newest } = post;
    this.delivery = new Delivery(
      letter,
      calls,
      LIMITS,
      newest,
      (files) => this.post.uplink.bring(files),
      (state) => this.hear(state),
    );
    this.uploads = filesOf(letter.call.files, post.uplink);
    kept.keepLetter(letter);
    void this.delivery.start();
  }

  get call(): Sent['call'] {
    return this.letter.call;
  }

  get on(): number | null {
    return this.letter.on?.item ?? null;
  }

  get by(): string {
    return this.letter.by;
  }

  get at(): number {
    return this.letter.at;
  }

  get state(): Sent['state'] {
    const state: Sent['state'] = this.isArriving ? { type: 'sending' } : this.known;
    return state.type === 'sending' && this.post.isOffline() ? { type: 'waiting' } : state;
  }

  retry(): void {
    if (!this.isOver && this.known.type === 'unconfirmed') void this.delivery.retry();
  }

  takeBack(): void {
    if (this.known.type !== 'refused') return;
    const { kept, draft, uploads, drop } = this.post;
    const field = draft(this.letter.on);
    uploads(this.letter.on).giveWay(this.call.files.map(({ name }) => name));
    field.show(kept.takeBack(this.letter, field.written));
    drop(this);
  }

  throwAway(): void {
    if (this.known.type !== 'refused') return;
    this.post.kept.dropLetter(this.letter);
    this.post.forgetFiles(this);
    this.post.drop(this);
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

  /** Another name is signed in, and in that name it must not go out. */
  moveTo(post: Post): void {
    this.post = post;
    this.isOver = true;
    if (this.known.type === 'sending') this.known = { type: 'unconfirmed', refusal: null };
  }

  private hear(state: Exclude<Sent['state'], { type: 'waiting' }>): void {
    if (this.isOver) return;
    this.known = state;
    if (state.type !== 'stored') return this.post.kept.keepLetter(this.letter);
    this.post.kept.dropLetter(this.letter);
    this.post.forgetFiles(this);
    this.isArriving = true;
    this.post.arrived(state.answer, this.on, () => {
      this.isArriving = false;
      this.post.drop(this);
    });
  }
}
