// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type {
  Answers,
  Attached,
  Call,
  File,
  Follows,
  Item,
  Limit,
  Refusal,
  Row,
  Source,
  TalksWith,
} from '../wire';
import type { Presses } from '../feeds/presses.svelte';
import type { Met } from '../jump/met';
import type { Lit } from '../jump/search.svelte';
import type { Opened } from './kept';
import type { Look } from './list.svelte';
import type { Named } from './named';
import type { Remark } from './place';
import type { Takings } from './takings.svelte';
import type { Stake } from './stake';
import type { SentUploads, Uploads } from './uploads.svelte';

/** What `App` holds for the swarm in the address. */
export type Session = {
  /** Null until the first `welcome`, and again while the server lets nobody in. Another name in a
   * later one makes a new board. */
  readonly board: Board | null;
  /** What she typed and sent, also while there is no board. It comes back with her. */
  readonly writing: Pick<Board, 'unsettled' | 'unkept'> | null;
  /** Why nobody is let in. `unexpected`: the server said something this page cannot read. `foreign`:
   * it welcomed another name than the one this browser remembers. */
  readonly refusal: Refusal | 'unexpected' | 'foreign' | null;
  /** Under her name as many windows and agents are connected as may be, and nothing of the swarm is
   * here yet. `gone`: there is room now, and she is let in. */
  readonly crowd: 'there' | 'gone' | null;
};

/** Why nobody hears of a swarm. Not that the page is too old: that is said once, for all of them. */
export type Silence =
  /** Nobody is let in, and nothing of it is left on the page. */
  | { type: 'refused'; refusal: Refusal | 'foreign' }
  /** Under her name as many windows and agents are connected as may be. */
  | { type: 'crowded' }
  /** Another tab holds a new password. Also until the first answer after that. */
  | { type: 'elsewhere' }
  /** Without a connection since then, in ms. */
  | { type: 'unreached'; since: number };

/** Every swarm that somebody is signed in to in this browser, always in the same order. */
export type Together = {
  /** Those that have let her in. What is loaded of one stays while it is only out of reach. */
  readonly boards: readonly Board[];
  /** A server is newer than this page. Only loading it again helps. */
  readonly isTooOld: boolean;
  /** Those that nobody hears now. One of which something is loaded is in `boards` too. */
  readonly silent: readonly {
    readonly swarm: string;
    /** As `whoIn` says it. */
    readonly name: string;
    readonly silence: Silence;
    /** Since when nobody is let in, in ms. Null if it is only out of reach, or not known. */
    readonly refusedSince: number | null;
    /** `wordsIn` has something. */
    readonly hasWords: boolean;
  }[];
  /** Whether an answer can still come from it now, also while it only connects. */
  hears(swarm: string): boolean;
  /** In each search that she has left by Enter. Nothing of it outlives a swarm that goes. */
  readonly lit: Lit;
  /** Outlives the page, as `lit`: Back leads into another one. */
  readonly met: Met;
  /** All of them in one list, by time. The same object for the same source and words, until a swarm
   * comes or goes while nobody looks at it. */
  list(source: { type: 'swarm' } | { type: 'inbox' }, words: string): MergedList;
  /** The posts of all of them, best first. */
  readonly best: MergedBest;
  /** The New post that was begun while no swarm was open. It is posted on the board of its place. */
  readonly draft: Placeless;
  readonly uploads: Uploads;
  /** The board of its place, also while that lets nobody in. Null without a place, and if she has
   * another name there by now. */
  readonly draftBoard: Board | null;
  /** Before New post is shown. If only one swarm is left, what was begun without one comes into its own
   * New post, once that is empty. Until then `draft` holds it. */
  takeOver(): void;
  /** What signing out of these swarms would lose. `stakes` counts no feeds: `hasFeed` is one that she has
   * begun, and of those in `changed` only the change goes. `draft` goes once nobody is left who was in when
   * she began it. If its words stay, `files` names those that would not: no server of the others has
   * them, nor this page. Asked at the press and not kept, because another tab may have written since. */
  stake(leaving: readonly string[]): {
    stakes: readonly Stake[];
    hasFeed: boolean;
    changed: readonly string[];
    files: readonly string[];
  };
  /** What signing out there would clear of her words, the latest first, also while nobody is let in: what
   * is not posted, and each New post that was begun without a swarm if nobody else is left who was in
   * then. Without a text that this page cannot read, which `stake` counts. */
  wordsIn(swarm: string): readonly Words[];
  /** The `source` of a file could not be read: it was changed or moved on the disk. From then on it is
   * null, and closing the page loses nothing by it. */
  forgetBytes(source: Blob): void;
  /** Whether a swarm that has not let her in yet keeps a post of hers that is not stored for certain: the
   * one with this ID, or with null any that was begun while no swarm was open. */
  isPostToCome(id: string | null): boolean;
  /** What closing the page would lose, in all of them. */
  readonly unkept: Unkept;
  /** The same once the server was updated: as it starts, it deletes every file that no post has, and she
   * has to add them again. Those that this page never had are among them, and those that did not get
   * through. */
  readonly unkeptByUpdate: Unkept;
  /** Something was sent, in whatever swarm, and nobody knows yet whether it is stored, or a feed is to be
   * changed, ended or brought back as soon as there is a line. */
  readonly isUnsettled: boolean;
  /** Who signs out there: whoever is in here, also if another tab has signed somebody else in since, or
   * if the browser remembers nobody. */
  whoIn(swarm: string): { swarm: string; name: string } | undefined;
  /** Somebody has just come in there again: its line opens anew. */
  letIn(swarm: string): void;
  /** She has signed out of it here, and the server knows. */
  forget(who: { swarm: string; name: string }): void;
};

/** A text of hers, with nothing in it that is the swarm's: not where it was to go, nor whom it answers. */
export type Words = {
  readonly id: string;
  readonly isReply: boolean;
  /** Empty for a reply. */
  readonly title: string;
  readonly body: string;
  /** `source` is null once this page has the bytes no longer. A file that was changed on the disk since
   * cannot be read. */
  readonly files: readonly { name: string; size: number; source: Blob | null }[];
  /** It was sent, and nobody knows whether it is stored. */
  readonly isUnconfirmed: boolean;
};

/** A row and the board of its swarm, without which its number says nothing. */
export type PlacedRow = { readonly board: Board; readonly row: Row };

export type MergedList = {
  /** Null until all swarms that can be reached have answered or are late. What a late one brings
   * further up waits, and what is older comes with `more`. */
  readonly rows: readonly PlacedRow[] | null;
  /** As in `List`, of all of them. `many`: more than 200 in one of them. */
  readonly waiting: number | 'many';
  /** How many calls of others wait beside those, and are not counted there because they are not new to
   * her. */
  readonly waitingRead: number;
  /** Whether `more` can bring something now. A swarm out of reach does not count. */
  readonly hasMore: boolean;
  /** The list begins at the top and can be shorter than before. It does not count as opening the
   * feed of any swarm. */
  letIn(): void;
  more(): void;
  /** Of a post in this swarm, by its number: whether it waits no more, so that it may stand elsewhere
   * too. Null before the first answer. */
  isLetIn(swarm: string): ((item: number) => boolean) | null;
  /** Of all of them together. `many` as soon as one is. */
  readonly news: number | 'many';
  isNew(placed: PlacedRow): boolean;
  /** All that has come and waits no more, the newest first, also what stands further down than `rows`
   * goes yet: a loud swarm ends those before anything of a quiet one. Empty before the first answer. */
  readonly brought: readonly PlacedRow[];
};

export type MergedBest = {
  /** Null until all swarms that can be reached have answered or are late. It only grows at its end:
   * what a late one brings comes there, though it may be better. */
  readonly rows: readonly PlacedRow[] | null;
  readonly hasMore: boolean;
  more(): void;
  /** Makes it anew, when new posts are let in. What stands there stays until then. */
  again(): void;
  /** What stands there: another one once it has been made anew. */
  readonly order: object | null;
  /** What stands there is not yet the one that was asked for last. */
  readonly isComing: boolean;
  /** Why a post stands higher than its votes and its age say: a topic she follows, or its author. */
  reasonFor(placed: PlacedRow): { topic: string } | 'author' | null;
};

/** One swarm, as one name sees it. What it hands out is reactive, and says of an item what the
 * latest answer said, with a vote of this page that is still on its way on top. */
export type Board = {
  /** Another tab holds a new password, and nothing comes before she has gone on there. Only of the
   * board that stands there before the server's first word. */
  readonly waitsForTab?: boolean;
  readonly swarm: string;
  readonly me: string;
  /** Since when there is no connection, in ms. Null while there is one, and before the first. */
  readonly offlineSince: number | null;
  /** There is none because this name is open as often as may be. She can close one herself. */
  readonly isCrowded: boolean;
  /** Whether files can go with a text here. False until the server has said so. */
  readonly takesFiles: boolean;

  /** The same list each time for the same source and words, so going back finds what was there. Of a
   * feed only while it brings the same.
   * A list or thread is asked for only while something shows it. */
  list(source: Source, words: string): List;
  /** The discussion that a post or a comment belongs to. */
  thread(item: number): Thread;
  row(item: number): Row | undefined;
  /** Whether trusted members rate the reader badly, by the last of her own that was loaded. */
  readonly isBadlyRated: boolean;

  /** Asked by the board itself while something shows one of them and the page is visible, `topics`
   * once a minute. As long as there are fewer than two posts both are asked every five seconds,
   * `busy` only then. Null at first. */
  readonly topics: Answers['topics'] | null;
  readonly busy: Answers['swarm'] | null;
  /** All her subscriptions by name, `following` among them, as last heard. Null until they are known. */
  readonly feeds: ReadonlyMap<string, Follows> | null;
  /** What she does with the sentence of one of them. */
  readonly presses: Pick<Presses, 'of' | 'startFrom'>;
  /** What one of them held last, also once it has ended. Null if this page has never heard of it. */
  lastHeld(feed: string): Follows | null;
  /** What the subscription `following` holds. */
  readonly following: Follows | null;
  /** Of a comment on a post that she follows: what others have said there and is new to her as in the
   * Inbox, the oldest first. Null if she does not follow it, or the comment is older than that. */
  newsAround(item: number): readonly number[] | null;
  /** How far she had seen this feed when she last opened it in this browser, and when that was. To be
   * asked before `opened` of its list, which writes it anew. Not reactive. */
  lastOpened(feed: string): Opened | null;
  /** She has just made this feed here: whatever is there already is not new in it. */
  made(feed: string): void;

  /** The server speaks another version than this page. Then `offlineSince` is set too, and only
   * loading anew helps. */
  readonly isOutdated: boolean;

  /** In this browser, by this name. */
  isRead(row: Row): boolean;
  /** Called when the text is shown. What she votes on or answers is read without it. */
  markRead(item: Pick<Item, 'item' | 'posted_at'>): void;
  /** For what lies open. It is read at once, but only after somebody has done anything on this page,
   * or a tab that the browser opens again would read what nobody saw. The function given back is for
   * when she leaves it: from then on nothing waits for that any more. */
  readOnceActive(item: Pick<Item, 'item' | 'posted_at'>): () => void;

  /** Without a connection it stays pending and is sent later. Taken back by `signal` before it was
   * sent, it rejects with the signal's reason. Otherwise it never rejects. A `feed` is only for what
   * is newest at this moment: `list` keeps one, and shows no more of it than was let in. */
  ask<K extends Exclude<Call['type'], 'post' | 'comment' | 'swap'>>(
    call: Extract<Call, { type: K }>,
    signal?: AbortSignal,
  ): Promise<Answers[K] | Refused>;

  /** What is being written on a post, or as a new one with null. Kept in this browser until it is
   * sent, emptied or the name is signed out. What she wrote last, in whichever tab, stands in all
   * of them. The same object each time, once the post or its row is there. */
  draft(on: number | null): Draft;
  /** The files of that draft. This page has their bytes as long as it is open, whatever it shows. */
  uploads(on: number | null): Uploads;
  readonly takings: Pick<Takings, 'of' | 'take' | 'leave'>;
  /** Brings a post or a comment to the server once, whatever happens to the connection. `about` is
   * not sent, and comes back with a text that is taken back. `from` is the `id` of the draft without a
   * swarm that the post was: taken back, it is that again. */
  send(call: Sent['call'], on: number | null, about?: number | null, from?: string | null): Sent;
  /** Everything sent that is not stored for certain, the oldest first, also from before a crash.
   * A comment leaves in the same moment as it appears in its thread, and a refused text only by
   * `retry`, `takeBack` or `throwAway`, here or in another tab, so that it is never lost. */
  readonly unsettled: readonly Sent[];
  /** What stands only on this page, and closing it would lose it. */
  readonly unkept: Unkept;
  /** As in `Together`, where it is explained. */
  readonly unkeptByUpdate: Unkept;
};

/** `words`: the browser has no room for them, or another name has signed in since. A file is on its
 * way, or several. A number: so many of her feeds she has changed and not kept. `new feed`: the browser
 * has no room for the one she has begun. */
export type Unkept = 'words' | 'file' | 'files' | number | 'new feed' | null;

export type Refused = { type: 'refused'; refusal: Refusal };

export type List = {
  /** `gone`: nobody is called like the author. Null until the first answer. */
  readonly rows: readonly Row[] | 'gone' | null;
  /** All that is here, the newest first, also what waits. */
  readonly loaded: readonly Named[] | null;
  /** Of one of her feeds: the words that it is made of. It keeps them when the feed is changed. */
  readonly follows: Follows | null;
  /** Of an author, null for every other source. It changes only when the list is opened and with
   * `letIn`. */
  readonly talksWith: TalksWith | null;
  /** How many new ones wait. The reader's own come in with the next `letIn` and count only on her
   * own page. `many`: more than 200, and `letIn` starts the list anew. */
  readonly waiting: number | 'many';
  readonly hasMore: boolean;
  /** It is `opened` with it. */
  letIn(): void;
  /** What waits comes in, and yet the list does not count as opened. */
  letInUnopened(): void;
  more(): void;
  /** The number beside the list: how many of its first page are new. `many`: all of them. */
  readonly news: number | 'many';
  /** The same as far as it is here already. Whoever looks at this asks for nothing. */
  readonly newsHere: number | 'many';
  /** Those that `news` counts, the newest first, also while they wait. */
  readonly newRows: readonly Row[];
  /** Never the reader's own, nor what is read, wherever that was. Elsewhere than in the inbox only
   * what came since `opened`. In a new browser everything before its first visit is old, in the
   * inbox everything before the reader's own last word. */
  isNew(row: Row): boolean;
  /** Of the inbox: a row that is not said to her, and stands there because she follows its post. */
  isOnlyFollowed(row: Row): boolean;
  /** Null unless it is one of her feeds. */
  opened(): Look | null;
};

export type Thread = {
  /** `gone`: there is no such item. Null until the first answer. */
  readonly post: Item | 'gone' | null;
  /** From top to bottom by number, but what the reader has just written stands where it was
   * written until the discussion is left. A comment as the address stands with the one it answers
   * above it and what follows it in the same conversation. */
  readonly parts: readonly (Item | Gap)[];
  /** Those that wait, the oldest first. None do while the last part is a gap: then they are counted
   * there. */
  readonly waiting: readonly Item[];
  letIn(): void;
};

/** Comments that are not shown. */
export type Gap = {
  readonly type: 'gap';
  /** The same as long as the gap is there, however it shrinks. */
  readonly id: string;
  readonly count: number;
  /** All that is in it, if it is loaded and one press would show it. */
  readonly items: readonly Item[] | null;
  /** Of the last gap, if a comment is the address: how many in it answer that comment. `show`
   * brings only these, each to its place. Null if there are none or if not everything was there at
   * once: then it does not come afterwards, and new ones do not raise it. */
  readonly answers: { readonly count: number; show(): void } | null;
  /** What was asked for and is not there yet. Without a connection it comes later by itself. */
  readonly reading: 'first' | 'last' | null;
  /** The nearest twenty to what stands above the gap. */
  readFirst(): void;
  /** The nearest twenty to what stands below it, or the newest if nothing does. */
  readLast(): void;
};

/** `size` in bytes: the server says only to who names it how much of a file is there. `file` is empty
 * for one that the page has not read yet, or never will. It comes back as gone. */
export type DraftFile = Attached & {
  size: number;
  /** As the server will say it. Null if an older page has kept the file. */
  kind: File['kind'] | null;
  /** What is said beside it, also after the page was loaded anew. */
  remarks: readonly Remark[];
};

export type Draft = {
  title: string;
  body: string;
  topics: readonly string[];
  new_topics: readonly string[];
  /** In the order they go out. The bytes are not kept, only what finds them on the server. */
  files: readonly DraftFile[];
  /** The comment it answers. Null answers the post. */
  to: number | null;
  /** The post that a new one is written about. It is not sent, and alone it is no draft, so this
   * browser keeps it only beside other words. */
  about: number | null;
  /** It was begun without a place: only she may choose its topic. False as soon as it has one, or is
   * empty. */
  awaitsPlace: boolean;
  /** When it was last changed, in ms, also by an earlier page. Null while nothing is written. */
  readonly changedAt: number | null;
  /** Right before it is sent. True if another tab had changed it and this one had not heard of it:
   * then it stands here now, and she has not seen it yet. */
  look(): boolean;
};

/** A draft that no swarm has yet. */
export type Placeless = Draft & {
  readonly id: string;
  /** Another one: whoever wrote on it has gone, and what it still knows is not for who is in now. */
  readonly sheet: number;
  /** The swarm of its topics. Null while it has none: then it cannot be sent. */
  readonly place: string | null;
  /** Her name there. */
  readonly me: string | null;
  /** With its topics, in one step. Without any it has no place. */
  choose(place: string, topics: readonly string[], new_topics: readonly string[]): void;
  /** The swarms she is signed in to whose servers have this file. */
  homesOf(file: string): readonly string[];
};

type WithSizes<C> = C extends unknown ? Omit<C, 'files'> & { files: readonly DraftFile[] } : never;

/** Nothing was stored, and it goes out by itself after `until`, in ms, if this page is open then.
 * `isAgain`: it was tried before, and the server still took nothing. */
export type Queued = { type: 'queued'; limit: Limit; until: number; isAgain: boolean };

export type Sent = {
  /** The same after the page was loaded anew. */
  readonly id: string;
  readonly call: WithSizes<Extract<Call, { type: 'post' | 'comment' }>>;
  /** Its files, to be shown with it. */
  readonly uploads: SentUploads;
  /** The post a comment stands on. */
  readonly on: number | null;
  /** Whom a comment answers. Null if that is herself, or not known. */
  readonly whom: string | null;
  /** What a post was written about, as in its draft. */
  readonly about: number | null;
  /** The draft without a swarm that it was. Then it is none of this swarm's own New post. */
  readonly from: string | null;
  /** The name it was sent under. */
  readonly by: string;
  /** When she pressed, in ms. The same through every try. */
  readonly written: number;
  /** In ms. Of a refused one, when it was refused. */
  readonly at: number;
  readonly state:
    /** `waited`: for what, if the page now tries it again by itself. */
    | { type: 'sending'; waited?: Queued }
    /** No answer came. It is sent once more by itself when there is a connection. */
    | { type: 'waiting' }
    /** Only `retry` goes on. The refusal is one at sign-in and says nothing about the first try.
     * `isSignedOut`: she has signed out there in another tab, and it never goes out again. */
    | { type: 'unconfirmed'; refusal: Refusal | null; isSignedOut?: true }
    /** Only here, never in `unsettled`. */
    | { type: 'stored'; answer: Answers['post'] | Answers['comment'] }
    /** Nothing was stored. */
    | { type: 'refused'; refusal: Refusal }
    | Queued;
  /** Also of a refused one. If another tab has sent it or taken it back, it leaves this page. */
  retry(): void;
  /** Puts a refused or queued text back into its draft, before what was written there meanwhile. One
   * that was begun while no swarm was open is on view there, and joins nothing. */
  takeBack(): void;
  throwAway(): void;
  /** She has left New post, where it stood. One that has nowhere to go since she signed out in another tab
   * leaves this page too, as was said there. */
  sheetGone(): void;
  /** Of a refused one: if another tab has sent it, taken it back or thrown it away and this page has
   * not heard of it, it leaves now. */
  look(): void;
};
