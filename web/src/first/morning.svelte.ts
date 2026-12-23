// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board, Draft, Sent } from '../board/board';
import type { Item, Listed } from '../wire';
import { isElsewhere } from '../writing/sent';

/** More are not drawn, and with more who have spoken it is no first morning any more. */
const MOST_BIRDS = 10;
const greetingOf = (name: string) => `@${name}, `;

/** What a swarm looks like in which nobody has said much yet: at most one post, and that without a
 * text and without files. Whoever is there sits around a table on which the last sentence stands, and
 * what he lays there with it. */
export class Morning {
  readonly #board: Board;
  readonly #newPost: Draft;
  // What the deriveds below remember of their last value.
  #order: number[] = [];
  #turns: { item: number; author: string }[] = [];
  #sitting: string[] = [];
  #lastOn: number | null | undefined;
  #stood = false;
  #opens: number | null = null;
  #passed = 0;
  #all: Item[] = [];

  // Taken by itself: a derived does not follow what is made inside it.
  readonly #list = $derived.by(() => this.#board.list({ type: 'swarm' }, ''));
  readonly #rows = $derived.by(() => (this.#list.rows === 'gone' ? null : this.#list.rows));
  readonly #thread = $derived.by(() => {
    const post = this.on ?? this.#rows?.[0]?.listed.item;
    return post ? this.#board.thread(post) : null;
  });

  readonly #letIn = $derived.by((): Item[] => {
    const post = this.#thread?.post;
    if (!post || post === 'gone') return [];
    return [post, ...(this.#thread?.parts ?? []).filter((part) => 'item' in part)];
  });

  /** The last one that was asked to the table. */
  #heard = $state(0);

  /** As it came to the table, the post first. Empty until somebody has said something. */
  readonly said = $derived.by((): Item[] => {
    const all = this.#letIn;
    // What waited while she wrote is older than what she wrote, and comes after it all the same. The
    // board lets it in together with hers, and here it waits until it is heard.
    const known = this.#order.flatMap((item) => all.find((said) => said.item === item) ?? []);
    // Under another post there is first its title, whatever has been said there already.
    const isBegin = !known.length && !this.#hasMoved;
    const isHeard = ({ item, author, kind }: Item) =>
      isBegin || kind.type === 'post' || author === this.#board.me || item <= this.#heard;
    const said = [...known, ...all.filter((item) => !known.includes(item) && isHeard(item))];
    this.#order = said.map(({ item }) => item);
    return said;
  });

  /** All that has come to the table, also under the post before. */
  readonly heard = $derived.by((): Item[] => {
    const { said } = this;
    this.#all = [
      ...this.#all.filter(({ item }) => !said.some((one) => one.item === item)),
      ...said,
    ];
    return this.#all;
  });

  /** What others have answered and is not on the table yet. */
  readonly waiting = $derived.by((): readonly Item[] => [
    ...this.#letIn.filter((item) => !this.said.includes(item)),
    ...(this.#thread?.waiting ?? []),
  ]);

  /** Set by the room. It ends when `leave` is called, not under anybody's hands. */
  isSeen = $state(false);

  /** Set by the room, while something lies over it that would go with the sentence. */
  isHeld = $state(false);

  /** Whether the room is shown and not the window. Null until the first answers. Once it is seen it
   * stays until it is left. */
  readonly stands = $derived.by((): boolean | null => {
    const fits = this.#fits;
    // Until the first post is read, what stood stands.
    if (fits === null) return this.#stood || null;
    // Without a post it is a text begun under New post, and there is nothing to read here first.
    this.#stood = fits || (this.#stood && this.isSeen && this.#rows?.length !== 0);
    return this.#stood;
  });

  /** What ends the room: the newest post. Once its title has stood on the table it stays that one,
   * unless she posts something herself. Null while the room fits, and while something is written or
   * on its way in it. */
  readonly end = $derived.by((): Listed | null => {
    if (!this.isSeen || this.#fits !== false || this.isHeld) return null;
    if (this.sent || this.line || this.#isAdding(this.on)) {
      // Not while the line is a post itself, which may be the one that has come.
      if (this.on !== null) this.#passed = this.#own?.item ?? this.#passed;
      return null;
    }
    const stays = this.#hasMoved || this.#opens === this.on;
    const end =
      this.#own ??
      this.#listed(stays ? this.on : (this.#asked?.item ?? null)) ??
      this.#rows?.[0]?.listed;
    if (end?.item === this.on) this.#opens = this.on;
    return end ?? null;
  });

  /** The post whose title was asked to the table, and after which sentence. */
  #asked = $state.raw<{ item: number; after: number } | null>(null);

  /** The post whose title has been seen there. */
  #settled = $state<number | null>(null);

  /** Its title comes to the table. Her own does at once. One that came while she wrote waits until
   * the sentence before has been read, like any other. */
  readonly #coming = $derived.by((): Listed | null => {
    const { end } = this;
    if (!end || end.item === this.on) return null;
    const isAtOnce = end.item === this.#own?.item && end.item > this.#passed;
    const isAsked =
      this.#asked?.item === end.item && this.#asked.after === (this.said.at(-1)?.item ?? 0);
    return isAtOnce || isAsked ? end : null;
  });

  /** Another post stands on the table, and from then on the room is about that one. */
  readonly #hasMoved = $derived.by(() => this.on !== null && this.on !== this.#first);

  /** Its title, as long as nothing else has been said to it. Its text may still be on its way. */
  readonly #title = $derived.by((): Listed | null =>
    this.#hasMoved && this.said.length < 2 ? this.#listed(this.on) : null,
  );

  /** The title of another post, if that is what stands on the table or comes to it. */
  readonly news = $derived.by((): Listed | null => this.#coming ?? this.#title);

  /** All under the post that the line answers. */
  readonly spoken = $derived.by((): readonly (Item | Listed)[] =>
    this.#title ? [this.#title] : this.said,
  );

  /** What that post is about, if it is something else than the first one. */
  readonly topic = $derived.by((): string | null => {
    const first = this.#listed(this.#first);
    return this.news?.topics.find((topic) => !first?.topics.includes(topic)) ?? null;
  });

  /** It is there, and its title is not on the table yet. */
  readonly isEndWaiting = $derived.by(
    () => this.end !== null && this.end.item !== this.on && !this.#coming,
  );

  readonly #first = $derived.by(() => this.#rows?.at(-1)?.listed.item ?? null);

  /** The newest post of her own, if it has come since. */
  readonly #own = $derived.by((): Listed | null => {
    const isHers = ({ item, author }: Listed) => author === this.#board.me && item > (this.on ?? 0);
    return this.#rows?.find(({ listed }) => isHers(listed))?.listed ?? null;
  });

  /** The post on the table, which the line answers, or null if the line is a post itself. A line
   * stays what it was when it was begun: a hello must not become a comment because somebody else was
   * faster, and an answer must not go to somebody else. */
  readonly on = $derived.by((): number | null => {
    if (this.sent) this.#lastOn = this.sent.on;
    else if (this.#rows && (this.#lastOn === undefined || !this.#isWritten(this.#lastOn))) {
      this.#lastOn = this.#settled ?? this.#first;
    }
    return this.#lastOn ?? null;
  });

  /** What was written here and is not stored for certain. Until it is, the room stays with its post. A
   * post with a text is not from here: only its title would be seen, and sent. Nor is one that was
   * begun while no swarm was open: the first letter would take it away from here. */
  readonly sent = $derived.by((): Sent | null => {
    const isFromHere = ({ call, on, from }: Sent) =>
      call.type === 'post'
        ? call.body === '' && from === null
        : on === (this.#lastOn ?? this.#first);
    return this.#board.unsettled.find(isFromHere) ?? null;
  });

  readonly draft = $derived.by((): Draft => this.#board.draft(this.on));

  /** What stands in the line, also while it is on its way. */
  readonly line = $derived.by((): string => {
    if (this.sent) return wordsOf(this.sent.call);
    return this.on === null ? this.draft.title : this.draft.body;
  });

  /** Files stand in the line. */
  readonly holdsFiles = $derived.by(() => (this.sent?.call ?? this.draft).files.length > 0);

  /** Whom the line answers once there are words in it, whoever says something meanwhile. */
  readonly addressee = $derived.by((): string | null => {
    if (!this.line) return null;
    const to = this.sent?.call.type === 'comment' ? this.sent.call.to : (this.draft.to ?? this.on);
    const author = this.spoken.find(({ item }) => item === to)?.author ?? null;
    return author === this.#board.me ? null : author;
  });

  /** Everybody else who has joined, the last one first. */
  readonly others = $derived.by(() =>
    (this.#board.busy?.recent_names ?? []).filter((name) => name !== this.#board.me),
  );

  #isNameOut = $state(false);
  /** The only other one here, as long as he has not said anything: without his name he hears nothing
   * of what she says. */
  readonly silent = $derived.by((): string | null => {
    const [name] = this.others;
    const hasSpoken = this.heard.some(({ author }) => author === name);
    const isAnswered = hasSpoken || this.news?.author === name;
    return name && this.others.length === 1 && !isAnswered ? name : null;
  });

  /** What stands in the line before she has written anything: his name. It is hers only once something
   * follows it, so until then it is neither kept nor sent. Once she has taken it out, it does not
   * come back. */
  readonly greeting = $derived(
    this.silent && !this.sent && !this.#isNameOut ? greetingOf(this.silent) : '',
  );

  /** What of the line is hers. */
  ownOf(shown: string): string {
    const greetings = this.others.map(greetingOf);
    if (greetings.length) this.#isNameOut = !greetings.some((words) => shown.startsWith(words));
    return greetings.includes(shown) ? '' : shown;
  }

  /** Who has had the word here, one after the other. The last one has it. */
  readonly speakers = $derived.by((): string[] => {
    const now = this.news ?? (this.on === null ? undefined : this.said.at(-1));
    if (!now) return [];
    const { item, author } = now;
    if (this.#turns.at(-1)?.item !== item) this.#turns = [...this.#turns, { item, author }];
    return this.#turns.map(({ author }) => author);
  });

  /** At most ten. The first seat is hers, also if somebody else was faster. */
  readonly #here = $derived.by((): string[] => {
    const last = this.news ?? this.end;
    const speakers = [...this.heard, ...(last ? [last] : [])].map(({ author }) => author);
    const { names = 0, recent_names: latest = [] } = this.#board.busy ?? {};
    const joined = latest.toReversed();
    const inOrder = names <= MOST_BIRDS ? [...joined, ...speakers] : [...speakers, ...latest];
    return once([this.#board.me, ...inOrder]).slice(0, MOST_BIRDS);
  });

  /** In their places. From the third on nobody comes in while she writes, unless his sentence is the
   * one on the table. */
  readonly birds = $derived.by((): string[] => {
    const speaker = this.speakers.at(-1);
    const isMissing = speaker !== undefined && !this.#sitting.includes(speaker);
    if (!this.line || this.#sitting.length < 2 || isMissing) this.#sitting = this.#here;
    return this.#sitting;
  });

  /** Who comes in once her line is empty. */
  readonly coming = $derived(this.#here.findLast((name) => !this.birds.includes(name)) ?? null);

  constructor(board: Board) {
    this.#board = board;
    this.#newPost = board.draft(null);
  }

  /** Nobody has to ask for what is new here: an empty chair says nothing. */
  letIn(): void {
    this.#list.letIn();
  }

  /** What stands on the table is seen, and whatever she begins now answers it. */
  settle(): void {
    if (!this.#coming) return;
    this.#heard = this.#coming.item;
    this.#settled = this.#coming.item;
  }

  /** What waits comes to the table. What stands in the line answers it from then on. */
  hear(): void {
    // What else waits is in the window, and there is only one change.
    if (this.end && this.isEndWaiting) {
      this.#asked = { item: this.end.item, after: this.said.at(-1)?.item ?? 0 };
      return;
    }
    const next = this.waiting.at(-1);
    if (!next) return;
    this.#heard = next.item;
    this.#thread?.letIn();
    if (this.on !== null && this.draft.body) this.draft.to = next.item;
  }

  #listed(item: number | null): Listed | null {
    return this.#rows?.find(({ listed }) => listed.item === item)?.listed ?? null;
  }

  /** Files are still being read for the line, which has no word of them yet. */
  #isAdding(on: number | null): boolean {
    return on !== null && this.#board.uploads(on).isAdding;
  }

  get #fits(): boolean | null {
    if (this.#rows === null) return null;
    // A text begun under New post would be sent without anybody seeing it here, also a photo that is
    // still being read for it, and one that was not stored would be forgotten. Of one that was begun
    // while no swarm was open that is true of its title too.
    if (this.#rows.length === 0) {
      const isUnstored = this.#board.unsettled.some(
        (sent) => sent.call.type === 'post' && (sent.from ? !isElsewhere(sent) : sent.call.body),
      );
      // The first hello gets a topic from here, and to some only she may give one.
      const isHello = this.#newPost.body === '' && !this.#newPost.awaitsPlace;
      return isHello && !this.#board.uploads(null).isAdding && !isUnstored;
    }
    if (this.#rows.length > 1) return false;
    if (!this.#thread?.post) return null;
    const [post] = this.said;
    const hasGap = this.#thread.parts.some((part) => !('item' in part));
    const speakers = once(this.said.map(({ author }) => author));
    const isPlain = post?.body === '' && !post.files.length;
    return isPlain && !hasGap && speakers.length <= MOST_BIRDS;
  }

  #isWritten(on: number | null): boolean {
    if (on !== null) return this.#board.draft(on).body !== '' || this.#isAdding(on);
    // With a text it has become one for New post, and waits there.
    return this.#newPost.title !== '' && this.#newPost.body === '';
  }
}

const once = (names: string[]) => names.filter((name, at) => names.indexOf(name) === at);

const wordsOf = (call: Sent['call']) => (call.type === 'post' ? call.title : call.body);
