// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { SvelteSet } from 'svelte/reactivity';
import { dropPointers, keyOf, signInOf, swarms } from '../remembered';
import type { Source } from '../wire';
import type { DraftFile, Sent } from './board';
import {
  type Check,
  isBoolean,
  isCount,
  isFileKind,
  isNames,
  isObject,
  isRefusal,
  isString,
  listOf,
  object,
  oneOf,
  orNull,
  word,
  wordOf,
} from './checks';
import { type Letter, LONG_AGO } from './delivery';
import type { Mark } from './named';
import type { Remark } from './place';

/** What is being written, as it stands in the fields. */
export type Text = {
  title: string;
  body: string;
  topics: string[];
  /** Those of the topics that the person wants although nobody has used them. */
  new_topics: string[];
  files: readonly DraftFile[];
  to: number | null;
  about: number | null;
  /** It was begun without a place and has none here either: only she may choose its topic. */
  awaitsPlace: boolean;
  /** In ms. */
  changedAt: number;
};

// An older page may have kept a text without a field of today. It gets the value from here, because
// a text that counts as nothing is overwritten by the next letter. What has no honest empty value
// is left out.
export const NOTHING: Text = {
  title: '',
  body: '',
  topics: [],
  new_topics: [],
  files: [],
  to: null,
  about: null,
  awaitsPlace: false,
  changedAt: 0,
};
export const isEmpty = ({ title, body, topics, new_topics, files }: Text) =>
  title === '' && body === '' && topics.length + new_topics.length + files.length === 0;

const LETTER: Omit<Letter, 'id' | 'call' | 'by' | 'written' | 'at'> = {
  on: null,
  whom: null,
  about: null,
  from: null,
  after: 0,
  refusal: null,
};
const POST: Omit<Extract<Sent['call'], { type: 'post' }>, 'type' | 'title' | 'body'> = {
  topics: [],
  new_topics: [],
  files: [],
};
const COMMENT: Omit<Extract<Sent['call'], { type: 'comment' }>, 'type' | 'to' | 'body'> = {
  files: [],
};

/** Numbers rise, except after a power cut or from a backup. Then the time is later. */
export const isNewer = (row: Mark, mark: Mark) =>
  row.item > mark.item || row.posted_at > mark.posted_at;

const markOf = ({ item, posted_at }: Mark): Mark => ({ item, posted_at });

/** Of the feed that has no name yet. Not under `draft/`: whatever stands there without a number is a New
 * post. */
export const sentenceKey = (swarm: string, name: string) => keyOf(swarm, name, 'sentence');

const MARKS_MAX = 2_000;

const isMark = object<Mark>({ item: isCount, posted_at: isCount });

/** When she last looked at a feed of hers, in ms by the clock here. `made`: never since she made it in
 * this browser. Null: this browser does not know. */
type Looked = number | 'made' | null;
export type Opened = Mark & { looked: Looked };
const isLooked = (value: unknown): value is Looked =>
  value === null || value === 'made' || isCount(value);
const isOpened = object<Opened>({ item: isCount, posted_at: isCount, looked: isLooked });
const wholeOpened = (opened: Fields): Fields => ({
  ...opened,
  looked: isLooked(opened.looked) ? opened.looked : null,
});
const isRemark = wordOf<Remark>({
  photo_may_tell: true,
  film_may_tell: true,
  film_lost: true,
  stands_still: true,
  only_saved: true,
  too_large: true,
  far_too_large: true,
});
const isFiles = listOf(
  object<DraftFile>({
    file: isString,
    name: isString,
    size: isCount,
    kind: orNull(isFileKind),
    remarks: listOf(isRemark),
  }),
);
export const isText = object<Text>({
  title: isString,
  body: isString,
  topics: isNames,
  new_topics: isNames,
  files: isFiles,
  to: orNull(isCount),
  about: orNull(isCount),
  awaitsPlace: isBoolean,
  changedAt: isCount,
});
const isLetter = object<Letter>({
  id: isString,
  call: oneOf<'type', Sent['call']>('type', {
    post: object({
      type: word('post'),
      title: isString,
      body: isString,
      topics: isNames,
      new_topics: isNames,
      files: isFiles,
    }),
    comment: object({ type: word('comment'), to: isCount, body: isString, files: isFiles }),
  }),
  on: orNull(isMark),
  whom: orNull(isString),
  about: orNull(isCount),
  from: orNull(isString),
  by: isString,
  written: isCount,
  at: isCount,
  after: isCount,
  refusal: orNull(isRefusal),
});
const isMarks = listOf(isMark);

/** A file that its author takes back, as long as it is not over. */
export type TakingMark = { on: Mark; file: string; taking: 'asked' | 'refused' };
const isTaking = wordOf<TakingMark['taking']>({ asked: true, refused: true });

/** What this browser keeps for one name in one swarm. Another version of this page may have
 * written it, so whatever does not fit counts as nothing. */
export class Kept {
  private marks = new Map<number, number>();
  private oldestMark = 0;
  private isClosed = false;
  /** The keys of the texts that this browser has no room for. */
  private readonly unkept = new SvelteSet<string>();
  /** `from` of the letters among them. */
  private readonly unkeptFrom = new Map<string, string | null>();

  constructor(
    private readonly swarm: string,
    private readonly name: string,
  ) {
    this.readMarks();
  }

  /** Nothing is written any more: whoever has signed out leaves nothing behind. */
  close(): void {
    this.isClosed = true;
  }

  /** Reactive. A text would be lost with the page. */
  get hasUnkept(): boolean {
    return this.hasUnkeptBut([]);
  }

  /** Not counting the letters with these IDs. */
  hasUnkeptBut(ids: readonly string[]): boolean {
    return [...this.unkept].some((key) => ids.every((id) => key !== this.key(`sent/${id}`)));
  }

  /** Also one that this page cannot read, but not the letters with these IDs. */
  hasTextsBut(ids: readonly string[]): boolean {
    const starts = [this.key('draft/'), this.key('sent/')];
    return Object.keys(localStorage)
      .filter((key) => starts.some((start) => key.startsWith(start)))
      .some((key) => ids.every((id) => key !== this.key(`sent/${id}`)));
  }

  /** She has begun a feed that has no name yet. Also one that this page cannot read. */
  hasSentence(): boolean {
    return localStorage.getItem(sentenceKey(this.swarm, this.name)) !== null;
  }

  /** The oldest first. */
  letters(): Letter[] {
    const start = this.key('sent/');
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(start))
      .map((key) => read(key, isLetter, wholeLetter))
      .filter((letter) => letter !== null)
      .sort((a, b) => a.written - b.written);
  }

  /** Refused, and to go back to where they were begun. */
  returning(): Letter[] {
    return this.letters().filter(({ from, refusal }) => from !== null && refusal);
  }

  /** Before the text goes out, or a crash in between would lose it. */
  keepLetter(letter: Letter): void {
    const key = this.key(`sent/${letter.id}`);
    this.keepText(key, letter);
    if (this.unkept.has(key)) this.unkeptFrom.set(letter.id, letter.from);
    else this.unkeptFrom.delete(letter.id);
  }

  /** The swarm has closed, and no board is there that would know it. */
  closed(): void {
    for (const letter of this.letters())
      if (!letter.refusal) this.keepLetter({ ...letter, at: LONG_AGO });
  }

  /** With the last letter of a New post that was begun while no swarm was open nobody has to know any more
   * whose that was. */
  dropLetter({ id, from }: Letter): void {
    this.dropText(this.key(`sent/${id}`));
    this.unkeptFrom.delete(id);
    if (from === null) return;
    const others = [...this.unkeptFrom.values(), ...this.letters().map((letter) => letter.from)];
    if (!others.includes(from)) dropPointers(from);
  }

  /** False once another tab has sent the text, taken it back or thrown it away, or she has signed out
   * there. One that this browser has no room for stands only on this page. */
  holds(letter: Letter): boolean {
    const key = this.key(`sent/${letter.id}`);
    return this.unkept.has(key) || read(key, isLetter, wholeLetter)?.at === letter.at;
  }

  /** Another tab has seen the text stored, has taken it back or thrown it away. */
  isGone(letter: Letter): boolean {
    return !this.has(letter) && this.isHere();
  }

  /** Whatever another tab has made of it. */
  private has({ id }: Letter): boolean {
    const key = this.key(`sent/${id}`);
    return this.unkept.has(key) || localStorage.getItem(key) !== null;
  }

  /** Under which sign-in it stands here, if it was `last` seen under that one. Null if she has signed out
   * since, also if she is in again. */
  signInFor(letter: Letter, last: string | null): string | null {
    const now = signInOf({ swarm: this.swarm, name: this.name });
    return this.has(letter) || now === last ? now : null;
  }

  /** A refused text goes out once more. Null if it is no longer here to be sent. It is written over
   * the old one, so it is never nowhere, and after a crash nothing says that it was not sent. */
  renew(letter: Letter, after: number): Letter | null {
    if (!this.holds(letter)) return null;
    const next = { ...letter, at: Date.now(), after, refusal: null };
    this.keepLetter(next);
    return next;
  }

  /** Those that this page can read. */
  drafts(): { on: Mark | null; text: Text }[] {
    const start = this.key('draft/');
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(start))
      .flatMap((key) => {
        const [item, posted_at] = key.slice(start.length).split('/').map(Number);
        const on = posted_at === undefined ? null : { item: Number(item), posted_at };
        const text = this.draft(on);
        return text ? [{ on, text }] : [];
      });
  }

  draft(on: Mark | null): Text | null {
    return textIn(localStorage.getItem(this.draftKey(on)));
  }

  /** What another tab has just written of this text, also if it is written over by now. Null if the text
   * is gone since. */
  heard(on: Mark | null, { key, newValue }: StorageEvent): Text | null {
    return key === this.draftKey(on) && this.draft(on) ? textIn(newValue) : null;
  }

  /** What another tab has made of this text since: nothing if it was sent or thrown away there. Null
   * if there is nothing newer, and for words that the browser has no room for. */
  newer(on: Mark | null, than: Text): Text | null {
    const key = this.draftKey(on);
    if (this.isClosed || this.unkept.has(key)) return null;
    if (localStorage.getItem(key) === null) return this.isHere() && !isEmpty(than) ? NOTHING : null;
    const text = this.draft(on);
    if (!text || text.changedAt < than.changedAt) return null;
    return JSON.stringify(text) === JSON.stringify(than) ? null : text;
  }

  keepDraft(on: Mark | null, text: Text | null): void {
    if (text) this.keepText(this.draftKey(on), text);
    else this.dropText(this.draftKey(on));
  }

  /** A New post that was begun without a place comes here. False if this browser has no room for it
   * twice: then it stays where it is. */
  takeOver(text: Text): boolean {
    this.keepDraft(null, text);
    if (!this.unkept.has(this.draftKey(null))) return true;
    this.keepDraft(null, null);
    return false;
  }

  /** A text the server refused is a draft again, before what stands there by now. */
  takeBack(letter: Letter, now: Text | null): Text {
    const { call, on } = letter;
    const isPost = call.type === 'post';
    const title = isPost ? call.title : '';
    const rest = now && [now.title === title ? '' : now.title, now.body];
    const text: Text = {
      title,
      body: [call.body, ...(rest ?? [])].filter((part) => part !== '').join('\n\n'),
      // All of them, also more than a post may have: which one goes the person decides.
      topics: isPost ? joined(call.topics, now?.topics) : [],
      new_topics: isPost ? joined(call.new_topics, now?.new_topics) : [],
      files: [...call.files, ...(now?.files ?? []).filter(isNotIn(call.files))],
      to: isPost || call.to === on?.item ? null : call.to,
      about: letter.about ?? now?.about ?? null,
      awaitsPlace: false,
      changedAt: laterThan(now?.changedAt ?? 0),
    };
    // In this order: a crash in between leaves the text twice, the other way round nowhere.
    this.keepDraft(on, text);
    this.dropLetter(letter);
    // There may be room for it only now.
    if (this.hasUnkept) this.keepDraft(on, text);
    return text;
  }

  takings(): TakingMark[] {
    const start = this.key('taking/');
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(start))
      .flatMap((key) => {
        const [item, posted_at, file = ''] = key.slice(start.length).split('/');
        const taking = read(key, isTaking);
        const on = { item: Number(item), posted_at: Number(posted_at) };
        return taking ? [{ on, file, taking }] : [];
      });
  }

  keepTaking({ item, posted_at }: Mark, file: string, taking: TakingMark['taking'] | null): void {
    const key = this.key(`taking/${item}/${posted_at}/${file}`);
    if (taking) this.write(key, taking);
    else localStorage.removeItem(key);
  }

  isRead({ item, posted_at }: Mark): boolean {
    const isOlderThanAll = this.marks.size >= MARKS_MAX && item < this.oldestMark;
    return isOlderThanAll || this.marks.get(item) === posted_at;
  }

  /** Reads, adds and writes in one step, because other tabs do the same. */
  markRead({ item, posted_at }: Mark): void {
    this.readMarks();
    this.marks.set(item, posted_at);
    const newest = [...this.marks]
      .sort(([a], [b]) => b - a)
      .slice(0, MARKS_MAX)
      .map(([item, posted_at]) => ({ item, posted_at }));
    this.write(this.key('read'), newest);
    this.readMarks();
  }

  /** The newest row when the list was last opened, for the inbox the reader's own last word when
   * this browser began with it. Null if it never was. */
  lastOpened(source: Source): Opened | null {
    return read(this.openedKey(source), isOpened, wholeOpened);
  }

  keepOpened(source: Source, newest: Mark, looked = this.lastOpened(source)?.looked): void {
    this.write(this.openedKey(source), { ...markOf(newest), ...(looked && { looked }) });
  }

  /** Also when another tab has written some. */
  readMarks(): void {
    const marks = read(this.key('read'), isMarks) ?? [];
    this.marks = new Map(marks.map(({ item, posted_at }) => [item, posted_at]));
    this.oldestMark = marks.at(-1)?.item ?? 0;
  }

  /** Signing out drops the name too, as clearing the storage does, and that decides about no text. */
  private isHere(): boolean {
    return swarms().some(({ swarm, name }) => swarm === this.swarm && name === this.name);
  }

  private keepText(key: string, text: Text | Letter): void {
    if (this.write(key, text)) this.unkept.delete(key);
    else this.unkept.add(key);
  }

  private dropText(key: string): void {
    localStorage.removeItem(key);
    this.unkept.delete(key);
  }

  /** False if the browser's room is full. */
  private write(key: string, value: unknown): boolean {
    if (this.isClosed) return true;
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }

  private key(what: string): string {
    return keyOf(this.swarm, this.name, what);
  }

  /** With its time, because after a power cut another post can have the number. */
  private draftKey(on: Mark | null): string {
    return this.key(on ? `draft/${on.item}/${on.posted_at}` : 'draft/new');
  }

  private openedKey(source: Source): string {
    return this.key(`opened/${source.type}/${'name' in source ? source.name : ''}`);
  }
}

/** Two tabs have written at the same moment. The words are those of the later text, but only the tab
 * that sends a file up knows its hash, and the size that goes with it. */
export const joinedWith = (earlier: Text, later: Text): Text => ({
  ...later,
  files: later.files.map((file) => {
    const known = earlier.files.find((other) => other.name === file.name && other.file !== '');
    return file.file === '' && known ? known : file;
  }),
});

/** Rises also if the clock is set back, or the tabs would not know which text is the last. */
export const laterThan = (before: number) => Math.max(Date.now(), before + 1);

const isNotIn =
  (files: readonly DraftFile[]) =>
  ({ file, name }: DraftFile): boolean =>
    files.every((other) => other.file !== file || other.name !== name);

const joined = (one: string[], other: string[] = []) => [...new Set([...one, ...other])];

type Fields = Record<string, unknown>;

export const wholeText = (text: Fields): Fields => wholeFiles({ ...NOTHING, ...text });

function wholeFiles(text: Fields): Fields {
  const { files } = text;
  if (!Array.isArray(files)) return text;
  // Another page may know other kinds and remarks, and for one of them no text is given up.
  const whole = (file: Fields) => ({
    ...file,
    kind: isFileKind(file.kind) ? file.kind : null,
    remarks: Array.isArray(file.remarks) ? file.remarks.filter(isRemark) : [],
  });
  return { ...text, files: files.map(whole) };
}

function wholeLetter(letter: Fields): Fields {
  const { call } = letter;
  if (!isObject(call)) return letter;
  const whole = { ...(call.type === 'post' ? POST : COMMENT), ...call };
  return { ...LETTER, written: letter.at, ...letter, call: wholeFiles(whole) };
}

const textIn = (kept: string | null) => parse(kept, isText, wholeText);

const read = <T>(key: string, check: Check<T>, whole?: (value: Fields) => Fields) =>
  parse(localStorage.getItem(key), check, whole);

export function parse<T>(
  text: string | null,
  check: Check<T>,
  whole: (value: Fields) => Fields = (value) => value,
): T | null {
  try {
    const kept: unknown = JSON.parse(text ?? 'null');
    const value = isObject(kept) && !Array.isArray(kept) ? whole(kept) : kept;
    return check(value) ? value : null;
  } catch {
    return null;
  }
}
