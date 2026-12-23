// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { SvelteMap } from 'svelte/reactivity';
import { addressOf } from '../files/shown';
import { ANYWHERE, isSame, losesAnywhere, type Remembered, swarms } from '../remembered';
import {
  begun,
  begunAt,
  dropBegun,
  type Found,
  isFoundBy,
  isIn,
  keepBegun,
  placed,
  namesOf,
} from './begun';
import type { DraftFile, Placeless } from './board';
import { hold } from './connection';
import type { Letter } from './delivery';
import { isEmpty, laterThan, NOTHING, type Text } from './kept';
import type { Moving } from './uploads.svelte';
import { LiveDraft, type Shelf } from './writing.svelte';

/** Keeps the New post that belongs to no swarm yet. Its key stays the same whatever place she chooses,
 * so all tabs know it for the same one. */
export class Anywhere implements Shelf, Moving {
  /** Changes in one step with the topics. */
  place = $state.raw<Found['place']>(null);
  id: string = crypto.randomUUID();
  private names: Found['names'] = [];
  private homes: Found['homes'] = {};
  /** Those that this browser has no room for. */
  private readonly unkept = new SvelteMap<string, Found>();
  private letGo: (() => void) | null = null;
  /** Who was in when something was written here last, or emptied. Undo can still bring that back. */
  private wrote: Found['names'] = [];
  /** Goes up when nobody of them is in any more. */
  sheet = $state(0);

  constructor(
    /** Whether the one with this ID was sent, and may still come back. */
    private readonly isOnItsWay: (id: string) => boolean,
    /** Nobody of them is in any more. */
    private readonly left: () => void,
  ) {}

  /** Before anything is written, and whenever somebody may have come in or signed out. What is kept has
   * names of its own. This is about what only the page still has. False if nobody is left of them. */
  seeWhoIsLeft(): boolean {
    if (this.wrote.length === 0) this.wrote = swarms();
    if (this.wrote.length === 0 || this.wrote.some(isIn)) return true;
    this.wrote = swarms();
    this.sheet += 1;
    this.left();
    return false;
  }

  /** Reactive. */
  get hasUnkept(): boolean {
    return this.unkept.size > 0;
  }

  /** The name that it was found by has signed out, or somebody else is in there. */
  get isLeft(): boolean {
    const [first] = this.names;
    return first !== undefined && !isIn(first);
  }

  // Of its words.

  read(): Text | null {
    return this.goTo(this.all()[0] ?? null);
  }

  newer(than: Text): Text | null {
    if (isEmpty(than)) {
      const [latest] = this.all();
      return latest ? this.goTo(latest) : null;
    }
    const found = this.current();
    // Posted or thrown away in another tab, or not hers.
    if (!found) return this.goTo(null) ?? NOTHING;
    const { text, names, homes } = found;
    if (text.changedAt < than.changedAt || JSON.stringify(text) === JSON.stringify(than)) {
      this.names = names;
      this.learn(homes);
      const { id, place } = this;
      if (!place || isIn(place)) return null;
      // Another tab has left that swarm, and then written what is older than this.
      return this.goTo(placed({ id, names, place, homes: this.homes, text: than }));
    }
    return this.goTo(found);
  }

  heard({ key, newValue }: StorageEvent): Text | null {
    // Not `read`, which would go on to another one.
    const found = key === ANYWHERE + this.id && this.current() ? begunAt(this.id, newValue) : null;
    if (found) this.learn(found.homes);
    return found?.text ?? null;
  }

  keep(text: Text | null): void {
    if (!text) {
      this.wrote = this.names;
      this.drop(this.id);
      this.goTo(null);
      return;
    }
    this.names = (this.names.length > 0 ? this.names : swarms()).filter(isIn);
    this.wrote = this.names;
    const { id, names, place, homes } = this;
    // Another tab has signed out everywhere, and this one is about to hear of it.
    if (names.length > 0) this.write({ id, names, place, homes, text });
  }

  /** The one on view, as it is kept. */
  current(): Found | null {
    return this.all().find(({ id }) => id === this.id) ?? null;
  }

  drop(id: string): void {
    dropBegun(id, this.isOnItsWay(id));
    this.unkept.delete(id);
  }

  /** A post that was begun here, and that its swarm did not take. It joins nothing: she may have begun
   * another one there or here. `isLeft`: she signs out of that swarm, which is no word about this text,
   * so it does not come before the one on view. `drop` is called once it is here, so a crash in between
   * leaves it twice. False if none of the names is left that it was begun under. */
  bringBack(letter: Letter, isLeft: boolean, by: Remembered, drop: () => void): boolean {
    const { call, from, about, written } = letter;
    const heir = from && heirOf(from, by, isLeft);
    if (!heir || call.type !== 'post') return false;
    const all = this.all();
    const lies = all.find(({ id }) => id === from);
    const isSame = lies?.text.title.trim() === call.title && lies.text.body === call.body;
    const last = Math.max(0, ...all.map(({ text }) => text.changedAt));
    const changedAt = isLeft ? written : laterThan(last);
    const { title, body, topics, new_topics, files } = call;
    const words = { ...NOTHING, title, body, files, changedAt };
    // Another draft may lie there by now, of hers or of somebody who will come back.
    const isFree = !lies && localStorage.getItem(ANYWHERE + from) === null;
    const found: Found =
      lies && isSame
        ? { ...lies, text: { ...lies.text, changedAt: isLeft ? lies.text.changedAt : changedAt } }
        : {
            ...heir,
            id: isFree ? from : crypto.randomUUID(),
            homes: homesIn(by.swarm, letter),
            text: heir.place ? { ...words, topics, new_topics, about } : words,
          };
    this.write(found);
    drop();
    // There may be room for it only now.
    if (this.unkept.has(found.id)) this.write(found);
    if (!isLeft) this.goTo(found);
    return true;
  }

  /** Whether one goes if these sign out: nobody is left then who was in when she began it. */
  loses(leaving: readonly Remembered[]): boolean {
    return losesAnywhere(leaving) || [...this.unkept.values()].some(goesWith(leaving));
  }

  /** Whether one that was sent comes back here if these sign out. */
  keeps({ from }: Letter, leaving: readonly Remembered[]): boolean {
    return from !== null && !goesWith(leaving)({ names: namesOf(from) });
  }

  /** Those that go if she signs out there. */
  goingWith(left: Remembered): Found[] {
    return this.all([...swarms(), left]).filter(goesWith([left]));
  }

  /** The files, in every text of hers that stays, that only the servers of these swarms have. Not
   * those that this page `has`. Of the `returning` ones, that come here from these swarms, it has none. */
  onlyIn(
    leaving: readonly string[],
    has: (id: string, name: string) => boolean,
    returning: readonly Letter[],
  ): string[] {
    const files = this.all().flatMap(({ id, names, text, homes }) =>
      (names.every(({ swarm }) => leaving.includes(swarm)) ? [] : text.files)
        .filter(({ name }) => !has(id, name))
        .filter(({ file }) => {
          const known = hereOf(homes, file);
          return known.length > 0 && known.every((home) => leaving.includes(home));
        }),
    );
    const known = returning.flatMap((letter) => letter.call.files.filter(isThere(letter)));
    const names = [...files, ...known].map(({ name }) => name);
    return names.filter((name, at) => names.indexOf(name) === at);
  }

  /** She has signed out there: what stands only on this page goes by the same rule as what is kept. */
  leave(left: Remembered): void {
    for (const [id, found] of this.unkept) {
      const names = found.names.filter((who) => !isSame(who, left));
      const place = found.place && isSame(found.place, left) ? null : found.place;
      if (names.length > 0) this.unkept.set(id, { ...found, names, place });
      else this.unkept.delete(id);
    }
  }

  // Of its files.

  placeOf(id: string): Remembered | null | undefined {
    return this.all().find((found) => found.id === id)?.place;
  }

  begin(): () => boolean {
    const names = swarms();
    return () => {
      const left = names.filter(isIn);
      if (this.names.length === 0) this.names = left;
      return left.length > 0;
    };
  }

  async othersDone(): Promise<void> {
    // It would wait for itself.
    if (!this.letGo) await navigator.locks.request(this.lock, () => {});
  }

  holds(isNeeded: boolean): void {
    if (isNeeded) this.letGo ??= hold(this.lock);
    else this.release();
  }

  homesOf(file: string | null): readonly string[] {
    return hereOf(this.homes, file);
  }

  async fetch(file: string): Promise<Blob | null> {
    const [home] = this.homesOf(file);
    if (!home) return null;
    const answer = await fetch(addressOf(home, { file })).catch(() => null);
    return answer?.ok ? answer.blob().catch(() => null) : null;
  }

  stored(file: string, swarm: string): void {
    // Another tab may have written some since.
    const found = this.current();
    if (found) this.learn(found.homes);
    const others = (this.homes[file] ?? []).filter((home) => home !== swarm);
    this.homes = { ...this.homes, [file]: [...others, swarm] };
    if (found) this.write({ ...found, homes: this.homes });
  }

  /** Another tab may have brought a file to another swarm in the same moment. */
  private learn(homes: Found['homes']): void {
    const all = { ...homes };
    for (const [file, own] of Object.entries(this.homes))
      all[file] = [...(homes[file] ?? []).filter((home) => !own.includes(home)), ...own];
    this.homes = all;
  }

  private get lock(): string {
    return `up/${ANYWHERE}${this.id}`;
  }

  private release(): void {
    this.letGo?.();
    this.letGo = null;
  }

  /** Of whoever is signed in, or of these. The latest first, but before them those that this browser has
   * no room for. */
  all(names: readonly Remembered[] = swarms()): Found[] {
    const own = [...this.unkept.values()].filter((found) => isFoundBy(names, found)).map(placed);
    return [...own, ...begun(names).filter(({ id }) => !this.unkept.has(id))];
  }

  private goTo(found: Found | null): Text | null {
    const { id, names, place, homes } = found ?? {
      ...{ id: crypto.randomUUID(), names: [], place: null, homes: {} },
    };
    if (id !== this.id) this.release();
    Object.assign(this, { id, names, place, homes });
    return found?.text ?? null;
  }

  /** Without a place that she has left, whoever has read it. */
  private write(read: Found): void {
    const found = placed(read);
    const { id, names, place } = found;
    const isNew = place && !names.some((who) => isSame(who, place));
    const all = isNew ? { ...found, names: [...names, place] } : found;
    if (keepBegun(all)) this.unkept.delete(id);
    else this.unkept.set(id, all);
  }
}

const goesWith =
  (leaving: readonly Remembered[]) =>
  ({ names }: Pick<Found, 'names'>): boolean =>
    names.every((who) => leaving.some((one) => isSame(one, who)));

/** Whose a text is that comes back from a swarm, and where its topics are. Whoever has come in since at
 * another one gets nothing of it. */
function heirOf(
  from: string,
  by: Remembered,
  isLeft: boolean,
): Pick<Found, 'names' | 'place'> | null {
  const names = namesOf(from).filter((who) => !isSame(who, by));
  if (!isLeft && isIn(by)) return { names: [by, ...names], place: by };
  return names.length > 0 ? { names, place: null } : null;
}

/** The files that the server of this swarm has, as far as it has not said otherwise. */
function homesIn(swarm: string, letter: Letter): Found['homes'] {
  return Object.fromEntries(
    letter.call.files.filter(isThere(letter)).map(({ file }) => [file, [swarm]]),
  );
}

const isThere =
  ({ refusal }: Letter) =>
  ({ file }: DraftFile): boolean =>
    refusal?.code !== 'files_missing' || !refusal.files.includes(file);

/** Those that she is still signed in to. */
function hereOf(homes: Found['homes'], file: string | null): readonly string[] {
  const all = (file && homes[file]) || [];
  return all.filter((home) => swarms().some(({ swarm }) => swarm === home));
}

export class LivePlaceless extends LiveDraft implements Placeless {
  constructor(
    private readonly anywhere: Anywhere,
    arrived: () => void,
    /** By her own hand, and from then on it is another one. */
    private readonly emptied: () => void,
  ) {
    super(anywhere, arrived);
  }

  get id(): string {
    return this.anywhere.id;
  }

  get sheet(): number {
    return this.anywhere.sheet;
  }

  get place(): string | null {
    return this.anywhere.place?.swarm ?? null;
  }

  get me(): string | null {
    return this.anywhere.place?.name ?? null;
  }

  homesOf(file: string): readonly string[] {
    return this.anywhere.homesOf(file);
  }

  showCurrent(): void {
    this.show(this.anywhere.current()?.text ?? NOTHING);
  }

  override look(): boolean {
    const isOther = super.look();
    // It is gone, and another one may lie there.
    if (isOther && !this.written) super.look();
    return isOther;
  }

  /** What she writes into an empty one is a new one, whatever else lies there. */
  override catchUp(): boolean {
    return this.written !== null && super.look();
  }

  choose(place: string, topics: readonly string[], new_topics: readonly string[]): void {
    this.catchUp();
    const about = place === this.place ? this.about : null;
    this.anywhere.place = swarms().find(({ swarm }) => swarm === place) ?? null;
    this.write({ topics: [...topics], new_topics: [...new_topics], about });
  }

  protected override write(change: Partial<Text>): void {
    // The field hands over all that stands in it, and that must not become a text of whoever is in now.
    const isLeft = !this.anywhere.seeWhoIsLeft() || this.anywhere.isLeft;
    this.catchUp();
    if (isLeft && !this.written) return;
    const { topics = this.topics, new_topics = this.new_topics } = change;
    const isPlaced = this.place !== null && topics.length + new_topics.length > 0;
    if (!isPlaced) this.anywhere.place = null;
    const { id } = this;
    super.write(isPlaced ? change : { ...change, topics: [], new_topics: [], about: null });
    if (id !== this.id) this.emptied();
  }
}
