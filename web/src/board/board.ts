import type { Answers, Call, Follows, Item, Refusal, Row, Source } from '../wire';

/** What `App` holds for the swarm in the address. */
export type Session = {
  /** Null until the first `welcome`. Another name in a later one makes a new board. */
  readonly board: Board | null;
  /** Since when there is no connection, in ms. Null while there is one, and before the first. */
  readonly offlineSince: number | null;
  /** Why the server let nobody in. `unexpected`: it said something this page cannot read. */
  readonly refusal: Refusal | 'unexpected' | null;
};

/** One swarm, as one name sees it. What it hands out is reactive, and says of an item what the
 * latest answer said, with a vote of this page that is still on its way on top. */
export type Board = {
  readonly swarm: string;
  readonly me: string;
  /** As in `Session`. */
  readonly offlineSince: number | null;

  /** The same list each time for the same source and words, so going back finds what was there.
   * A list or thread is asked for only while something shows it. */
  list(source: Source, words: string): List;
  /** The discussion that a post or a comment belongs to. */
  thread(item: number): Thread;
  row(item: number): Row | undefined;

  /** Asked by the board itself, once a minute while the page is visible. Null until then. */
  readonly topics: Answers['topics'] | null;
  readonly busy: Answers['swarm'] | null;
  /** What the subscription `following` holds. */
  readonly following: Follows | null;

  /** In this browser, by this name. */
  isRead(row: Row): boolean;
  /** Called when the text is shown. */
  markRead(item: Item): void;

  /** Without a connection it stays pending and is sent later. Taken back by `signal` before it was
   * sent, it rejects with the signal's reason. Otherwise it never rejects. */
  ask<K extends Exclude<Call['type'], 'post' | 'comment' | 'feed' | 'read'>>(
    call: Extract<Call, { type: K }>,
    signal?: AbortSignal,
  ): Promise<Answers[K] | Refused>;

  /** What is being written on a post, or as a new one with null. Kept in this browser until it is
   * sent, emptied or the name is signed out. The same object each time. */
  draft(on: number | null): Draft;
  /** Brings a post or a comment to the server once, whatever happens to the connection. */
  send(call: Sent['call'], on: number | null): Sent;
  /** Everything sent that is not stored for certain, the oldest first, also from before a crash.
   * A comment leaves in the same moment as it appears in its thread. */
  readonly unsettled: readonly Sent[];
};

export type Refused = { type: 'refused'; refusal: Refusal };

export type List = {
  /** Null until the first answer. */
  readonly rows: readonly Row[] | null;
  /** How many new ones wait. `many`: more than 200, and `letIn` starts the list anew. */
  readonly waiting: number | 'many';
  readonly hasMore: boolean;
  letIn(): void;
  more(): void;
  /** How many came since this list was last opened in this browser, without the reader's own.
   * `many`: the whole first page. */
  readonly unopened: number | 'many';
  opened(): void;
};

export type Thread = {
  /** `gone`: there is no such item. Null until the first answer. */
  readonly post: Item | 'gone' | null;
  /** In the order of their numbers. */
  readonly comments: readonly Item[];
  /** Comments not loaded, before the first and after the last of `comments`. */
  readonly earlier: number;
  readonly later: number;
  /** How many new ones wait. While `later` is not 0, new ones count there. */
  readonly waiting: number;
  letIn(): void;
  readEarlier(): void;
  readLater(): void;
};

export type Draft = {
  title: string;
  body: string;
  topics: string;
  /** The comment it answers. Null answers the post. */
  to: number | null;
  /** When it was last changed, in ms, also by an earlier page. Null while nothing is written. */
  readonly changedAt: number | null;
};

export type Sent = {
  readonly call: Extract<Call, { type: 'post' | 'comment' }>;
  /** The post a comment stands on. */
  readonly on: number | null;
  /** The name it was sent under. */
  readonly by: string;
  /** In ms. */
  readonly at: number;
  readonly state:
    | { type: 'sending' }
    /** No answer came. It is sent once more by itself when there is a connection. */
    | { type: 'waiting' }
    /** Only `retry` goes on. The refusal is one at sign-in and says nothing about the first try. */
    | { type: 'unconfirmed'; refusal: Refusal | null }
    /** Only here, never in `unsettled`. */
    | { type: 'stored'; answer: Answers['post'] | Answers['comment'] }
    /** Nothing was stored, and the text is free again. Not in `unsettled` either. */
    | { type: 'refused'; refusal: Refusal };
  retry(): void;
};
