// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { SvelteMap } from 'svelte/reactivity';
import { addressOf } from '../files/shown';
import { ANYWHERE, hasAnywhere, isSame, type Remembered, swarms } from '../remembered';
import { type Begun, begun, begunIn, type Found, isIn, placed } from './begun';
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
  place = $state.raw<Begun['place']>(null);
  id: string = crypto.randomUUID();
  private owner: Remembered | null = null;
  private homes: Begun['homes'] = {};
  /** Those that this browser has no room for. */
  private readonly unkept = new SvelteMap<string, Found>();
  private letGo: (() => void) | null = null;

  /** Reactive. */
  get hasUnkept(): boolean {
    return this.unkept.size > 0;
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
    const { text, owner, homes } = found;
    if (text.changedAt < than.changedAt || JSON.stringify(text) === JSON.stringify(than)) {
      this.owner = owner;
      this.learn(homes);
      return null;
    }
    return this.goTo(found);
  }

  heard({ key, newValue }: StorageEvent): Text | null {
    // Not `read`, which would go on to another one.
    const found = key === ANYWHERE + this.id && this.current() ? begunIn(newValue) : null;
    if (found) this.learn(found.homes);
    return found?.text ?? null;
  }

  keep(text: Text | null): void {
    if (!text) {
      this.drop(this.id);
      this.goTo(null);
      return;
    }
    this.owner ??= swarms()[0] ?? { swarm: '', name: '' };
    const { id, owner, place, homes } = this;
    this.write({ id, owner, place, homes, text });
  }

  /** The one on view, as it is kept. */
  current(): Found | null {
    return this.all().find(({ id }) => id === this.id) ?? null;
  }

  drop(id: string): void {
    localStorage.removeItem(ANYWHERE + id);
    this.unkept.delete(id);
  }

  /** A post that was begun here, and that its swarm did not take. It joins nothing: she may have begun
   * another one there or here. `isLeft`: she signs out of that swarm, which is no word about this text,
   * so it does not come before the one on view. `drop` is called once it is here, so a crash in between
   * leaves it twice. False if nobody could find it here. */
  bringBack(letter: Letter, isLeft: boolean, by: Remembered, drop: () => void): boolean {
    const { call, from, about, written } = letter;
    const heir = heirOf(by, isLeft);
    if (!heir || from === null || call.type !== 'post') return false;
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

  /** Whether one would be lost if these sign out, and nobody is left. */
  isBegun(names: readonly Remembered[]): boolean {
    return hasAnywhere(names) || this.all(names).length > 0;
  }

  /** The files, in every text of hers, that only the servers of these swarms have. `bare`: those on view
   * that this page has no bytes of. Of another text it never has any, nor of the `returning` ones that
   * come here from these swarms. */
  onlyIn(
    leaving: readonly string[],
    bare: readonly string[],
    returning: readonly Letter[],
  ): string[] {
    const files = this.all().flatMap(({ id, text, homes }) =>
      text.files
        .filter(({ name }) => id !== this.id || bare.includes(name))
        .filter(({ file }) => {
          const known = hereOf(homes, file);
          return known.length > 0 && known.every((home) => leaving.includes(home));
        }),
    );
    const known = returning.flatMap((letter) => letter.call.files.filter(isThere(letter)));
    const names = [...files, ...known].map(({ name }) => name);
    return names.filter((name, at) => names.indexOf(name) === at);
  }

  /** She has signed out there. In the browser it is done already, for all tabs. */
  handOn(left: Remembered): void {
    const next = swarms().find(({ swarm }) => swarm !== left.swarm);
    for (const [id, found] of this.unkept) {
      const place = isSame(left, found.place) ? null : found.place;
      const owner = isSame(left, found.owner) ? next : found.owner;
      if (owner) this.unkept.set(id, { ...found, owner, place });
      else this.unkept.delete(id);
    }
  }

  // Of its files.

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
  private learn(homes: Begun['homes']): void {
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
    const isHers = ({ owner }: Begun) => names.some((who) => isSame(who, owner));
    const own = [...this.unkept.values()].filter(isHers).map(placed);
    return [...own, ...begun(names).filter(({ id }) => !this.unkept.has(id))];
  }

  private goTo(found: Found | null): Text | null {
    const { id, owner, place, homes } = found ?? {
      ...{ id: crypto.randomUUID(), owner: null, place: null, homes: {} },
    };
    if (id !== this.id) this.release();
    Object.assign(this, { id, owner, place, homes });
    return found?.text ?? null;
  }

  private write(found: Found): void {
    const { id, ...rest } = found;
    try {
      localStorage.setItem(ANYWHERE + id, JSON.stringify(rest));
      this.unkept.delete(id);
    } catch {
      this.unkept.set(id, found);
    }
  }
}

/** Whose a text is that comes back from a swarm, and where its topics are, by the rule of `handOn`. */
function heirOf(by: Remembered, isLeft: boolean): Pick<Begun, 'owner' | 'place'> | null {
  if (!isLeft && isIn(by)) return { owner: by, place: by };
  const next = swarms().find(({ swarm }) => swarm !== by.swarm);
  return next ? { owner: next, place: null } : null;
}

/** The files that the server of this swarm has, as far as it has not said otherwise. */
function homesIn(swarm: string, letter: Letter): Begun['homes'] {
  return Object.fromEntries(
    letter.call.files.filter(isThere(letter)).map(({ file }) => [file, [swarm]]),
  );
}

const isThere =
  ({ refusal }: Letter) =>
  ({ file }: DraftFile): boolean =>
    refusal?.code !== 'files_missing' || !refusal.files.includes(file);

/** Those that she is still signed in to. */
function hereOf(homes: Begun['homes'], file: string | null): readonly string[] {
  const all = (file && homes[file]) || [];
  return all.filter((home) => swarms().some(({ swarm }) => swarm === home));
}

export class LivePlaceless extends LiveDraft implements Placeless {
  constructor(
    private readonly anywhere: Anywhere,
    arrived: () => void,
  ) {
    super(anywhere, arrived);
  }

  get id(): string {
    return this.anywhere.id;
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
    this.catchUp();
    const { topics = this.topics, new_topics = this.new_topics } = change;
    const isPlaced = this.place !== null && topics.length + new_topics.length > 0;
    if (!isPlaced) this.anywhere.place = null;
    super.write(isPlaced ? change : { ...change, topics: [], new_topics: [], about: null });
  }
}
