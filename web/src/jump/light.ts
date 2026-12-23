// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import {
  elsewhere,
  exactFirst,
  isSame,
  type Known,
  lettersOf,
  members,
  type Place,
  places,
  type TopicIn,
} from './places';

/** What can be lit. `search` is the row "Search posts", where the page has no posts to show. */
export type Goal =
  | Place
  /** Or a comment. */
  | { readonly kind: 'post'; readonly item: number; readonly swarm: string }
  | { readonly kind: 'search' };

/** An answer, with the letters it was asked for. */
type For<T> = { readonly typed: string; readonly found: T };

/** The last key she pressed in the field, a new object for each. `reach`: an arrow led to a row. */
export type Act =
  | { readonly type: 'enter' }
  | { readonly type: 'reach'; readonly goal: Goal }
  | { readonly type: 'other' };

/** What one of her swarms has said so far. */
export type Heard = {
  /** Her own page there. */
  readonly me: Place;
  /** She is in it. Where she is in none, all are open. */
  readonly isOpen: boolean;
  /** Also while it still connects: only once nobody hears it does nobody wait for it. */
  readonly hasLine: boolean;
  /** Null until they have come once, and of an open one also what she follows. */
  readonly topics: readonly TopicIn[] | null;
  /** The server sends only the topics used last. An older one is asked for by its whole name, and only
   * in an open swarm. */
  readonly hasAllTopics: boolean;
  readonly older: For<string | null> | null;
  readonly names: For<readonly string[]> | null;
};

/** All that the page has at this moment. */
export type Now = {
  readonly typed: string;
  readonly address: string;
  readonly act: Act | null;
  readonly isInField: boolean;
  /** Of the open swarms, as far as it has come. */
  readonly hers: Known['hers'];
  readonly pages: Known['pages'];
  /** In the order of the side. */
  readonly swarms: readonly Heard[];
  /** What stands below places and members. */
  readonly below: For<readonly Goal[]> | null;
  /** What was lit when she left the search for these letters. */
  readonly stood: For<Goal> | null;
};

export type Light = {
  readonly typed: string;
  readonly address: string;
  readonly act: Act | null;
  /** The swarms that had a line. */
  readonly lines: readonly string[];
  /** In the open swarms, as they were ordered at the letter. Null until they are known. */
  readonly found: readonly Place[] | null;
  /** The place or member that the letters lead to. Null until it is decided. */
  readonly place: Place | 'none' | null;
  /** What is lit without an arrow. */
  readonly first: Goal | 'none' | null;
  readonly reached: Goal | null;
  /** Enter was pressed, and what it leads to is not known yet. */
  readonly isWaiting: boolean;
  /** Where Enter has led, a new object for each. */
  readonly goes: { readonly to: Goal } | null;
};

/**
 * What is lit, and where Enter leads. No answer moves the light or puts it out, in whatever order they
 * come: what fits in the open swarm is lit at once, and if nothing does, it is decided once, when all
 * that could be it have answered. A swarm that loses its line is not waited for. After Back that is the
 * row she left, as long as it can still come. An Enter before that waits, but only as long as she does
 * nothing else and no line drops: the page must not jump minutes later. Asked twice it says the same.
 */
export function follow(before: Light | null, now: Now): Light {
  const { typed, address, act } = now;
  const stands = before?.typed === typed && before.address === address ? before : null;
  const isNewAct = before?.act !== act;

  const lines = now.swarms.filter(({ hasLine }) => hasLine).map(({ me }) => me.swarm);
  const hasLost = stands?.lines.some((swarm) => !lines.includes(swarm));

  const found = stands?.found ?? foundIn(now);
  const place = stands?.place ?? placeOf(found, now);
  const row = whereSheStood(found ?? [], now);
  const isOwed = now.swarms.some((swarm) => owes(swarm, now)) || awaitsBelow(place, now);
  const isRowMissing = row === undefined && isOwed;
  const best = place === 'none' ? firstBelow(now) : place;
  const first = stands?.first ?? (isRowMissing ? null : best);
  let reached = stands?.reached ?? null;
  if (isNewAct && act?.type === 'reach') reached = act.goal;
  else if (!stands?.first && first) reached ??= row ?? null;

  const light = { typed, address, act, lines, found, place, first, reached };
  const isPressed = isNewAct && act?.type === 'enter';
  const waits = !isNewAct && stands?.isWaiting && now.isInField && !hasLost;
  if (!isPressed && !waits) {
    return { ...light, isWaiting: false, goes: isNewAct ? null : (stands?.goes ?? null) };
  }
  const to = litIn(light);
  return { ...light, isWaiting: !first && !to && isOwed && now.isInField, goes: to && { to } };
}

export const litIn = ({ reached, first }: Pick<Light, 'reached' | 'first'>): Goal | null =>
  reached ?? (first === 'none' ? null : first);

/** One letter is only the way to the second, unless it leads nowhere. A single character of another
 * script can be a whole word. */
export const asksPosts = ({ typed, place }: Pick<Light, 'typed' | 'place'>): boolean => {
  const letters = lettersOf(typed);
  return /^[a-z]$/.test(letters) ? place === 'none' : letters !== '';
};

function foundIn({ typed, hers, pages, swarms }: Now): Place[] | null {
  const open = swarms.filter(({ isOpen }) => isOpen);
  const isMissing = open.some(({ hasLine, topics }) => hasLine && !topics);
  if (isMissing || open.every(({ topics }) => !topics)) return null;
  return places(typed, { hers, pages, topics: open.flatMap(({ topics }) => topics ?? []) });
}

/** If nothing in the open swarms fits, everybody who can has to answer first. */
function placeOf(found: readonly Place[] | null, now: Now): Light['place'] {
  if (!found) return null;
  if (found[0]) return found[0];
  if (now.swarms.some((swarm) => owes(swarm, now))) return null;
  const [best] = exactFirst(now.typed, askedFor([], now));
  // If no open swarm could be asked, that is no decision.
  const isAsked = now.swarms.some((swarm) => swarm.isOpen && hasAnswered(swarm, now));
  return best ?? (isAsked ? 'none' : null);
}

const hasAnswered = ({ isOpen, topics, hasAllTopics, older, names }: Heard, now: Now) =>
  topics !== null &&
  answerIn(names, now) !== undefined &&
  (!isOpen || hasAllTopics || answerIn(older, now) !== undefined);

const owes = (swarm: Heard, now: Now) => swarm.hasLine && !hasAnswered(swarm, now);

const awaitsBelow = (place: Light['place'], now: Now) =>
  now.swarms.some(({ isOpen, hasLine }) => isOpen && hasLine) &&
  asksPosts({ typed: now.typed, place }) &&
  answerIn(now.below, now) === undefined;

/** What the swarms were asked for and have answered, for the rows below the places. */
export function answersIn(now: Pick<Now, 'typed' | 'swarms'>) {
  const { typed } = now;
  // Her own first.
  const swarms = [true, false].flatMap((open) =>
    now.swarms.filter(({ isOpen }) => isOpen === open),
  );
  const placesOf = (kind: Place['kind'], namesIn: (swarm: Heard) => readonly (string | null)[]) =>
    swarms.flatMap((swarm) =>
      namesIn(swarm).flatMap((name) => (name ? [{ kind, name, swarm: swarm.me.swarm }] : [])),
    );
  return {
    mine: swarms.map(({ me }) => me),
    older: placesOf('topic', ({ isOpen, older }) => (isOpen ? [answerIn(older, now) ?? null] : [])),
    other: elsewhere(
      typed,
      swarms.flatMap(({ isOpen, topics }) => (isOpen ? [] : (topics ?? []))),
    ),
    names: placesOf('member', ({ names }) => answerIn(names, now) ?? []),
  };
}

/** What was found beside the places of the open swarms, as far as it has come. */
function askedFor(found: readonly Place[], now: Now): Place[] {
  const { mine, older, other, names } = answersIn(now);
  return [...older, ...(other ? [other] : []), ...members(now.typed, mine, names, found, found)];
}

function firstBelow(now: Now): Light['first'] {
  const below = answerIn(now.below, now);
  return below ? (below[0] ?? 'none') : null;
}

/** By its name: she may have followed something in between. Null if she comes from nowhere, and undefined
 * if that row is not there. */
function whereSheStood(found: readonly Place[], now: Now): Goal | null | undefined {
  const stood = answerIn(now.stood, now);
  if (!stood) return null;
  const all = [...found, ...askedFor(found, now), ...(answerIn(now.below, now) ?? [])];
  return all.find((goal) => isSameGoal(goal, stood));
}

/** Where an arrow leads. It stops at both ends. Null if there is no such row. */
export function nextIn(rows: readonly Goal[], lit: Goal | null, by: 1 | -1): Goal | null {
  const at = lit ? rows.findIndex((row) => isSameGoal(row, lit)) : -1;
  return rows[at + by] ?? null;
}

/** A list is made anew with each answer, so the same row is not always the same object. */
export function isSameGoal(a: Goal, b: Goal): boolean {
  if (a.kind === 'post' && b.kind === 'post') return a.item === b.item && a.swarm === b.swarm;
  if ('name' in a && 'name' in b) return isSame(a, b);
  return a.kind === 'search' && b.kind === 'search';
}

/** Undefined if there is none for the letters in the field. */
const answerIn = <T>(answer: For<T> | null, { typed }: Pick<Now, 'typed'>): T | undefined =>
  answer && lettersOf(answer.typed) === lettersOf(typed) ? answer.found : undefined;
