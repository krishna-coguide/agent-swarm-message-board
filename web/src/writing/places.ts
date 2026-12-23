// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { SilenceWord } from '../parts/silence';

/** One of her swarms, as far as this page knows its topics. */
export type Known = {
  readonly swarm: string;
  /** Why nothing can go there now. Its topics still count if they are loaded: the same name in another
   * swarm is then there twice. */
  readonly word: SilenceWord | null;
  /** Those she follows, then those she has written in last. */
  readonly near: readonly string[];
  /** All of them, `near` first. */
  readonly topics: readonly string[];
  /** False if one that counts may be missing. */
  readonly isWhole: boolean;
  /** Nothing more comes that would change it. */
  readonly isLoaded: boolean;
  /** When she last wrote there, in seconds. 0 if she never has. */
  readonly wroteAt: number;
};

export type Place = { readonly swarm: string; readonly topic: string };

export type Group = {
  readonly swarm: string;
  readonly word: SilenceWord | 'loading' | null;
  readonly topics: readonly string[];
};

export type Places = {
  /** In the order of the swarms. */
  readonly groups: readonly Group[];
  /** What Enter takes. A post cannot be taken back, so it is only what she has typed herself, and only
   * if it is there once. */
  readonly lit: Place | null;
  /** Nobody has spoken in such a topic, in none of her swarms, and each of them has said so. */
  readonly isNew: boolean;
  /** No topic begins with her word, or she wants none of those: what stands there is her word itself. */
  readonly isHers: boolean;
};

/** Nobody knows yet what it has, nor why it says nothing. */
export const isAwaited = ({ word, isLoaded }: Pick<Known, 'word' | 'isLoaded'>): boolean =>
  !word && !isLoaded;
const isLoading = ({ word }: Group): boolean => word === 'loading';

type Shown = Pick<Places, 'groups' | 'lit'>;
type PlaceOrSwarm = { swarm: string; topic: string | null };

const MOST_SWARMS = 5;
const MOST_NEAR = 3;
const MOST_TYPED = 5;

/** Where a post can go. `isExact`: she has taken the offers away, and means this word and no longer one.
 * `less`: so many topics of each swarm have no room, but one always stands there.
 *
 * In a swarm with more topics than the server sends nobody knows whether a name is there once, so then
 * nothing is lit at all, and she goes there with an arrow. A swarm that has refused her does not count:
 * nothing can go there. One that is slow stands last: it alone will still bring something. */
export function placesFor(
  all: readonly Known[],
  typed: string,
  isExact: boolean,
  less: number,
): Places {
  const most = Math.max(1, (typed ? MOST_TYPED : MOST_NEAR) - less);
  const cut = (topics: readonly string[]) => topics.slice(0, most);
  const known = all.filter((one) => !isAwaited(one));
  const loading = all
    .filter(isAwaited)
    .map(({ swarm }): Group => ({ swarm, word: 'loading', topics: [] }));
  if (!typed) {
    // The others are found by typing.
    const nearest = known.toSorted((a, b) => b.wroteAt - a.wroteAt).slice(0, MOST_SWARMS);
    const shown = known.filter((one) => nearest.includes(one));
    const groups = shown.map(({ swarm, word, near }) => {
      return { swarm, word, topics: word ? [] : cut(near) };
    });
    return { groups: [...groups, ...loading], lit: null, isNew: false, isHers: false };
  }

  const found = known.map((one) => {
    const isNamed = !isExact && one.swarm.startsWith(typed);
    const isFit = (topic: string) => topic === typed || (!isExact && topic.startsWith(typed));
    const fits = one.topics.filter(isFit).sort((a, b) => Number(b === typed) - Number(a === typed));
    return { ...one, isNamed, fits };
  });
  // Nothing that fits can take it. What fits and is out of reach says why, as each of them does.
  const isNothing = found.every(
    ({ word, isNamed, fits }) => word || (!isNamed && fits.length === 0),
  );
  if (isExact || isNothing) {
    const groups = found.map(({ swarm, word }) => ({ swarm, word, topics: word ? [] : [typed] }));
    // What is here of one that has dropped is old: somebody may have begun it since.
    const isNew =
      loading.length === 0 &&
      found.every(({ word, isWhole, topics }) => !word && isWhole && !topics.includes(typed));
    return { groups: [...groups, ...loading], lit: null, isNew, isHers: true };
  }

  const groups = found
    .filter(({ isNamed, fits }) => isNamed || fits.length > 0)
    .map(({ swarm, word, isNamed, fits, topics }) => {
      const others = isNamed ? topics.filter((topic) => !fits.includes(topic)) : [];
      return { swarm, word, topics: word ? [] : cut([...fits, ...others]) };
    });
  const lit = loading.length > 0 ? null : litIn(found, typed);
  return { groups: [...groups, ...loading], lit, isNew: false, isHers: false };
}

/** Those of `late` have come since her last letter: each stands behind what stood there and before those
 * that are still slow. No topic goes or moves for it. As long as one was slow nothing was lit. Once all
 * have said what they have her word is, if it is there only once and nobody offers it as a new one. */
export function withLate(
  standing: Places,
  known: readonly Known[],
  late: readonly Known[],
  ...[typed, isExact, less]: [typed: string, isExact: boolean, less: number]
): Places {
  if (late.length === 0) return standing;
  const came = late.flatMap((one) => {
    const { groups, isHers } = placesFor([one], typed, isExact, less);
    return isHers && !standing.isHers && !one.word ? [] : groups;
  });
  const groups = [
    ...standing.groups.filter((group) => !isLoading(group)),
    ...came,
    ...standing.groups.filter(isLoading),
  ];
  const { lit, isNew } = placesFor([...known, ...late], typed, isExact, less);
  const same = groups.flatMap(({ topics }) =>
    topics.filter((topic) => topic === typed || topic === lit?.topic),
  );
  return { ...standing, groups, lit: same.length === 1 ? lit : null, isNew };
}

type Found = Known & { isNamed: boolean; fits: readonly string[] };

function litIn(found: readonly Found[], typed: string): Place | null {
  if (!found.every(({ isWhole, isNamed }) => isWhole && !isNamed)) return null;
  const all = found.flatMap(({ swarm, word, fits }) =>
    fits.map((topic) => ({ swarm, topic, word })),
  );
  const typedWhole = all.filter(({ topic }) => topic === typed);
  const [only, ...others] = typedWhole.length > 0 ? typedWhole : all;
  if (!only || others.length > 0 || only.word) return null;
  return { swarm: only.swarm, topic: only.topic };
}

/** Whether each topic she can press stands where it stood before, and Enter takes the same one. What comes
 * after the last one is free to change, and all is if there was none. Both are what is shown: in the row on
 * a phone a swarm has a place of its own only if it is out of reach. */
export function isUnmoved(before: Shown, after: Shown, isRow: boolean): boolean {
  const placesOf = (groups: readonly Group[]) =>
    groups.flatMap(({ swarm, word, topics }) => [
      ...(isRow && !word ? [] : [{ swarm, topic: null }]),
      ...topics.map((topic) => ({ swarm, topic })),
    ]);
  const isSame = (one: PlaceOrSwarm | null | undefined, other: PlaceOrSwarm | null | undefined) =>
    one?.swarm === other?.swarm && one?.topic === other?.topic;
  const [was, is] = [placesOf(before.groups), placesOf(after.groups)];
  const pressed = was.slice(0, was.findLastIndex(({ topic }) => topic !== null) + 1);
  if (pressed.length === 0) return true;
  return isSame(before.lit, after.lit) && pressed.every((one, at) => isSame(one, is[at]));
}

/** On a phone they stand side by side and only `most` have room: the first of each swarm, then the second
 * of each. One that is out of reach takes a place like a topic. The first of each always stands there, or
 * she could not see that a swarm is missing. */
export function rowOf(groups: readonly Group[], most: number): readonly Group[] {
  const turns = groups.flatMap(({ swarm, topics }) =>
    Array.from({ length: Math.max(1, topics.length) }, (_, turn) => ({ swarm, turn })),
  );
  const shown = turns.toSorted((a, b) => a.turn - b.turn).slice(0, Math.max(most, groups.length));
  return groups.flatMap((group) => {
    const { length } = shown.filter(({ swarm }) => swarm === group.swarm);
    return length > 0 ? [{ ...group, topics: group.topics.slice(0, length) }] : [];
  });
}
