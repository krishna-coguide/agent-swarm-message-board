// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import {
  type Cut,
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

/** What stands below places and members. */
export type Below = Exclude<Goal, Place>;

/** An answer, with the letters it was asked for. */
type For<T> = { readonly typed: string; readonly found: T };

/** The last key she pressed in the field, a new object for each. `reach`: an arrow led to a row. */
export type Act =
  | { readonly type: 'enter' }
  | { readonly type: 'reach'; readonly goal: Goal }
  | { readonly type: 'other' };

/** What one of her swarms has said so far. */
export type Heard = {
  readonly swarm: string;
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
  /** Only looked at if the letters ask for posts. */
  readonly below: () => For<readonly Below[]> | null;
  /** What was lit when she left the search for these letters. */
  readonly stood: For<Goal> | null;
  /** An open swarm has answered to these letters, and that is a moment ago. Only the rows go on without
   * the others then. */
  readonly isDue: boolean;
  readonly cut: Cut;
};

export type Light = {
  readonly typed: string;
  readonly address: string;
  readonly act: Act | null;
  /** The swarms that had a line. */
  readonly lines: readonly string[];
  /** In the open swarms, as they were ordered at the letter. Null until they are known. */
  readonly found: readonly Place[] | null;
  /** Of these and of what was asked for beside them, the ones that have a row. It only gets more. */
  readonly shown: readonly Place[];
  /** The members below them, all at once. Null until every open swarm has said whom it has, or has let
   * the others wait for too long. The light goes on waiting for it. */
  readonly called: readonly Place[] | null;
  /** Null until it has come, and as long as it is not decided whether the letters ask for posts. */
  readonly below: 'unasked' | readonly Below[] | null;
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

  const lines = now.swarms.filter(({ hasLine }) => hasLine).map(({ swarm }) => swarm);
  const hasLost = stands?.lines.some((swarm) => !lines.includes(swarm));

  const found = stands?.found ?? foundIn(now);
  const place = stands?.place ?? placeOf(found, now);
  const below = belowIn(place, now);
  const row = whereSheStood(found ?? [], rowsOf(below), now);
  const leads = { found: found ?? (now.isDue ? knownIn(now) : null), place, row: row ?? null };
  // Posts are drawn in one go with the members, and once they stand no free row above them is filled.
  const isFull = stands?.called && rowsOf(stands.below).some(({ kind }) => kind === 'post');
  const cut = isFull ? { ...now.cut, places: 0, members: 0 } : now.cut;
  const shown = shownIn(stands?.found || stands?.called ? stands.shown : null, leads, {
    ...now,
    cut,
  });
  const called = calledIn(stands?.called ?? null, shown, leads, { ...now, cut });
  const isOwed =
    now.swarms.some((swarm) => owes(swarm, now)) ||
    (below === null && now.swarms.some(({ isOpen, hasLine }) => isOpen && hasLine));
  const isRowMissing = row === undefined && isOwed;
  const best = place === 'none' ? below && (rowsOf(below)[0] ?? 'none') : place;
  const first = stands?.first ?? (isRowMissing ? null : best);
  let reached = stands?.reached ?? null;
  if (isNewAct && act?.type === 'reach') reached = act.goal;
  else if (!stands?.first && first) reached ??= row ?? null;

  const rows = { found, shown, called, below };
  const light = { typed, address, act, lines, ...rows, place, first, reached };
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

/** One letter is only the way to the second, unless it leads nowhere. Null until that is known. A single
 * character of another script can be a whole word. */
export const asksPosts = ({ typed, place }: Pick<Light, 'typed' | 'place'>): boolean | null => {
  const letters = lettersOf(typed);
  if (!/^[a-z]$/.test(letters)) return letters !== '';
  return place === null ? null : place === 'none';
};

function foundIn(now: Now): Place[] | null {
  const isMissing = now.swarms.some(({ isOpen, hasLine, topics }) => isOpen && hasLine && !topics);
  return isMissing ? null : knownIn(now);
}

/** Of the open swarms that have said something. */
function knownIn({ typed, hers, pages, swarms }: Now): Place[] | null {
  const open = swarms.filter(({ isOpen }) => isOpen);
  if (open.every(({ topics }) => !topics)) return null;
  return places(typed, { hers, pages, topics: open.flatMap(({ topics }) => topics ?? []) });
}

/** The rows of places. What has one keeps it until the next letter, whatever comes. */
function shownIn(before: readonly Place[] | null, leads: Leads, now: Now): readonly Place[] {
  const { found } = leads;
  if (!found) return [];
  const { older, elsewhere } = answersIn(now);
  const others = elsewhere.slice(0, 1);
  const { places: most, keepsLast } = now.cut;
  const first = before ?? found.slice(0, others[0] && keepsLast ? most - 1 : most);
  const isElsewhere = ({ kind, swarm }: Place) =>
    kind === 'topic' && now.swarms.some((heard) => heard.swarm === swarm && !heard.isOpen);
  const hasRoom = first.length < most && !first.some(isElsewhere);
  const late = found.filter((place) => !first.some((one) => isSame(one, place)));
  return withMore(first, [
    ...[...(hasRoom ? others : []), ...late].slice(0, Math.max(0, most - first.length)),
    // Typed whole, and nothing else leads there: it has a row even below the last place.
    ...older,
    ...[...found, ...others].filter((place) => isLedTo(place, leads)),
  ]);
}

/** The rows of members, below them. All at once, as soon as the open swarms have said whom they have.
 * Null until then. */
function calledIn(
  before: readonly Place[] | null,
  shown: readonly Place[],
  leads: Leads,
  now: Now,
): readonly Place[] | null {
  const isAwaited = now.swarms.some(
    ({ isOpen, hasLine, names }) => isOpen && hasLine && answerIn(names, now) === undefined,
  );
  if (!leads.found || (!before && isAwaited && !now.isDue)) return null;
  const all = members(now.typed, answersIn(now).names, leads.found, shown);
  const first = before ?? all.slice(0, now.cut.members);
  const others = all.filter((one) => !first.some((member) => isSame(member, one)));
  return withMore(first, [
    ...others.slice(0, Math.max(0, now.cut.members - first.length)),
    ...others.filter((member) => isLedTo(member, leads)),
  ]);
}

/** Where the letters lead, and the row she left. Each has a row in any case. */
type Leads = Pick<Light, 'found' | 'place'> & { readonly row: Goal | null };
const isLedTo = (one: Place, { place, row }: Leads) =>
  (row !== null && isSameGoal(one, row)) ||
  (place && place !== 'none' ? isSame(one, place) : false);

/** The same object if there is nothing new. */
function withMore(rows: readonly Place[], more: readonly Place[]): readonly Place[] {
  const isNew = (place: Place, at: number, all: readonly Place[]) =>
    [...rows, ...all.slice(0, at)].every((one) => !isSame(one, place));
  const added = more.filter(isNew);
  return added.length > 0 ? [...rows, ...added] : rows;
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

function belowIn(place: Light['place'], now: Now): Light['below'] {
  const asks = asksPosts({ typed: now.typed, place });
  if (asks === null) return null;
  return asks ? (answerIn(now.below(), now) ?? null) : 'unasked';
}

export const rowsOf = (below: Light['below']): readonly Below[] =>
  below === 'unasked' || !below ? [] : below;

/** What the swarms were asked for and have answered. */
function answersIn(now: Pick<Now, 'typed' | 'swarms'>) {
  const { typed } = now;
  // Her own first.
  const swarms = [true, false].flatMap((open) =>
    now.swarms.filter(({ isOpen }) => isOpen === open),
  );
  const placesOf = (kind: Place['kind'], namesIn: (heard: Heard) => readonly (string | null)[]) =>
    swarms.flatMap((heard) =>
      namesIn(heard).flatMap((name) => (name ? [{ kind, name, swarm: heard.swarm }] : [])),
    );
  return {
    older: placesOf('topic', ({ isOpen, older }) => (isOpen ? [answerIn(older, now) ?? null] : [])),
    elsewhere: elsewhere(
      typed,
      swarms.flatMap(({ isOpen, topics }) => (isOpen ? [] : (topics ?? []))),
    ),
    names: placesOf('member', ({ names }) => answerIn(names, now) ?? []),
  };
}

/** What was found beside the places of the open swarms, as far as it has come. */
function askedFor(found: readonly Place[], now: Now): Place[] {
  const { older, elsewhere, names } = answersIn(now);
  return [...older, ...elsewhere.slice(0, 1), ...members(now.typed, names, found, found)];
}

/** What was found and has no row, topics before members. */
export function othersIn(light: Light, now: Pick<Now, 'typed' | 'swarms'>): Place[] {
  const { elsewhere, names } = answersIn(now);
  const all = [...(light.found ?? []), ...elsewhere, ...names];
  const [called, others] = [true, false].map((isMember) =>
    all.filter(({ kind }) => (kind === 'member') === isMember),
  );
  const rows = [...light.shown, ...(light.called ?? [])];
  return withMore(rows, [...(others ?? []), ...(called ?? [])]).slice(rows.length);
}

/** By its name: she may have followed something in between. Null if she comes from nowhere, and undefined
 * if that row is not there. */
function whereSheStood(
  found: readonly Place[],
  below: readonly Goal[],
  now: Now,
): Goal | null | undefined {
  const stood = answerIn(now.stood, now);
  if (!stood) return null;
  const all = [...found, ...askedFor(found, now), ...below];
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
