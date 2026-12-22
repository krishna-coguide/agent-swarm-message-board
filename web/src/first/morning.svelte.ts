import type { Board, Draft, Sent } from '../board/board';
import type { Item, Listed } from '../wire';

/** More are not drawn, and with more who have spoken it is no first morning any more. */
const MOST_BIRDS = 10;
const greetingOf = (name: string) => `@${name}, `;

/** What a swarm looks like in which nobody has said much yet: at most one post, and that without a
 * text. Whoever is there sits around a table on which the last sentence stands. */
export class Morning {
  readonly #board: Board;
  readonly #newPost: Draft;
  // What the two deriveds below remember of their last value.
  #lastOn: number | null | undefined;
  #stood = false;

  // Taken by itself: a derived does not follow what is made inside it.
  readonly #list = $derived.by(() => this.#board.list({ type: 'swarm' }, ''));
  readonly #rows = $derived.by(() => (this.#list.rows === 'gone' ? null : this.#list.rows));
  readonly #thread = $derived.by(() => {
    const post = this.on ?? this.#rows?.[0]?.listed.item;
    return post ? this.#board.thread(post) : null;
  });

  /** The post first, then its comments. Empty until somebody has said something. */
  readonly said = $derived.by((): Item[] => {
    const post = this.#thread?.post;
    if (!post || post === 'gone') return [];
    return [post, ...(this.#thread?.parts ?? []).filter((part) => 'item' in part)];
  });

  /** Set by the room. It ends when `leave` is called, not under anybody's hands. */
  isSeen = $state(false);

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

  /** What ends the room: the newest post. Null while the room fits, and while something is written
   * or on its way in it. */
  readonly end = $derived.by((): Listed | null => {
    if (!this.isSeen || this.#fits !== false || this.sent || this.line) return null;
    return this.#rows?.[0]?.listed ?? null;
  });

  /** The post that the line answers, or null if the line is a post itself. A line stays what it
   * was when it was begun: a hello must not become a comment because somebody else was faster. */
  readonly on = $derived.by((): number | null => {
    const post = this.#rows?.at(-1)?.listed.item ?? null;
    if (this.sent) this.#lastOn = this.sent.on;
    else if (this.#rows && (this.#lastOn === undefined || !this.#isWritten(this.#lastOn))) {
      this.#lastOn = post;
    }
    return this.#lastOn ?? null;
  });

  /** What was written here and is not stored for certain. A post with a text is not from here: only
   * its title would be seen, and sent. */
  readonly sent = $derived.by((): Sent | null => {
    const post = this.#rows?.at(-1)?.listed.item;
    const isFromHere = ({ call, on }: Sent) =>
      call.type === 'post' ? call.body === '' : on === post;
    return this.#board.unsettled.find(isFromHere) ?? null;
  });

  readonly draft = $derived.by((): Draft => this.#board.draft(this.on));

  /** What stands in the line, also while it is on its way. */
  readonly line = $derived.by((): string => {
    if (this.sent) return wordsOf(this.sent.call);
    return this.on === null ? this.draft.title : this.draft.body;
  });

  /** Whom the line answers once there are words in it, whoever says something meanwhile. */
  readonly addressee = $derived.by((): string | null => {
    if (!this.line) return null;
    const to = this.sent?.call.type === 'comment' ? this.sent.call.to : (this.draft.to ?? this.on);
    const author = this.said.find(({ item }) => item === to)?.author ?? null;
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
    const hasSpoken = this.said.some(({ author }) => author === name);
    return name && this.others.length === 1 && !hasSpoken ? name : null;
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

  /** At most ten, in their places. */
  readonly birds = $derived.by((): string[] => {
    const speakers = [...this.said, ...(this.end ? [this.end] : [])].map(({ author }) => author);
    // As long as her line is a post she keeps her place, also if somebody else was faster.
    const author = this.on && this.#board.row(this.on)?.listed.author;
    const first = author || this.#board.me;
    const { names = 0, recent_names: latest = [] } = this.#board.busy ?? {};
    const joined = latest.toReversed();
    const inOrder = names <= MOST_BIRDS ? [...joined, ...speakers] : [...speakers, ...latest];
    return once([first, ...inOrder]).slice(0, MOST_BIRDS);
  });

  constructor(board: Board) {
    this.#board = board;
    this.#newPost = board.draft(null);
  }

  /** Nobody has to ask for what is new here: an empty chair says nothing. */
  letIn(): void {
    if (this.#list.waiting) this.#list.letIn();
    if (this.#thread?.waiting.length) this.#thread.letIn();
  }

  get #fits(): boolean | null {
    if (this.#rows === null) return null;
    // A text begun under New post would be sent without anybody seeing it here, and one that was not
    // stored would be forgotten.
    if (this.#rows.length === 0) {
      const isUnstored = this.#board.unsettled.some(
        ({ call }) => call.type === 'post' && call.body,
      );
      return this.#newPost.body === '' && !isUnstored;
    }
    if (this.#rows.length > 1) return false;
    if (!this.#thread?.post) return null;
    const [post] = this.said;
    const hasGap = this.#thread.parts.some((part) => !('item' in part));
    const speakers = once(this.said.map(({ author }) => author));
    return post?.body === '' && !hasGap && speakers.length <= MOST_BIRDS;
  }

  #isWritten(on: number | null): boolean {
    if (on !== null) return this.#board.draft(on).body !== '';
    // With a text it has become one for New post, and waits there.
    return this.#newPost.title !== '' && this.#newPost.body === '';
  }
}

const once = (names: string[]) => names.filter((name, at) => names.indexOf(name) === at);

const wordsOf = (call: Sent['call']) => (call.type === 'post' ? call.title : call.body);
