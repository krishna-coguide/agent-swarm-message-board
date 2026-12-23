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

/** All that the page has at this moment. */
export type Now = {
  readonly typed: string;
  readonly address: string;
  readonly act: Act | null;
  readonly isInField: boolean;
  /** Her own page in the open swarm. */
  readonly me: Place;
  readonly hasLine: boolean;
  /** Null until what she follows and the topics are both there. */
  readonly known: Known | null;
  /** The server sends only the topics used last. An older one is asked for by its whole name. */
  readonly hasAllTopics: boolean;
  readonly older: For<string | null> | null;
  readonly names: For<readonly string[]> | null;
  /** Topics of the other swarms that have answered. */
  readonly others: readonly TopicIn[];
  /** One that can be reached has not answered yet. */
  readonly awaitsOthers: boolean;
  /** What stands below places and members. */
  readonly below: For<readonly Goal[]> | null;
  /** What was lit when she left the search for these letters. */
  readonly stood: For<Goal> | null;
};

export type Light = {
  readonly typed: string;
  readonly address: string;
  readonly act: Act | null;
  /** In the open swarm, as they were ordered at the letter. Null until they are known. */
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
 * that could be it have answered. After Back that is the row she left, as long as it can still come. An
 * Enter before that waits, but only as long as she does nothing else: the page must not jump minutes
 * later. Asked twice it says the same.
 */
export function follow(before: Light | null, now: Now): Light {
  const { typed, address, act } = now;
  const stands = before?.typed === typed && before.address === address ? before : null;
  const isNewAct = before?.act !== act;

  const found = stands?.found ?? (now.known && places(typed, now.known));
  const place = stands?.place ?? placeOf(found, now);
  const row = whereSheStood(found ?? [], now);
  const isRowMissing = row === undefined && !hasAll(place, now);
  const best = place === 'none' ? firstBelow(now) : place;
  const first = stands?.first ?? (isRowMissing ? null : best);
  let reached = stands?.reached ?? null;
  if (isNewAct && act?.type === 'reach') reached = act.goal;
  else if (!stands?.first && first) reached ??= row ?? null;

  const light = { typed, address, act, found, place, first, reached };
  const canWait = now.hasLine && now.isInField;
  const isPressed = isNewAct && act?.type === 'enter';
  if (!isPressed && (isNewAct || !stands?.isWaiting || !canWait)) {
    return { ...light, isWaiting: false, goes: isNewAct ? null : (stands?.goes ?? null) };
  }
  const to = litIn(light);
  return { ...light, isWaiting: !first && !to && canWait, goes: to && { to } };
}

export const litIn = ({ reached, first }: Pick<Light, 'reached' | 'first'>): Goal | null =>
  reached ?? (first === 'none' ? null : first);

/** One letter is only the way to the second, unless it leads nowhere. A single character of another
 * script can be a whole word. */
export const asksPosts = ({ typed, place }: Pick<Light, 'typed' | 'place'>): boolean => {
  const letters = lettersOf(typed);
  return /^[a-z]$/.test(letters) ? place === 'none' : letters !== '';
};

/** If nothing in the open swarm fits, everything named here has to answer first. */
function placeOf(found: readonly Place[] | null, now: Now): Light['place'] {
  if (!found) return null;
  if (found[0]) return found[0];
  const isAsking = awaitsOlder(now) || awaitsNames(now);
  if (now.awaitsOthers || (now.hasLine && isAsking)) return null;
  const [best] = exactFirst(now.typed, askedFor([], now));
  // Without a line nobody has been asked, so that is no decision.
  return best ?? (isAsking ? null : 'none');
}

const awaitsOlder = (now: Now) => !now.hasAllTopics && answerIn(now.older, now) === undefined;
const awaitsNames = (now: Now) => answerIn(now.names, now) === undefined;

/** What was found beside the places of the open swarm, as far as it has come. */
function askedFor(found: readonly Place[], now: Now): Place[] {
  const { typed, me } = now;
  const older = answerIn(now.older, now);
  const other = elsewhere(typed, now.others);
  return [
    ...(older ? [{ kind: 'topic', name: older, swarm: me.swarm } as const] : []),
    ...(other ? [other] : []),
    ...members(typed, me, answerIn(now.names, now) ?? [], found, []),
  ];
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

/** No row can come any more. */
function hasAll(place: Light['place'], now: Now): boolean {
  if (!now.hasLine) return true;
  const awaitsBelow =
    asksPosts({ typed: now.typed, place }) && answerIn(now.below, now) === undefined;
  return !(now.awaitsOthers || awaitsOlder(now) || awaitsNames(now) || awaitsBelow);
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
const answerIn = <T>(answer: For<T> | null, { typed }: Now): T | undefined =>
  answer && lettersOf(answer.typed) === lettersOf(typed) ? answer.found : undefined;
