import { isSame, type Named } from './named';
import { Wants } from './wants';

/** One press brings the nearest ones, at most so many. */
const STEP = 20;
/** More than these between a comment and the one it answers are not shown at once. */
const MAX_BETWEEN = 5;

/** The post or comment asked for, and the comments after it. */
export type Answered<T> = {
  item: T;
  /** Comments before `item`. */
  earlier: number;
  comments: T[];
  left: number;
  next: number | null;
};

/** How much of what follows comes along: what one looks at, all that has room, or hardly any. */
export type Room = 'some' | 'most' | 'least';

export type Read<T> = (item: number, room: Room) => Promise<Answered<T> | 'gone' | 'lost'>;

/** Comments that are not shown. Never empty. */
export type Hole<T> = {
  readonly id: number;
  /** The first of them, loaded already. */
  readonly loaded: readonly T[];
  /** How many follow those, and where to read on: a comment, or the post before the first. */
  readonly left: number;
  readonly next: number | null;
  /** Which end the reader asked for and does not have yet. */
  readonly reading: 'first' | 'last' | null;
};

/** A post and its comments. */
export type Discussion<T> = {
  /** `gone`: there is no such item. Null until the first answer. */
  post: T | 'gone' | null;
  /** In the order of their numbers, but for the reader's own, which do not wait. */
  parts: (T | Hole<T>)[];
  /** New ones, held back from a reader who has the end in sight. */
  waiting: T[];
};

/** Keeps a discussion like the server's, one question at a time. */
export class ThreadKeeper<T extends Named> {
  private lastId = 0;
  private written: (() => void)[] = [];
  private readonly wants = new Wants({
    refresh: () => this.refresh(),
    ours: () => this.showOurs(),
    holes: () => this.fillHoles(),
  });

  /**
   * `address` is a post, or a comment that the reader was led to. `answers` is what that comment
   * answers, if it is known already.
   */
  constructor(
    private readonly address: number,
    private readonly answers: number | null,
    private readonly thread: Discussion<T>,
    private readonly read: Read<T>,
    private readonly isOurs: (comment: T) => boolean,
  ) {}

  /** On each new connection, once `watch` is on its way. */
  connected(): void {
    this.wants.want('refresh');
  }

  /** The server has a new comment on the post with this number. */
  knock(on: number): void {
    const { post } = this.thread;
    // While the first answer is under way nobody knows yet which post it is.
    if (!post || post === 'gone' || post.item === on) this.wants.want('refresh');
  }

  /** The reader's own comment is stored. Calls back when it is shown. */
  wrote(shown: () => void): void {
    this.written.push(shown);
    this.wants.want('refresh');
    this.wants.want('ours');
  }

  letIn(): void {
    const { thread } = this;
    thread.parts = withComments(thread.parts, thread.waiting);
    thread.waiting = [];
  }

  /** The nearest to what stands above the hole, or to what stands below it. */
  readOn(id: number, reading: 'first' | 'last'): void {
    this.change(id, (hole) => [{ ...hole, reading }]);
    this.wants.want('holes');
  }

  /**
   * Goes on from the last item held that is still there. Numbers are given out in order, so what
   * stands before it is there too.
   */
  private async refresh(): Promise<'done' | 'lost'> {
    const { thread } = this;
    if (thread.post === null || thread.post === 'gone') return this.open();
    const comments = thread.parts.flatMap((part) => (isHole(part) ? part.loaded : part));
    const held = [thread.post, ...inOrder([...comments, ...thread.waiting])];
    for (const last of held.reverse()) {
      // The comments before the one the reader was led to are not new.
      if (last === thread.post && isHole(thread.parts[0])) break;
      const answer = await this.read(last.item, 'some');
      if (answer === 'lost') return 'lost';
      if (answer === 'gone' || !isSame(answer.item, last)) continue;

      const parts = upTo(thread.parts, last.item);
      const end = parts.at(-1);
      if (isHole(end)) {
        const loaded = [...end.loaded, ...answer.comments];
        const hole = { ...end, loaded, left: answer.left, next: answer.next };
        thread.parts = [...parts.slice(0, -1), ...asPart(hole)];
        return 'done';
      }
      const fresh = await this.readToEnd(answer);
      if (fresh === 'lost') return 'lost';
      const news = [...thread.waiting.filter(({ item }) => item <= last.item), ...fresh];
      thread.parts = withComments(upTo(thread.parts, last.item), news.filter(this.isOurs));
      thread.waiting = news.filter((comment) => !this.isOurs(comment));
      return 'done';
    }
    return this.open();
  }

  private async readToEnd({ comments, next }: Answered<T>): Promise<T[] | 'lost'> {
    const loaded = [...comments];
    while (next !== null) {
      const answer = await this.read(next, 'some');
      if (answer === 'lost') return 'lost';
      if (answer === 'gone') return loaded;
      loaded.push(answer.item, ...answer.comments);
      next = answer.next;
    }
    return loaded;
  }

  private async open(from = this.answers ?? this.address): Promise<'done' | 'lost'> {
    // With the comment that is answered usually comes the one that leads here.
    const start = await this.read(from, from === this.address ? 'some' : 'most');
    if (start === 'lost') return 'lost';
    if (start === 'gone') return from === this.address ? this.isGone() : this.open(this.address);
    const { item: first, comments } = start;
    if (from === this.address && first.kind.type === 'post') {
      this.thread.post = first;
      this.thread.parts = [...comments, ...this.hole([], start.left, start.next)];
      this.thread.waiting = [];
      return 'done';
    }

    // The way in is a comment. The one it answers stands above it, and usually one answer has both.
    const place = comments.findIndex(({ item }) => item === this.address);
    const target =
      from === this.address || place >= 0 ? start : await this.read(this.address, 'some');
    if (target === 'lost') return 'lost';
    if (target === 'gone') return this.isGone();
    const comment = comments[place] ?? target.item;
    if (comment.kind.type === 'post') return this.open(this.address);
    const { on, to } = comment.kind;
    if (comment === first && to !== on) return this.open(to);
    if (comment !== first && to !== first.item) return this.open(this.address);
    const post = first.kind.type === 'post' ? start : await this.read(on, 'least');
    if (post === 'lost') return 'lost';
    if (post === 'gone') return this.isGone();

    const above = first.kind.type === 'post' ? [] : [first];
    const isLoaded = target === start;
    const between = comments.slice(0, isLoaded ? Math.max(place, 0) : undefined);
    const left = isLoaded ? 0 : target.earlier - start.earlier - above.length - between.length;
    const isShort = above.length > 0 && left === 0 && between.length <= MAX_BETWEEN;
    const shown = [...above, ...(isShort ? between : []), ...(comment === first ? [] : [comment])];
    const after = target.comments.slice(isLoaded ? place + 1 : 0);
    // What answers one of these and follows at once belongs to the same conversation.
    const numbers = new Set(shown.map(({ item }) => item));
    const end = after.findIndex(({ item, kind }) => {
      const belongs = kind.type === 'comment' && numbers.has(kind.to);
      if (belongs) numbers.add(item);
      return !belongs;
    });
    const run = end < 0 ? after : after.slice(0, end);

    this.thread.post = post.item;
    this.thread.parts = [
      ...(first.kind.type === 'post' ? [] : this.hole([], start.earlier, on)),
      ...above,
      ...(isShort ? between : this.hole(between, left, start.next)),
      ...(comment === first ? [] : [comment]),
      ...run,
      ...this.hole(after.slice(run.length), target.left, target.next),
    ];
    this.thread.waiting = [];
    return 'done';
  }

  private isGone(): 'done' {
    Object.assign(this.thread, { post: 'gone', parts: [], waiting: [] });
    return 'done';
  }

  private async showOurs(): Promise<'done' | 'lost'> {
    const end = this.thread.parts.at(-1);
    if (isHole(end)) this.change(end.id, () => [{ ...end, reading: 'last' }]);
    const { written } = this;
    if ((await this.fillHoles()) === 'lost') return 'lost';
    this.written = this.written.filter((shown) => !written.includes(shown));
    for (const shown of written) shown();
    return 'done';
  }

  private async fillHoles(): Promise<'done' | 'lost'> {
    for (;;) {
      const hole = this.thread.parts.find((part) => isHole(part) && part.reading !== null);
      if (!isHole(hole)) return 'done';
      const { id, loaded, left, next, reading } = hole;
      if (left > 0 && next !== null && (reading === 'last' || loaded.length < STEP)) {
        const answer = await this.read(next, 'some');
        if (answer === 'lost') return 'lost';
        if (answer === 'gone') return this.open();
        const comments = [answer.item, ...answer.comments].filter(isComment).slice(0, left);
        this.change(id, (now) => [
          {
            ...now,
            loaded: [...loaded, ...comments],
            left: left - comments.length,
            next: answer.next,
          },
        ]);
        continue;
      }
      const cut = reading === 'first' ? STEP : Math.max(loaded.length - STEP, 0);
      const [above, below] = [loaded.slice(0, cut), loaded.slice(cut)];
      this.change(id, () =>
        reading === 'first'
          ? [...above, ...asPart({ ...hole, loaded: below, reading: null })]
          : [...asPart({ ...hole, loaded: above, reading: null }), ...below],
      );
    }
  }

  private change(id: number, into: (hole: Hole<T>) => (T | Hole<T>)[]): void {
    this.thread.parts = this.thread.parts.flatMap((part) =>
      isHole(part) && part.id === id ? into(part) : [part],
    );
  }

  private hole(loaded: T[], left: number, next: number | null): Hole<T>[] {
    this.lastId += 1;
    return asPart({ id: this.lastId, loaded, left, next, reading: null });
  }
}

export const isHole = <T extends Named>(part: T | Hole<T> | undefined): part is Hole<T> =>
  part !== undefined && 'loaded' in part;

export const shownIn = <T extends Named>(parts: readonly (T | Hole<T>)[]): T[] =>
  parts.flatMap((part) => (isHole(part) ? [] : [part]));

const isComment = ({ kind }: Named) => kind.type === 'comment';

/** Nothing, if there is nothing in it. */
const asPart = <T>(hole: Hole<T>): Hole<T>[] => (hole.loaded.length + hole.left > 0 ? [hole] : []);

/** Without what comes after this number. A hole at the end then leads on from there. */
function upTo<T extends Named>(parts: readonly (T | Hole<T>)[], last: number): (T | Hole<T>)[] {
  const kept = parts.flatMap((part): (T | Hole<T>)[] => {
    if (!isHole(part)) return part.item <= last ? [part] : [];
    return [{ ...part, loaded: part.loaded.filter(({ item }) => item <= last) }];
  });
  // A hole stays where it is as long as something stands below it.
  const end = kept.findLastIndex((part) => !isHole(part));
  return kept.slice(0, end + 2);
}

function withComments<T extends Named>(
  parts: readonly (T | Hole<T>)[],
  comments: readonly T[],
): (T | Hole<T>)[] {
  const end = parts.findLastIndex((part) => isHole(part)) + 1;
  return [...parts.slice(0, end), ...inOrder([...shownIn(parts.slice(end)), ...comments])];
}

const inOrder = <T extends Named>(comments: T[]) => comments.sort((a, b) => a.item - b.item);
