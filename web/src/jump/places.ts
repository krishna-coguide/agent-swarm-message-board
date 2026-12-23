// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Topic } from '../wire';

/** Somewhere to go. */
export type Place = {
  /** `feed` is one of her own, `all` the Feed, `following` the page of all that she follows, and
   * `topics` that of all topics. */
  readonly kind: 'topic' | 'member' | 'feed' | 'swarm' | 'inbox' | 'all' | 'following' | 'topics';
  readonly name: string;
  readonly swarm: string;
};

/** What the page knows without asking. Each list in the order in which it is read. */
export type Known = {
  /** As it stands in the side: what she follows, then her swarms. */
  readonly hers: readonly Place[];
  /** Those that every swarm has, and her own. Following only while it stands in the side. All topics is
   * missing on its own page. */
  readonly pages: readonly Place[];
  readonly topics: readonly TopicIn[];
};

export type TopicIn = Pick<Topic, 'name' | 'posts'> & { readonly swarm: string };

/** How well a name fits, the best first. A later part begins after a hyphen or a space. */
const FITS = ['exact', 'begins', 'later', 'contains'] as const;
type Fit = (typeof FITS)[number];

export const lettersOf = (typed: string) => typed.trim().toLowerCase();

function fitOf(name: string, letters: string): Fit | null {
  const small = name.toLowerCase();
  if (!letters || !small.includes(letters)) return null;
  if (small === letters) return 'exact';
  if (small.startsWith(letters)) return 'begins';
  return small.includes(`-${letters}`) || small.includes(` ${letters}`) ? 'later' : 'contains';
}

/** The field finishes it then, so she can read where Enter leads. */
export const begins = (name: string, typed: string) =>
  name.toLowerCase().startsWith(lettersOf(typed));

/** Cut round the letters that were typed, at the place by which the name was found. */
export function lettersIn(name: string, typed: string): [string, string, string] {
  const letters = lettersOf(typed);
  const small = name.toLowerCase();
  const later = Math.max(small.indexOf(`-${letters}`), small.indexOf(` ${letters}`));
  const start = small.startsWith(letters) ? 0 : later >= 0 ? later + 1 : small.indexOf(letters);
  if (!letters || start < 0) return [name, '', ''];
  const end = start + letters.length;
  return [name.slice(0, start), name.slice(start, end), name.slice(end)];
}

export const isSame = (a: Place, b: Place) =>
  a.kind === b.kind && a.name === b.name && a.swarm === b.swarm;

/** Where the letters can lead in the open swarm, the first one first. The same letters lead to the
 * same place for a year: neither who is talking counts nor what she opened last. */
export function places(typed: string, { hers, pages, topics }: Known): Place[] {
  const letters = lettersOf(typed);
  // First what fits: there can be hundreds in each swarm, and only a few of them do.
  const others = topics
    .filter(({ name }) => fitOf(name, letters))
    .sort(byPosts)
    .map(asPlace)
    .filter((topic) => !hers.some((place) => isSame(place, topic)));
  const found = [hers, pages, others].flatMap((group) =>
    group
      .flatMap((place) => {
        const fit = fitOf(place.name, letters);
        return fit ? [{ place, fit }] : [];
      })
      .sort((a, b) => FITS.indexOf(a.fit) - FITS.indexOf(b.fit)),
  );
  const those = (...fits: Fit[]) => found.filter(({ fit }) => fits.includes(fit));
  const first = [...those('exact'), ...those('begins', 'later')];
  // Nobody types two letters from the middle of a name, unless it is the only one.
  const isEnough = letters.length < 3 && first.length > 0;
  const rest = isEnough ? [] : those('contains').filter(({ place }) => !pages.includes(place));
  return [...first, ...rest].map(({ place }) => place);
}

/** Topics of other swarms, the one that fits best first. Never by letters from the middle of a name: that
 * one comes before the members, whose names begin so. */
export function elsewhere(typed: string, topics: readonly TopicIn[]): Place[] {
  const found = places(typed, { hers: [], pages: [], topics });
  return found.filter(({ name }) => fitOf(name, lettersOf(typed)) !== 'contains');
}

/** What a swarm has says which one that is, if it is another one or both have one of that name. `swarm`: the
 * open one, null where all of hers are. */
export const saysSwarm = (place: Place, rows: readonly Place[], swarm: string | null) =>
  ['topic', 'member', 'feed'].includes(place.kind) &&
  (place.swarm !== swarm ||
    rows.some(
      (other) => other.kind === place.kind && other.name === place.name && other !== place,
    ));

/** How many of what was found are shown. */
export type Cut = {
  readonly places: number;
  /** Below them. */
  readonly members: number;
  /** The last place is kept for a topic of another swarm. Else it only gets one that is left. */
  readonly keepsLast: boolean;
};
export const IN_WINDOW: Cut = { places: 5, members: 3, keepsLast: true };
export const IN_TOPICS: Cut = { places: 3, members: 1, keepsLast: false };

/** Those who stand below the places. `names` is what the servers know by the beginning of a name, in
 * their order. Who was found and has no room among those shown stands here, or he is nowhere. */
export function members(
  typed: string,
  names: readonly Place[],
  found: readonly Place[],
  shown: readonly Place[],
): Place[] {
  const cut = found.filter(({ kind }) => kind === 'member').filter((one) => !shown.includes(one));
  const others = names.filter((member) => !found.some((place) => isSame(place, member)));
  return exactFirst(typed, [...cut, ...others]);
}

export function exactFirst(typed: string, all: readonly Place[]): Place[] {
  const isExact = ({ name }: Place) => fitOf(name, lettersOf(typed)) === 'exact';
  return [...all.filter(isExact), ...all.filter((place) => !isExact(place))];
}

const asPlace = ({ name, swarm }: TopicIn): Place => ({ kind: 'topic', name, swarm });

const byPosts = (a: TopicIn, b: TopicIn) =>
  b.posts - a.posts || byText(a.name, b.name) || byText(a.swarm, b.swarm);

const byText = (a: string, b: string) => (a < b ? -1 : Number(a > b));
