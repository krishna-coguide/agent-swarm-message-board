// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Named } from './named';

/** A post and its swarm, because two swarms give out the same numbers. */
export type Placed<T> = { readonly swarm: string; readonly post: T };

/** What one swarm has brought to the list of all of them. */
export type Part<T> = {
  readonly swarm: string;
  /** The newest first, and without a gap down to the last one. Null until the first answer. */
  readonly loaded: readonly T[] | null;
  readonly hasMore: boolean;
  /** More is new than was loaded: above `loaded` posts are missing. */
  readonly isMany: boolean;
  /** Nobody waits for a swarm that is out of reach or late. */
  readonly isAwaited: boolean;
  /** Loads older ones. */
  more(): void;
  /** Loads the newest ones instead of what it has. */
  startAnew(): void;
};

export type Merged<T> = {
  /** Null until all that are waited for have answered. */
  shown: readonly Placed<T>[] | null;
  /** Those that belong between or above the ones that are shown. */
  waiting: readonly Placed<T>[];
  /** Whether `more` can bring something now. */
  hasMore: boolean;
};

/** Puts the posts of several swarms into one list, the newest first, in which nothing moves that
 * somebody may be reading. */
export class Merger<T extends Named> {
  private wantsMore = false;
  /** What is shown stays until all that begin anew are there. */
  private isComingAnew = false;
  /** The end of the swarm that was asked for more, so that it is not asked twice. */
  private askedAt = '';
  /** By their keys, those that were on view since the list began at the top. A swarm can leave the
   * page for a moment, and what she has seen of it is not new when it is back. */
  private readonly seen = new Set<string>();

  constructor(
    private readonly list: Merged<T>,
    private readonly parts: () => readonly Part<T>[],
    private readonly isOurs: (placed: Placed<T>) => boolean,
    /** At most so many come at once. To draw all that a dozen swarms have brought holds the page for
     * seconds. */
    private readonly page: number,
  ) {}

  /** The swarms without whose answer it does not go on. */
  awaited(): string[] {
    const parts = this.parts();
    if (this.list.shown && !this.isComingAnew) {
      return this.wantsMore ? parts.filter((part) => part === firstToEnd(parts)).map(nameOf) : [];
    }
    return parts.filter(isMissing).map(nameOf);
  }

  /** After any part has changed, come or gone. */
  changed(): void {
    const parts = this.parts();
    const shown = this.list.shown ?? [];
    const isShown = new Set(shown.map(keyOf));
    const isBack = (key: string) => this.seen.has(key) && !isShown.has(key);
    const back = loadedOf(parts).filter((placed) => isBack(keyOf(placed)));
    const kept = kindsOf(inOrder([...shown, ...back]), parts);
    const ours = kept.above.filter(this.isOurs);
    this.list.shown =
      kept.shown.length > 0 ? inOrder([...kept.shown, ...ours]) : goOn([], parts, this.page);
    this.list.waiting = kept.above.filter((placed) => !this.isOurs(placed));
    this.goAhead(parts);
  }

  /** Whether a post of this swarm waits no more. Older ones than are loaded never do, and newer ones
   * always. Null before the first answer. */
  isLetIn(swarm: string): ((item: number) => boolean) | null {
    const parts = this.parts();
    const loaded = parts.find((part) => part.swarm === swarm)?.loaded;
    if (!this.list.shown || !loaded) return null;
    const above = kindsOf(this.list.shown, parts).above.filter((placed) => placed.swarm === swarm);
    const waiting = new Set(above.map(({ post }) => post.item));
    const last = loaded.at(-1)?.item ?? 0;
    return (item) => item < last || (!waiting.has(item) && loaded.some((p) => p.item === item));
  }

  /** All that waits no more, also what stands further down than is shown yet. */
  brought(): readonly Placed<T>[] {
    if (!this.list.shown) return [];
    const parts = this.parts();
    const waiting = new Set(kindsOf(this.list.shown, parts).above.map(keyOf));
    return inOrder(loadedOf(parts).filter((placed) => !waiting.has(keyOf(placed))));
  }

  /** Begins at the top, because a swarm that came late may end above what was shown. */
  letIn(): void {
    const parts = this.parts();
    for (const part of parts) if (part.isMany) part.startAnew();
    this.isComingAnew = true;
    this.goAhead(parts);
  }

  /** Somebody else reads this swarm now, and has seen nothing of it. */
  forget(swarm: string): void {
    for (const key of this.seen) if (key.startsWith(`${swarm} `)) this.seen.delete(key);
  }

  more(): void {
    this.wantsMore = true;
    this.askedAt = '';
    this.goAhead(this.parts());
  }

  private goAhead(parts: readonly Part<T>[]): void {
    if (this.isComingAnew) this.comeAnew(parts);
    if (this.wantsMore) this.goDown(parts);
    for (const placed of this.list.shown ?? []) this.seen.add(keyOf(placed));
    this.list.hasMore =
      parts.some(({ isAwaited, hasMore }) => isAwaited && hasMore) ||
      kindsOf(this.list.shown ?? [], parts).below.length > 0;
  }

  private comeAnew(parts: readonly Part<T>[]): void {
    // As many as she had gone down to, or her place would be gone, also where nothing has waited.
    const page = Math.max(this.page, this.list.shown?.length ?? 0);
    const anew = parts.some(isMissing) ? null : goOn([], parts, page);
    if (!anew) return;
    this.list.shown = anew;
    this.list.waiting = [];
    this.seen.clear();
    this.isComingAnew = false;
  }

  private goDown(parts: readonly Part<T>[]): void {
    const { shown } = this.list;
    const next = shown && goOn(shown, parts, this.page);
    const first = firstToEnd(parts);
    if (next && next.length > (shown?.length ?? 0)) {
      this.list.shown = next;
      this.wantsMore = false;
    } else if (!first) {
      this.wantsMore = false;
    } else if (first.loaded) {
      const askedAt = `${first.swarm} ${first.loaded.at(-1)?.item}`;
      if (askedAt === this.askedAt) return;
      this.askedAt = askedAt;
      first.more();
    }
  }
}

/** Among those that are waited for and have more, the one that ends at the newest post. Below it
 * its own posts are missing, so nobody else's can be shown there yet. */
function firstToEnd<T extends Named>(parts: readonly Part<T>[]): Part<T> | undefined {
  const open = parts.filter(({ loaded, hasMore, isAwaited }) => isAwaited && (!loaded || hasMore));
  const endOf = ({ swarm, loaded }: Part<T>) => {
    const post = loaded?.at(-1);
    return post && { swarm, post };
  };
  return open.toSorted((a, b) => {
    const [one, other] = [endOf(a), endOf(b)];
    return one && other ? byTime(one, other) : Number(Boolean(one)) - Number(Boolean(other));
  })[0];
}

/** `shown`, and below it the next that are sure to follow. Null if nothing is sure yet. */
function goOn<T extends Named>(
  shown: readonly Placed<T>[],
  parts: readonly Part<T>[],
  page: number,
): readonly Placed<T>[] | null {
  // Before anybody has answered it is not empty.
  if (parts.length > 0 && parts.every(({ loaded }) => !loaded)) return null;
  const first = firstToEnd(parts);
  const post = first?.loaded?.at(-1);
  if (first && !post) return shown.length > 0 ? shown : null;
  const end = first && post && { swarm: first.swarm, post };
  const isSure = (placed: Placed<T>) => !end || byTime(placed, end) <= 0;
  return [...shown, ...inOrder(kindsOf(shown, parts).below.filter(isSure)).slice(0, page)];
}

const loadedOf = <T extends Named>(parts: readonly Part<T>[]) =>
  parts.flatMap(({ swarm, loaded }) => (loaded ?? []).map((post): Placed<T> => ({ swarm, post })));

function kindsOf<T extends Named>(shown: readonly Placed<T>[], parts: readonly Part<T>[]) {
  const loaded = loadedOf(parts);
  const isLoaded = new Set(loaded.map(keyOf));
  /** Not if the server no longer has it, or if its swarm is gone or begins with nothing again. */
  const stays = (placed: Placed<T>) => {
    const part = parts.find(({ swarm }) => swarm === placed.swarm);
    if (!part || isLoaded.has(keyOf(placed))) return Boolean(part);
    const post = part.loaded?.at(-1);
    return part.hasMore && !!post && byTime(placed, { ...placed, post }) > 0;
  };
  const kept = shown.filter(stays);
  const isShown = new Set(kept.map(keyOf));
  const others = loaded.filter((placed) => !isShown.has(keyOf(placed)));
  const last = kept.at(-1);
  const isBelow = (placed: Placed<T>) => !last || byTime(placed, last) > 0;
  return {
    shown: kept,
    above: inOrder(others.filter((placed) => !isBelow(placed))),
    below: others.filter(isBelow),
  };
}

const nameOf = ({ swarm }: Part<Named>) => swarm;

/** Its newest posts are still to come. */
const isMissing = ({ loaded, isMany, isAwaited }: Part<Named>) => isAwaited && (!loaded || isMany);

const keyOf = ({ swarm, post }: Placed<Named>) => `${swarm} ${post.item} ${post.posted_at}`;

/** At the same second the swarms always stand in the same order. */
const byTime = (a: Placed<Named>, b: Placed<Named>) =>
  b.post.posted_at - a.post.posted_at ||
  Number(a.swarm > b.swarm) - Number(a.swarm < b.swarm) ||
  b.post.item - a.post.item;

const inOrder = <T extends Named>(all: readonly Placed<T>[]) => all.toSorted(byTime);
