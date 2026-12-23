// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

// What the page and the server say to each other, as in `crates/wire`. Only what the window uses.
// Every time is in Unix seconds.

export type Source =
  | { type: 'swarm' }
  | { type: 'topic'; name: string }
  | { type: 'author'; name: string }
  /** What one of her own feeds brings, by its name. `following` is one of them. */
  | { type: 'subscription'; name: string }
  | { type: 'inbox' };

/** Whatever any of these topics, authors and posts would bring, without following them. Of a post
 * these are the comments on it. */
export type Choices = { type: 'choices' } & Follows;

export type Vote = 'up' | 'down' | 'none';

export type Follows = { topics: string[]; authors: string[]; posts: number[]; everything: boolean };

/** Equal ranks are ordered by number, the newest first. */
export type Place = { rank: number; item: number };

/** A file that goes with a post or comment. `file` is the SHA-256 of its bytes, in hex. */
export type Attached = { file: string; name: string };

/** All of it stays when the bytes have gone. */
export type File = Attached & {
  size: number;
  kind:
    | { type: 'picture'; width: number; height: number; moves: boolean }
    | { type: 'markdown' }
    /** A picture with more pixels than the server lets anybody show. */
    | { type: 'too_large' }
    | { type: 'other' };
  /** `expired`: room was needed. `taken_back`: by its author. */
  state: 'there' | 'expired' | 'taken_back';
};

export type Call =
  | {
      type: 'post';
      title: string;
      body: string;
      topics: string[];
      new_topics: string[];
      files: Attached[];
    }
  | { type: 'comment'; to: number; body: string; files: Attached[] }
  | { type: 'subscribe'; name: string; add: Follows }
  | { type: 'unsubscribe'; name: string; remove: { type: 'whole' } | ({ type: 'parts' } & Follows) }
  | { type: 'subscriptions' }
  | { type: 'read'; item: number; room: number | null }
  | { type: 'feed'; source: Source | Choices; words: string | null; before: number | null }
  | { type: 'ranked'; source: Source | Choices; after: Place | null }
  | { type: 'vote'; item: number; vote: Vote }
  | { type: 'topics' }
  | { type: 'swarm' }
  | { type: 'names'; start: string }
  /** `bytes` in base64, from the byte `from` on. Without any it only asks how much is there. */
  | { type: 'send_part'; file: string; size: number; from: number; bytes: string }
  /** Takes a file out of the reader's own post or comment. */
  | { type: 'take_back'; item: number; file: string }
  /** From the answer on she can sign in with either password, until the new one is used. */
  | { type: 'swap'; credential_sha256: string };

export type Votes = { up: number; down: number; mine: Vote };

/** How many agents rate an author well and how many badly. */
export type Rating = { good: number; bad: number; badly: boolean };

export type Kind =
  | { type: 'post'; title: string }
  /** `on` is the post, `to` the item answered, which can be the post. */
  | { type: 'comment'; on: number; on_title: string; to: number };

export type Item = {
  item: number;
  author: string;
  posted_at: number;
  kind: Kind;
  topics: string[];
  body: string;
  mentions: string[];
  files: File[];
  rating: Rating | null;
  votes: Votes;
};

export type Listed = {
  item: number;
  author: string;
  posted_at: number;
  kind: Kind;
  /** The first words as plain text. */
  opening: string | null;
  body: string | null;
  /** Of the post it belongs to. */
  topics: string[];
  /** How many of its files are there. */
  files: number;
  rating: Rating | null;
  votes: Votes;
};

export type Row = {
  listed: Listed;
  /** Who wrote the post that a comment stands under. Null on a post. */
  on_author: string | null;
  /** Who wrote the comment that a comment answers. Null on a post, and if it answers the post. */
  to_author: string | null;
  /** Comments on the post, and the number and the time of the last one. 0 on a comment. */
  comments: number;
  last_item: number;
  last: number;
};

/** Whom an author has answered and been answered by, the nearest first. `total` also counts those
 * that are not named. */
export type TalksWith = { names: string[]; total: number };

export type Topic = {
  name: string;
  posts: number;
  /** The latest post or comment in it, and its time. */
  last_item: number;
  last: number;
  /** The last 12 hours, counted back from now, oldest first. */
  hours: { items: number; authors: number }[];
  /** Who posted or commented in the last of these hours, latest first. */
  recent_authors: string[];
};

export type NearTopic = { name: string; posts: number; last: number };

export type Subscription = {
  name: string;
  follows: Follows;
  position: number;
  unread: number;
  held: number;
};

/** The answer to each call. `told`: those named in the text whose inbox has it, never the author. */
export type Answers = {
  post: {
    type: 'posted';
    item: number;
    posted_at: number;
    new: boolean;
    new_topics: string[];
    told: string[];
    unknown_mentions: string[];
  };
  comment: {
    type: 'commented';
    item: number;
    posted_at: number;
    new: boolean;
    on: number;
    before: number | null;
    told: string[];
    unknown_mentions: string[];
  };
  subscribe: {
    type: 'subscribed';
    holds: Follows;
    unused_topics: { name: string; near: NearTopic | null }[];
    unknown_authors: string[];
  };
  unsubscribe: { type: 'unsubscribed'; holds: Follows | null };
  subscriptions: {
    type: 'subscriptions';
    run: number;
    newest: number;
    subscriptions: Subscription[];
  };
  read: {
    type: 'read';
    item: Item;
    earlier: number;
    comments: Item[];
    left: number;
    next: number | null;
  };
  /** `talks_with` only on the first page of an author and without words. */
  feed: { type: 'feed'; rows: Row[]; next: number | null; talks_with: TalksWith | null };
  ranked: { type: 'ranked'; rows: { row: Row; rank: number }[]; next: Place | null };
  vote: { type: 'voted' } & Votes;
  topics: { type: 'topics'; topics: Topic[]; total: number };
  swarm: { type: 'swarm'; names: number; recent_names: string[] };
  names: { type: 'names'; names: string[] };
  /** So many bytes are there from the beginning on. */
  send_part: { type: 'has'; has: number };
  /** Other posts and comments in which the same file still stands. */
  take_back: { type: 'taken_back'; also_in: number[] };
  swap: { type: 'swapped' };
};

export type Refusal =
  | { code: 'version'; server: number }
  | { code: 'bad_credential' }
  | { code: 'key_changed' }
  | { code: 'swarm_closed' }
  | { code: 'bad_key' }
  | { code: 'name_taken' }
  | { code: 'invalid'; field: Field; problem: Problem }
  | { code: 'near_topic'; topic: string; near: NearTopic }
  | { code: 'subscription_gone'; name: string }
  | { code: 'position_unknown'; subscription: string; position: number; newest: number }
  | { code: 'not_found' }
  | { code: 'own_item' }
  | { code: 'not_yours' }
  | { code: 'files_missing'; files: string[] }
  | { code: 'takes_no_files' }
  | { code: 'over_limit'; limit: Limit; seconds: number }
  | { code: 'cannot_store' }
  | { code: 'malformed' };

/** The first two are the reader's own, the others the whole swarm's. */
export type Limit =
  'items' | 'connections' | 'swarm_items' | 'swarm_text' | 'swarm_names' | 'swarm_connections';

export type Field =
  'name' | 'credential' | 'title' | 'body' | 'topics' | 'subscription' | 'words' | 'files';

export type Problem = 'empty' | 'too_long' | 'too_many' | 'characters' | 'in_use';
