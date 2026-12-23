// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Follows, Place, Row } from '../wire';

/** A post and its swarm, because two swarms give out the same numbers. */
export type RankedPost = Place & { readonly swarm: string };

/** What one swarm has brought to the list of all of them, best first. */
export type RankedPart = {
  readonly swarm: string;
  /** Null until the first answer. A post that has moved since can be in it twice, and stands where it
   * was answered first. */
  readonly loaded: readonly Place[] | null;
  /** Not a post that still waits in the list by time. Null until that is known. */
  readonly isLetIn: ((item: number) => boolean) | null;
  /** Where the next page begins. Null at the end. */
  readonly next: Place | null;
  /** Nobody waits for a swarm that is out of reach or late. */
  readonly isAwaited: boolean;
  /** Loads the next page. */
  more(): void;
};

export type RankedList = {
  /** Null until all that are waited for have answered. */
  shown: readonly RankedPost[] | null;
  /** Whether `more` can bring something now. */
  hasMore: boolean;
};

/** Puts the posts of several swarms into one list, best first. It only grows at its end, because
 * somebody may be reading it: what a late swarm would have brought further up comes first in the next
 * piece. Only a list that is made anew has it in its place. */
export class RankedMerger {
  /** The first piece comes by itself. */
  private wantsMore = true;
  /** The end of the swarm that was asked for more, so that it is not asked twice. */
  private askedAt = '';

  constructor(
    private readonly list: RankedList,
    private readonly parts: () => readonly RankedPart[],
    /** At most so many come at once, as in the list by time. */
    private readonly page: number,
  ) {}

  /** The swarms without whose answer it does not go on. */
  awaited(): string[] {
    if (!this.wantsMore) return [];
    const parts = this.parts();
    const missing = parts.filter(isMissing);
    const first = firstToEnd(parts);
    return (missing.length > 0 ? missing : first ? [first] : []).map(({ swarm }) => swarm);
  }

  /** After any part has changed, come or gone. */
  changed(): void {
    const parts = this.parts();
    const isIn = ({ swarm }: RankedPost) =>
      parts.some((part) => part.swarm === swarm && part.loaded);
    this.list.shown = this.list.shown?.filter(isIn) ?? null;
    this.goOn(parts);
  }

  more(): void {
    this.wantsMore = true;
    this.askedAt = '';
    this.goOn(this.parts());
  }

  private goOn(parts: readonly RankedPart[]): void {
    if (this.wantsMore) this.grow(parts);
    this.list.hasMore =
      parts.some(({ isAwaited, next }) => isAwaited && next !== null) ||
      leftIn(parts, this.list.shown ?? []).length > 0;
  }

  private grow(parts: readonly RankedPart[]): void {
    // Before anybody has answered it is not empty.
    if (parts.length > 0 && parts.every(isUnknown)) return;
    if (parts.some(isMissing)) return;
    const shown = this.list.shown ?? [];
    const first = firstToEnd(parts);
    const sure = leftIn(parts, shown).filter((post) => !first || byRank(post, first.end) <= 0);
    if (sure.length > 0 || !first) {
      this.list.shown = [...shown, ...sure.sort(byRank).slice(0, this.page)];
      this.wantsMore = false;
      return;
    }
    const askedAt = `${first.swarm} ${first.end.rank} ${first.end.item}`;
    if (askedAt === this.askedAt) return;
    this.askedAt = askedAt;
    first.more();
  }
}

const isUnknown = ({ loaded, isLetIn }: RankedPart) => !loaded || !isLetIn;
const isMissing = (part: RankedPart) => part.isAwaited && isUnknown(part);

/** Among those that are waited for and have more, the one whose next page can begin highest. Below
 * that its own posts are missing, so nobody else's can be shown there yet. */
function firstToEnd(parts: readonly RankedPart[]) {
  return parts
    .flatMap((part) => {
      const { swarm, next, isAwaited } = part;
      return next && isAwaited ? [{ swarm, end: { ...next, swarm }, more: () => part.more() }] : [];
    })
    .sort((a, b) => byRank(a.end, b.end))[0];
}

/** Why a post stands higher than its votes and its age say: a topic she follows, or its author. */
export function liftOf(
  follows: readonly Follows[],
  { listed: { author, topics } }: Row,
): { topic: string } | 'author' | null {
  const topic = topics.find((name) => follows.some((held) => held.topics.includes(name)));
  if (topic) return { topic };
  return follows.some(({ authors }) => authors.includes(author)) ? 'author' : null;
}

function leftIn(parts: readonly RankedPart[], shown: readonly RankedPost[]): RankedPost[] {
  const known = new Set(shown.map(keyOf));
  // One that has waited can have been answered twice by now.
  const isNew = (key: string) => !known.has(key) && known.add(key);
  return parts
    .flatMap(({ swarm, loaded, isLetIn }) =>
      (loaded ?? []).filter(({ item }) => isLetIn?.(item)).map((place) => ({ ...place, swarm })),
    )
    .filter((post) => isNew(keyOf(post)));
}

const keyOf = ({ swarm, item }: RankedPost) => `${swarm} ${item}`;

/** Of equal ranks the swarms always stand in the same order, and in each the newest first. */
const byRank = (a: RankedPost, b: RankedPost) =>
  b.rank - a.rank || Number(a.swarm > b.swarm) - Number(a.swarm < b.swarm) || b.item - a.item;
