import { SvelteMap } from 'svelte/reactivity';
import { addressOf } from '../files/shown';
import { ANYWHERE, hasAnywhere, isSame, type Remembered, swarms } from '../remembered';
import { type Begun, begun, type Found, isIn, placed } from './begun';
import type { Placeless } from './board';
import { hold } from './connection';
import { isEmpty, NOTHING, type Text } from './kept';
import type { Moving } from './uploads.svelte';
import { LiveDraft, type Shelf } from './writing.svelte';

/** Keeps the New post that belongs to no swarm yet. Its key stays the same whatever place she chooses,
 * so all tabs know it for the same one. */
export class Anywhere implements Shelf, Moving {
  /** Changes in one step with the topics. */
  place = $state.raw<Begun['place']>(null);
  private id: string = crypto.randomUUID();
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
      Object.assign(this, { owner, homes });
      return null;
    }
    return this.goTo(found);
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

  /** Whether signing out of everything would lose one. */
  get isBegun(): boolean {
    return hasAnywhere() || this.all().length > 0;
  }

  /** The files, in every text of hers, that only the servers of these swarms have. `bare`: those on view
   * that this page has no bytes of. Of another text it never has any. */
  onlyIn(leaving: readonly string[], bare: readonly string[]): string[] {
    const files = this.all().flatMap(({ id, text, homes }) =>
      text.files
        .filter(({ name }) => id !== this.id || bare.includes(name))
        .filter(({ file }) => {
          const known = hereOf(homes, file);
          return known.length > 0 && known.every((home) => leaving.includes(home));
        }),
    );
    const names = files.map(({ name }) => name);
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
    const homes = found?.homes ?? this.homes;
    const others = (homes[file] ?? []).filter((home) => home !== swarm);
    this.homes = { ...homes, [file]: [...others, swarm] };
    if (found) this.write({ ...found, homes: this.homes });
  }

  private get lock(): string {
    return `up/${ANYWHERE}${this.id}`;
  }

  private release(): void {
    this.letGo?.();
    this.letGo = null;
  }

  private all(): Found[] {
    const own = [...this.unkept.values()].filter(({ owner }) => isIn(owner)).map(placed);
    return [...own, ...begun().filter(({ id }) => !this.unkept.has(id))];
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

  get place(): string | null {
    return this.anywhere.place?.swarm ?? null;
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
