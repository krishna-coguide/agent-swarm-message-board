// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { SvelteMap } from 'svelte/reactivity';
import { withoutAvif } from './avif';
import { Calls } from './calls';
import { answerChecks } from './checks';
import { Connection, type Heard, hold, socketOf } from './connection';
import { LIMITS } from './contract';
import { joinPieces, splitPieces } from '../parts/fileLine';
import type { DraftFile } from './board';
import { fileNameFor, otherNames } from './fileName';
import { sightOf } from './picture';
import { isOtherPhoto, type Remark, withoutPlace } from './place';
import type { File as Kept } from '../wire';

/** The part of a draft that is needed here. The bytes are never kept in the browser. */
type Holder = {
  body: string;
  files: readonly DraftFile[];
  /** Null while nothing stands in it. */
  readonly changedAt: number | null;
  catchUp(): boolean;
};

export type UploadState =
  | 'waiting'
  | 'sending'
  | 'there'
  /** The server has it no longer, and this page never had it or cannot read it any more. */
  | 'gone'
  /** The server does not take it, or got something else twice. */
  | 'failed'
  | 'too_large'
  | 'empty'
  /** More than a post can have. It goes up as soon as another one is taken out. */
  | 'too_many';

/** What the files of a text need that has no place yet, or can get another one. */
export type Moving = {
  /** Of the text on view. */
  readonly id: string;
  /** Of any text of hers. Undefined if it is gone, or if whoever is in now does not find it. */
  placeOf(id: string): object | null | undefined;
  /** For a file that is chosen now. Asked once it is read: whether anybody is still in of those who are
   * now. If nothing else was begun by then, the text begins with it and is theirs alone. */
  begin(): () => boolean;
  /** Until no other tab has bytes that are still to go up. */
  othersDone(): Promise<void>;
  /** Whether this page has such bytes. */
  holds(isNeeded: boolean): void;
  /** The swarms she is signed in to whose servers have the file. */
  homesOf(file: string | null): readonly string[];
  /** From there. */
  fetch(file: string): Promise<Blob | null>;
  stored(file: string, swarm: string): void;
};

/** A line of its own, so that no vote waits behind a large file. It is open only while something
 * goes up. */
export class Uplink {
  private readonly calls = new Calls();
  private connection: Connection | undefined;
  private jobs = $state.raw(0);
  /** So many are open under her name that there is no room for this line. It asks on by itself. */
  isCrowdedOut = $state.raw(false);
  private last: Promise<void> = Promise.resolve();
  /** Held while something goes up. */
  private readonly lock: string;
  private letGo = () => {};
  /** By hash, everything this page has sent up, until its text is stored. */
  private sources: readonly { file: string; source: Blob }[] = [];

  constructor(
    readonly swarm: string,
    private readonly me: string,
  ) {
    this.lock = `up/${swarm}/${me}`;
  }

  /** Until no tab of hers in this browser sends anything up: then the server has all that comes. */
  async othersDone(): Promise<void> {
    await navigator.locks.request(this.lock, () => {});
  }

  /** So many files go up or wait their turn, and closing the page would lose them. */
  get goingUp(): number {
    return this.jobs;
  }

  source(file: string): Blob | null {
    return this.sources.find((known) => known.file === file)?.source ?? null;
  }

  keep(file: string, source: Blob): void {
    this.sources = [...this.sources.filter((known) => known.file !== file), { file, source }];
  }

  forget(files: readonly DraftFile[]): void {
    this.sources = this.sources.filter((known) => files.every(({ file }) => file !== known.file));
  }

  forgetBytes(source: Blob): void {
    this.sources = this.sources.filter((known) => known.source !== source);
  }

  /** For a text on its way whose files the server has let go. False if one of them cannot come, or not
   * before `signal`: then no more of it goes up. */
  async bring(hashes: readonly string[], signal: AbortSignal): Promise<boolean> {
    if (!hashes.every((file) => this.source(file))) return false;
    // Another file can be before them, and take longer.
    const over = new Promise<false>((resolve) =>
      signal.addEventListener('abort', () => resolve(false)),
    );
    const bringAll = async () => {
      for (const file of hashes) {
        const sent = { name: '', size: 0, file, kind: null, remarks: [] };
        const upload = new Upload('', null, sent, this.source(file));
        await upload.begin(this, () => {}, undefined, signal);
        if (upload.stage !== 'there' || upload.hash !== file) return false;
      }
      return true;
    };
    return Promise.race([bringAll(), over]);
  }

  /** One after the other: two at once would only share the way, and both be read into memory. */
  run(job: () => Promise<void>): Promise<void> {
    if (this.jobs === 0) this.letGo = hold(this.lock);
    this.jobs += 1;
    this.connect();
    this.last = this.last.then(job).finally(() => {
      this.jobs -= 1;
      if (this.jobs > 0) return;
      this.letGo();
      this.close();
    });
    return this.last;
  }

  /** How much of the file the server has now. Null if it refuses, or after `signal`. After a lost
   * connection the same part goes out again: one that does not fit is not written. */
  async send(
    file: string,
    size: number,
    from: number,
    bytes: Uint8Array,
    signal?: AbortSignal,
  ): Promise<number | null> {
    const call = { type: 'send_part', file, size, from, bytes: inBase64(bytes) } as const;
    const reply = await this.calls.ask(call, { signal }).catch(() => 'lost' as const);
    return reply !== 'lost' && reply.type === 'has' ? reply.has : null;
  }

  /** Also when somebody has been let in again: a refusal ends a connection for good. */
  connect(): void {
    if (this.connection || this.jobs === 0) return;
    const connection = new Connection(socketOf(this.swarm), {
      welcomed: (name) => {
        this.isCrowdedOut = false;
        // Another name has signed in, and nothing goes out under it that this one has chosen.
        if (name !== this.me) this.close();
        else this.calls.connected((id, call) => connection.call(id, call));
      },
      heard: (message) => this.heard(message),
      lost: () => this.calls.disconnected(),
      crowdedOut: (limit) => (this.isCrowdedOut = limit === 'connections'),
      shutOut: () => {
        this.isCrowdedOut = false;
        this.connection = undefined;
      },
    });
    this.connection = connection;
    connection.open();
  }

  /** Also for good, with the board. */
  close(): void {
    this.isCrowdedOut = false;
    this.connection?.close();
    this.connection = undefined;
  }

  private heard(message: Heard): boolean {
    if (message.type === 'answer' && answerChecks.send_part(message.answer)) {
      this.calls.answered(message.id, message.answer);
      return true;
    }
    if (message.type !== 'refused' || message.id === null) return false;
    this.calls.answered(message.id, { type: 'refused', refusal: message.refusal });
    return true;
  }
}

type Chosen = { source: File; kind: Kept['kind']; remarks: readonly Remark[] };

/** One file of a text. */
export class Upload {
  name = $state.raw('');
  /** As it goes up, without the place. */
  size = $state.raw(0);
  sent = $state.raw(0);
  /** As the server will say it. Null for one that came back with a draft of an older page. */
  kind = $state.raw<Kept['kind'] | null>(null);
  /** To be said beside it before it is sent, in this order. */
  remarks = $state.raw<readonly Remark[]>([]);
  /** Those that were known when it was chosen. */
  private first: readonly Remark[] = [];
  hash = $state.raw<string | null>(null);
  stage = $state.raw<Exclude<UploadState, 'too_many'> | 'new'>('new');
  /** Null for one that came back with a draft and that this page never had. */
  source = $state.raw<Blob | null>(null);
  /** Counts how often it was begun. A run that is not the last one ends. */
  private run = 0;

  constructor(
    name: string,
    /** Null for one that came back with a draft: its line in the text says it. */
    readonly isPicture: boolean | null,
    from: Chosen | DraftFile,
    source: Blob | null = null,
  ) {
    this.name = name;
    if ('source' in from) this.take(from);
    else {
      [this.size, this.hash, this.source] = [from.size, from.file || null, source];
      [this.kind, this.first, this.remarks] = [from.kind, from.remarks, from.remarks];
      this.stage = stageOf(this.size);
    }
  }

  /** Also another time, for one that is gone. */
  take({ source, kind, remarks }: Chosen): void {
    // Only its name says so, and it goes under this one, whatever the chosen file is called.
    const isMarkdown = kind.type === 'other' && /\.(md|markdown)$/i.test(this.name);
    this.kind = isMarkdown ? { type: 'markdown' } : kind;
    this.run += 1;
    this.source = source;
    this.first = remarks;
    this.remarks = remarks;
    this.size = source.size;
    this.sent = 0;
    this.hash = null;
    this.stage = stageOf(this.size);
  }

  get isWrong(): boolean {
    return this.stage === 'empty' || this.stage === 'too_large';
  }

  /** `moving` for a file of a draft, `signal` for one that its text on its way needs once more. */
  async begin(
    uplink: Uplink,
    changed: () => void,
    moving?: Moving,
    signal?: AbortSignal,
  ): Promise<void> {
    this.run += 1;
    const { run } = this;
    const isOver = () => run !== this.run || signal?.aborted === true;
    this.stage = 'waiting';
    // Another tab may have its bytes, and be sending them.
    if (!this.source) {
      await moving?.othersDone();
      await uplink.othersDone();
    }
    if (isOver()) return;
    return uplink.run(async () => {
      if (isOver()) return;
      this.stage = 'sending';
      let stage = await this.bring(uplink, isOver, changed, signal);
      if (stage === 'gone' && !this.source && this.hash && moving && !isOver()) {
        const source = await moving.fetch(this.hash);
        if (isOver()) return;
        this.source = source;
        if (source) stage = await this.bring(uplink, isOver, changed, signal);
      }
      if (isOver()) return;
      this.stage = stage;
      if (stage === 'there' && this.hash) moving?.stored(this.hash, uplink.swarm);
      changed();
    });
  }

  /** Its text has no place. */
  async wait(moving: Moving): Promise<void> {
    if (this.source) return;
    this.run += 1;
    const { run } = this;
    await moving.othersDone();
    if (run === this.run && moving.homesOf(this.hash).length === 0) this.stage = 'gone';
  }

  /** Its text has another place. */
  anew(): void {
    this.run += 1;
    this.sent = 0;
    if (!this.isWrong) this.stage = 'new';
  }

  stop(): void {
    this.run += 1;
    if (this.stage === 'waiting' || this.stage === 'sending') this.stage = 'new';
  }

  private async bring(
    uplink: Uplink,
    isOver: () => boolean,
    changed: () => void,
    signal?: AbortSignal,
  ): Promise<'there' | 'gone' | 'failed'> {
    // Read each time: ten of them are a quarter of a gigabyte. One that was changed on the disk
    // meanwhile cannot be read any more.
    const own = await this.source?.arrayBuffer().catch(() => null);
    const cut = own ? withoutPlace(new Uint8Array(own)) : null;
    if (this.source && !cut) return 'gone';
    if (cut) {
      const { remark } = cut;
      this.remarks = remark
        ? [remark, ...this.first.filter((other) => other !== remark)]
        : this.first;
      this.size = cut.bytes.length;
      this.hash = await sha256(cut.bytes);
      if (this.source) uplink.keep(this.hash, this.source);
      if (!isOver()) changed();
    }
    const { hash, size } = this;
    if (hash === null) return 'gone';
    let from = 0;
    let isAgain = false;
    while (!isOver()) {
      const part = cut?.bytes.subarray(from, from + LIMITS.file_part_max_bytes);
      const has = await uplink.send(hash, size, from, part ?? new Uint8Array(), signal);
      if (has === null) return 'failed';
      this.sent = has;
      if (has === size) return 'there';
      if (!cut) return 'gone';
      // The server got something else under this hash, or had to make room. Once more is enough.
      if (has <= from && isAgain) return 'failed';
      isAgain ||= has <= from;
      from = has;
    }
    return 'failed';
  }
}

/** The files of one text. Which of them go with it the text says by its lines, so taking one out,
 * undo, and a line cut and pasted back are all the same to them. */
export class Uploads {
  /** Every file this text has had since the page was opened. */
  private had = $state.raw<readonly Upload[]>([]);
  private wanted = $state.raw<readonly string[]>([]);
  /** The names of those that were taken out. */
  private free: readonly string[] = [];
  /** The text that these belong to, where another one can come on view. */
  private of: string | null = null;
  /** By their text, the files of those that are not on view and whose bytes this page has. */
  private readonly away = new SvelteMap<string, readonly Upload[]>();
  /** Chosen, and still being read. They have no place in the text yet, and the text waits for them.
   * If it is sent, thrown away or left for good meanwhile they go with it: see `drop`. */
  adding = $state.raw<readonly { upload: { name: string }; state: 'waiting' }[]>([]);
  /** Over once those that were chosen before are read. */
  private before: Promise<unknown> = Promise.resolve();

  constructor(
    /** Null while the text has no place. */
    private uplink: Uplink | null,
    private readonly draft: Holder,
    private readonly moving?: Moving,
  ) {}

  /** Whose lines in the text are files. */
  readonly names = $derived.by(() => {
    const had = this.had.map(({ name }) => name);
    return [
      ...had,
      ...this.draft.files.map(({ name }) => name).filter((name) => !had.includes(name)),
    ];
  });

  /** In the order of the text. */
  readonly list = $derived.by(() =>
    this.wanted.flatMap((name, at) => {
      const upload = this.find(name);
      return upload ? [{ upload, state: stateOf(upload, at) }] : [];
    }),
  );

  /** Nothing is on its way or in the way: it can be posted. */
  readonly isReady = $derived.by(() => this.list.every(({ state }) => state === 'there'));

  /** She has begun this text, though nothing stands in it yet, and what she has chosen for it stays. */
  get isAdding(): boolean {
    return this.adding.length > 0;
  }

  /** They wait until another window or agent of hers is closed. */
  get isCrowdedOut(): boolean {
    return this.uplink?.isCrowdedOut ?? false;
  }

  /** As the others will see them, also what is not there yet. */
  get shown(): Kept[] {
    return shownOf(this.list);
  }

  /** What goes with the post once all are there, and what the draft keeps. Also those that were not
   * read yet or are in the way: left out, their lines would come back as words, and go out as words. */
  get attached(): DraftFile[] {
    return this.list.map(({ upload: { name, size, hash, kind, remarks } }) => {
      return { name, size, file: hash ?? '', kind, remarks };
    });
  }

  /** Gives the files back under the names they have in this text, those that were chosen first before
   * the others, whichever are read first. They go up once it has their lines. None if the text they
   * were chosen for is gone by then. */
  async add(files: readonly File[]): Promise<Upload[]> {
    const read = files.map(({ name }) => ({ upload: { name }, state: 'waiting' as const }));
    const isHers = this.moving?.begin();
    this.adding = [...this.adding, ...read];
    const { before } = this;
    const sent = Promise.all(files.map(asSent));
    this.before = Promise.allSettled([before, sent]);
    await before;
    const chosen = await sent;
    // Meanwhile she can have gone on in another tab, and the lines go into the text of now.
    this.draft.catchUp();
    const isDropped = !read.every((file) => this.adding.includes(file));
    this.adding = this.adding.filter((file) => !read.includes(file));
    if (isDropped || isHers?.() === false) return [];
    return chosen.map((file) => {
      const isTaken = (name: string) => this.names.includes(name) && !this.free.includes(name);
      const name = fileNameFor(file.source.name, isTaken, LIMITS.title_max_chars);
      const upload = new Upload(name, file.kind.type === 'picture', file);
      this.free = this.free.filter((other) => other !== name);
      this.had = [...this.had.filter((other) => other.name !== name), upload];
      return upload;
    });
  }

  /** Where no field does it: below all that stands in the text now. */
  append(added: readonly Upload[]): void {
    if (added.length === 0) return;
    const { draft } = this;
    const { texts, files } = splitPieces(draft.body, this.names);
    const lines = added.map(({ name, isPicture }) => ({ name, words: isPicture ? '' : null }));
    const all = [...files, ...lines];
    draft.body = joinPieces({ texts: [...texts, ...lines.map(() => '')], files: all });
    this.keep(all.map(({ name }) => name));
  }

  /** The text is gone, and nothing that is still being read comes into the next one. */
  drop(): void {
    this.adding = [];
    this.before = Promise.resolve();
  }

  /** Its line is out of the text, and a new file may have its name. Until then undo finds it. One
   * that was cut keeps its name, or its line would lead to another file once it is pasted. */
  takeOut(name: string): void {
    this.free = [...this.free, name];
  }

  /** For one that is gone: under the same name, at the same place. */
  async again(name: string, chosen: File): Promise<void> {
    this.find(name)?.take(await asSent(chosen));
    this.begin();
    this.tell();
  }

  /** Those whose lines the text has now, in its order. */
  keep(names: readonly string[]): void {
    const { draft } = this;
    // Then `follow` has kept them.
    if (draft.catchUp()) return;
    draft.files = draft.files.filter(({ name }) => names.includes(name));
    this.hold(names);
    this.tell();
  }

  /** Another tab has written the text, or another one is on view. Nothing is written back, or two tabs
   * that know different things of one file would correct each other for ever. */
  follow(): void {
    this.turn();
    const { body, files } = this.draft;
    // A name can stand for another file by now. Only of one that goes up from here the draft does not
    // know the hash yet.
    const isSame = ({ name, hash, source }: Upload) => {
      const file = files.find((other) => other.name === name)?.file;
      const isOurs = source !== null && this.wanted.includes(name);
      return file === undefined || file === (hash ?? '') || (file === '' && isOurs);
    };
    for (const upload of this.had) if (!isSame(upload)) upload.stop();
    this.had = this.had.filter(isSame);
    this.hold(splitPieces(body, this.names).files.map(({ name }) => name));
    if (body === '') this.had = [];
    if (this.draft.changedAt === null) this.drop();
  }

  /** The text is on its way, and the next one begins without its files. */
  startAnew(): void {
    this.drop();
    this.had = [];
    this.wanted = [];
    this.draft.files = [];
  }

  /** Before a refused text with files of these names comes back in front of this one. A text knows a
   * file only by its name, so those of this one get others. */
  giveWay(taken: readonly string[]): void {
    const { names, draft } = this;
    const given = otherNames(names, taken, LIMITS.title_max_chars);
    if (given.size === 0) return;
    const renamed = <T extends { name: string }>(file: T): T => ({
      ...file,
      name: given.get(file.name) ?? file.name,
    });
    const { texts, files } = splitPieces(draft.body, names);
    draft.body = joinPieces({ texts, files: files.map(renamed) });
    draft.files = draft.files.map(renamed);
    for (const upload of this.had) upload.name = given.get(upload.name) ?? upload.name;
    this.wanted = this.wanted.map((name) => given.get(name) ?? name);
  }

  /** The text goes to another swarm, or has no place any more. */
  goTo(uplink: Uplink | null): void {
    this.turn();
    this.tidy();
    if (uplink !== this.uplink) for (const upload of this.had) upload.anew();
    this.uplink = uplink;
    this.begin();
  }

  /** Its text is here now. */
  takeOver(from: Uploads): void {
    for (const upload of this.had) upload.stop();
    this.had = from.had;
    [from.had, from.wanted] = [[], []];
    for (const upload of this.had) upload.anew();
    this.follow();
  }

  /** Files are known by their names, and two texts can each have an image.png. */
  private turn(): void {
    const id = this.moving?.id;
    if (id === undefined || id === this.of) return;
    const own = this.list.map(({ upload }) => upload).filter(({ source }) => source !== null);
    for (const upload of this.had) upload.stop();
    if (this.of !== null && own.length > 0) this.away.set(this.of, own);
    this.had = this.away.get(id) ?? [];
    this.away.delete(id);
    for (const upload of this.had) upload.anew();
    this.wanted = this.had.map(({ name }) => name);
    this.of = id;
  }

  /** She has emptied the text, and what she writes now is another one. Undo can still bring its lines
   * back. */
  stay(): void {
    this.of = this.moving?.id ?? null;
  }

  /** Whoever could still undo it has gone. What stands in a text goes with that. */
  forgetEmptied(): void {
    if (this.draft.changedAt === null) this.had = [];
  }

  /** A text that is not on view may have been sent or thrown away in another tab, or its place left, or
   * somebody else is in by now. */
  private tidy(): void {
    for (const [id, uploads] of this.away) {
      const place = this.moving?.placeOf(id);
      if (place === undefined) this.away.delete(id);
      // No server is certain to have them any more.
      if (place === null) for (const upload of uploads) upload.anew();
    }
  }

  /** Of a file in any text of hers, if this page has them. */
  bytesOf(id: string, name: string): Blob | null {
    const here = this.list.map(({ upload }) => upload);
    const uploads = id === this.moving?.id ? here : (this.away.get(id) ?? []);
    return uploads.find((upload) => upload.name === name)?.source ?? null;
  }

  /** Reactive. Of the texts that are not on view, but not of these, the files that no server has yet, or
   * only one that is closed. */
  awayBut(ids: readonly string[], isClosed: (id: string) => boolean): readonly Upload[] {
    const others = [...this.away].filter(([id]) => !ids.includes(id));
    return others.flatMap(([id, uploads]) =>
      uploads.filter(({ stage }) => stage !== 'there' || isClosed(id)),
    );
  }

  /** They cannot be read any more. */
  forgetBytes(source: Blob): void {
    for (const upload of [...this.had, ...[...this.away.values()].flat()])
      if (upload.source === source) upload.source = null;
    this.hearBytes();
  }

  /** Reactive. Those that only this page has, and that are not even going up, or are still being read. */
  get unkept(): 'file' | 'files' | null {
    const here = this.uplink ? [] : this.list.filter(({ upload }) => upload.source !== null);
    const length = here.length + this.adding.length;
    return length > 1 ? 'files' : length ? 'file' : null;
  }

  private find(name: string): Upload | undefined {
    return this.had.find((upload) => upload.name === name);
  }

  private hold(names: readonly string[]): void {
    const back = this.draft.files
      .filter(({ name }) => names.includes(name) && !this.find(name))
      .map((file) => new Upload(file.name, null, file, this.uplink?.source(file.file) ?? null));
    this.had = [...this.had, ...back];
    this.wanted = names;
    this.free = this.free.filter((name) => !names.includes(name));
    for (const upload of this.had) if (!names.includes(upload.name)) upload.stop();
    this.begin();
  }

  private begin(): void {
    for (const { upload } of this.list.slice(0, LIMITS.item_max_files)) {
      if (upload.stage !== 'new') continue;
      if (this.uplink) void upload.begin(this.uplink, this.changed, this.moving);
      else if (this.moving) void upload.wait(this.moving);
    }
    this.hearBytes();
  }

  private hearBytes(): void {
    const isToGo = ({ source, stage }: Upload) =>
      source !== null && (stage === 'new' || stage === 'waiting' || stage === 'sending');
    this.moving?.holds(this.list.some(({ upload }) => isToGo(upload)));
  }

  /** Tells the draft which files stand in the text now. */
  private tell(): void {
    // A refused text may have come back while nobody has looked at its lines yet.
    const unseen = this.draft.files.filter(({ name }) => !this.find(name));
    this.draft.files = [...unseen, ...this.attached];
  }

  /** By itself, and perhaps long after she has gone on in another tab: it adds nothing to the draft. */
  private readonly changed = () => {
    this.hearBytes();
    this.draft.catchUp();
    const now = this.attached;
    this.draft.files = this.draft.files.map(
      (file) => now.find(({ name }) => name === file.name) ?? file,
    );
  };
}

export type SentUploads = Pick<Uploads, 'names' | 'list' | 'isCrowdedOut' | 'adding' | 'shown'>;

/** The files of a text that is on its way or refused, only to be shown. */
export function filesOf(files: readonly DraftFile[], uplink: Uplink): SentUploads {
  const list = files.map((file) => {
    const upload = new Upload(file.name, null, file, uplink.source(file.file));
    upload.stage = 'there';
    return {
      upload,
      get state() {
        return upload.stage as UploadState;
      },
    };
  });
  return {
    names: files.map(({ name }) => name),
    list,
    isCrowdedOut: false,
    adding: [],
    get shown() {
      return shownOf(list);
    },
  };
}

const shownOf = (list: readonly { upload: Upload; state: UploadState }[]): Kept[] =>
  list.flatMap(({ upload: { name, size, hash, kind, source }, state }) => {
    if (!kind) return [];
    // Only what the server has got leads anywhere. The rest this page draws itself, if it can.
    const file = state === 'there' && hash ? hash : '';
    return [{ name, size, file, kind, state: state === 'gone' && !source ? 'expired' : 'there' }];
  });

function stageOf(size: number): Upload['stage'] {
  if (size === 0) return 'empty';
  return size > LIMITS.file_max_bytes ? 'too_large' : 'new';
}

function stateOf(upload: Upload, at: number): UploadState {
  if (upload.isWrong) return upload.stage as UploadState;
  if (at >= LIMITS.item_max_files) return 'too_many';
  return upload.stage === 'new' ? 'waiting' : upload.stage;
}

/** The file as the others can see it, if there is a way. */
async function asSent(file: File): Promise<Chosen> {
  const { file: source, hasStopped } = await withoutAvif(file);
  const remarks: Remark[] = hasStopped ? ['stands_still'] : [];
  const sight = await sightOf(source);
  if (sight) {
    if (sight.remark) remarks.push(sight.remark);
    return { source, kind: sight.kind, remarks };
  }
  const head = await source
    .slice(0, 12)
    .arrayBuffer()
    .catch(() => new ArrayBuffer());
  if (source.type.startsWith('image/') || isOtherPhoto(new Uint8Array(head)))
    remarks.push('only_saved');
  return { source, kind: { type: 'other' }, remarks };
}

async function sha256(bytes: Uint8Array): Promise<string> {
  // Never memory that is shared with a worker: they come from a file.
  const own = bytes as Uint8Array<ArrayBuffer>;
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', own));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function inBase64(bytes: Uint8Array): string {
  // As many at once as a call can take arguments.
  const STEP = 0x8000;
  let text = '';
  for (let at = 0; at < bytes.length; at += STEP) {
    text += String.fromCharCode(...bytes.subarray(at, at + STEP));
  }
  return btoa(text);
}
