// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import {
  begins,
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
  /** Also with one letter: she has asked for them, or the address says it and she has not typed it. */
  readonly asksAtOnce: boolean;
  readonly isInField: boolean;
  /** Of the open swarms, as far as it has come. */
  readonly hers: Known['hers'];
  readonly pages: Known['pages'];
  /** In the order of the side. */
  readonly swarms: readonly Heard[];
  /** Only looked at if the letters ask for posts, or may well do so in a moment. */
  readonly below: () => For<readonly Below[]> | null;
  /** What she may have meant, null until that can be said. Only looked at if nothing at all is found. */
  readonly near: () => For<readonly Place[]> | null;
  /** What was lit when she left the search for these letters. */
  readonly stood: For<Goal> | null;
  /** One of her swarms has answered to these letters, and that is a moment ago. Rows, light and Enter go on
   * without the others then. */
  readonly isDue: boolean;
  /** How often she has let in what waits. */
  readonly round: number;
  readonly cut: Cut;
};

export type Light = {
  readonly typed: string;
  readonly address: string;
  readonly act: Act | null;
  /** The swarms it was made from. */
  readonly heard: readonly { swarm: string; hasLine: boolean; hasSaid: boolean }[];
  /** In the open swarms, as they were ordered at the letter. Null until they are known. */
  readonly found: readonly Place[] | null;
  /** Of these and of what was asked for beside them, the ones that have a row. */
  readonly shown: readonly Place[];
  /** The members below them. Null until everybody who has to has said whom he has (`calledIn`), or has let the
   * others wait for too long. */
  readonly called: readonly Place[] | null;
  /** Below all else, what has come since the list was drawn. Null until then: it is drawn in one go, once
   * there are members and `below`. She may be about to press what stands, so nothing moves it. */
  readonly late: readonly Place[] | null;
  /** So many of the late ones stand above the posts, or above the way to them. Null as long as that is not
   * there: it comes once nobody can bring a place or a member any more, or she has waited once. */
  readonly above: number | null;
  /** What would be late, but posts stand there, and nobody would see it below them. Exactly these get their
   * rows when she lets them in. */
  readonly waiting: readonly Place[];
  readonly round: number;
  /** The posts, or what she may have meant where nothing at all is found. Null until it has come, and as long
   * as it is not decided whether the letters ask for posts. */
  readonly below: 'unasked' | readonly Goal[] | null;
  /** Whether the letters ask for posts. Null until that is decided, once, whatever comes or goes then. */
  readonly asks: boolean | null;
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
 * that could be it have answered or she has waited once. A swarm that loses its line is not waited for.
 * After Back that is the row she left, if it comes within the same wait. An Enter before that waits, but only
 * as long as she does nothing else and no line drops: the page must not jump minutes later. Asked twice it
 * says the same.
 */
export function follow(before: Light | null, now: Now): Light {
  const { typed, address, act } = now;
  const heard = now.swarms.map((one) => ({
    swarm: one.swarm,
    hasLine: one.hasLine,
    hasSaid: one.topics !== null || answerIn(one.names, now) !== undefined,
  }));
  const standing = before?.typed === typed && before.address === address ? before : null;
  /** Nobody is let in there any more, and nothing of it may stay. Without its line it has still said what it
   * has. */
  const gone = (standing?.heard ?? [])
    .filter(
      ({ swarm, hasSaid }) =>
        !heard.some((one) => one.swarm === swarm && (one.hasSaid || !hasSaid)),
    )
    .map(({ swarm }) => swarm);
  // Then all is decided anew, and yet the rows of the others stay as they stand.
  const stands = gone.length > 0 ? null : standing;
  const isLeft = ({ swarm }: Place) => !gone.includes(swarm);
  const isNewAct = before?.act !== act;
  const isWished = lettersOf(typed) !== '' && now.asksAtOnce;
  const drawn = standing?.late ? drawnIn(standing, isWished, isLeft) : null;
  const hasLost = stands?.heard.some(
    ({ swarm, hasLine }) => hasLine && !heard.some((one) => one.swarm === swarm && one.hasLine),
  );

  const found = stands?.found ?? foundIn(now);
  const known = found ?? (now.isDue ? knownIn(now) : null);
  const place = stands?.place ?? placeOf(known, drawn, now);
  // A letter for which nothing has come when the wait is over asks as well.
  const asks = isWished || (standing?.asks ?? asksPosts({ typed, place }) ?? (now.isDue || null));
  const posts = asks === false ? 'unasked' : asks && postsIn(now);
  const isNothing = place === 'none' && posts?.length === 0;
  const below: Light['below'] = isNothing ? nearIn(now) : posts;
  // She waits only once, also for the posts: they are asked for while the last swarm can still bring a place.
  // Each time, or the page would give them up. Until `asks` is decided nobody sees them.
  if (asks === null && isNothingYet(now)) now.below();
  const row = whereSheStood(found ?? [], rowsOf(below), now);
  const leads = { found: known, place, row: row ?? null };
  const isRowMissing = row === undefined && !now.isDue && canStillCome(below, now);
  // It has its place among the others then, and nothing has to move for it.
  const isHeld = isRowMissing && !stands?.shown.length;
  const isLetIn = drawn !== null && standing?.round !== now.round;
  const letIn = (areMembers: boolean) =>
    isLetIn ? drawn.waiting.filter((place) => isMember(place) === areMembers) : [];
  const shown = drawn
    ? withMore(drawn.shown, letIn(false))
    : isHeld
      ? []
      : shownIn(stands?.shown ?? [], leads, now);
  const called = drawn
    ? withMore(drawn.called, letIn(true))
    : isHeld
      ? null
      : calledIn(shown, below, leads, now);
  const stays = drawn && {
    ...drawn,
    shown,
    called: called ?? [],
    waiting: isLetIn ? [] : drawn.waiting,
  };
  const { late, waiting } = stays
    ? lateIn(stays, leads, now)
    : { late: called && below ? [] : null, waiting: [] };
  const isDecided = now.isDue || !someoneOwes(now);
  const above =
    late && (drawn?.above ?? (below !== 'unasked' ? 0 : isDecided ? late.length : null));
  const isOwed =
    someoneOwes(now) ||
    (below === null && now.swarms.some(({ isOpen, hasLine }) => isOpen && hasLine));
  const best = place === 'none' ? below && (rowsOf(below)[0] ?? 'none') : place;
  // Where nothing was lit, what comes by itself takes no light from anything.
  const lit = stands?.first === 'none' ? null : stands?.first;
  const first: Light['first'] = lit ?? (isRowMissing ? null : best);
  let reached = stands?.reached ?? null;
  if (isNewAct && act?.type === 'reach') reached = act.goal;
  else if (!stands?.first && first) reached ??= row ?? null;
  // The first post has come in the place of the way to them, on which an arrow had led.
  if (reached?.kind === 'search' && below && !rowsOf(below).some(({ kind }) => kind === 'search'))
    reached = rowsOf(below)[0] ?? null;

  const rows = { found, shown, called, below, late, above, waiting, round: now.round };
  const light = { typed, address, act, heard, ...rows, asks, place, first, reached };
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
  const open = now.swarms.filter(({ isOpen }) => isOpen);
  const isMissing = open.some(({ hasLine, topics }) => hasLine && !topics);
  return isMissing || open.every(({ topics }) => !topics) ? null : knownIn(now);
}

/** Of the open swarms that have said something. */
function knownIn({ typed, hers, pages, swarms }: Now): Place[] {
  const topics = swarms.flatMap(({ isOpen, topics }) => (isOpen && topics) || []);
  return places(typed, { hers, pages, topics });
}

/** The rows of places. They stand there with the letter, and further ones come below them. */
function shownIn(before: readonly Place[], leads: Leads, now: Now): readonly Place[] {
  const { found } = leads;
  if (!found) return [];
  const { older, elsewhere } = answersIn(now);
  const others = elsewhere.slice(0, 1);
  const { places: most, keepsLast } = now.cut;
  const first = before.length ? before : found.slice(0, others[0] && keepsLast ? most - 1 : most);
  const hasRoom = first.length < most && !first.some((place) => isElsewhere(place, now));
  const more = found.filter((place) => !first.some((one) => isSame(one, place)));
  return withMore(first, [
    ...[...(hasRoom ? others : []), ...more].slice(0, Math.max(0, most - first.length)),
    // Typed whole, and nothing else leads there: it has a row even below the last place.
    ...older,
    ...[...more, ...others].filter((place) => isLedTo(place, leads)),
  ]);
}

const isElsewhere = ({ kind, swarm }: Place, { swarms }: Now) =>
  kind === 'topic' && swarms.some((heard) => heard.swarm === swarm && !heard.isOpen);

/** The rows of members, below them. Null until the open swarms have said whom they have. All of them have to
 * above posts, where what is late gets no row, their topics as well, and where nothing in the open ones fits. */
function calledIn(
  shown: readonly Place[],
  below: Light['below'],
  leads: Leads,
  now: Now,
): readonly Place[] | null {
  // Not for an old topic of hers: it is asked for only after a rest, and the posts would wait for that.
  const canBring = ({ hasLine, topics, names }: Heard) =>
    hasLine && (topics === null || answerIn(names, now) === undefined);
  const isAwaited = now.swarms.some((heard) =>
    hasPosts(below)
      ? canBring(heard)
      : heard.isOpen && heard.hasLine && answerIn(heard.names, now) === undefined,
  );
  if (!leads.found) return null;
  const all = members(now.typed, answersIn(now).names, leads.found, shown);
  const isInOpen = (place: Place) =>
    now.swarms.some(({ isOpen, swarm }) => isOpen && swarm === place.swarm);
  // The light waits for everybody then, and who comes meanwhile would be late.
  const isUndecided =
    leads.place === null && !askedFor([], now).some(isInOpen) && now.swarms.some(canBring);
  if ((isAwaited || isUndecided) && !now.isDue) return null;
  const led = all.filter((member) => isLedTo(member, leads));
  return withMore(all.slice(0, now.cut.members), led);
}

/** What stands there, without the swarms that have gone. */
function drawnIn(
  { shown, called, late, waiting, below, above }: Light,
  isWished: boolean,
  isLeft: (place: Place) => boolean,
): Drawn {
  const stays = (places: readonly Place[] | null) => (places ?? []).filter(isLeft);
  // The posts come where the way to them stands, below everybody who is there.
  const isBegun = isWished && below === 'unasked';
  const all = late ?? [];
  return {
    ...{ shown: stays(shown), called: stays(called), late: stays(all), waiting: stays(waiting) },
    below: isBegun ? null : below,
    above:
      isBegun || above !== null ? stays(isBegun ? all : all.slice(0, above ?? 0)).length : null,
  };
}

/** The rows, once they are drawn. */
type Drawn = {
  /** Null while posts are on their way below them. */
  readonly below: Light['below'];
  readonly above: Light['above'];
  readonly shown: readonly Place[];
  readonly called: readonly Place[];
  readonly late: readonly Place[];
  readonly waiting: readonly Place[];
};

/** What has come since the list was drawn: at its end, or waiting if posts stand there. */
function lateIn(drawn: Drawn, leads: Leads, now: Now): Pick<Drawn, 'late' | 'waiting'> {
  const { late, waiting } = drawn;
  const since = [...late, ...waiting];
  const standing = [...drawn.shown, ...drawn.called, ...since];
  const { older, elsewhere, names } = answersIn(now);
  const hasOther = standing.some((place) => isElsewhere(place, now));
  const others = elsewhere.slice(0, 1).filter((place) => !hasOther || isLedTo(place, leads));
  const all = withMore(standing, [
    ...(leads.found ?? []),
    ...others,
    ...older,
    ...exactFirst(now.typed, names),
  ]).slice(standing.length);
  // As many of each as there was room for.
  const roomFor = (areMembers: boolean) => {
    const [most, rows] = areMembers
      ? [now.cut.members, drawn.called]
      : [now.cut.places, drawn.shown];
    return most - rows.length - since.filter((place) => isMember(place) === areMembers).length;
  };
  const fits = [false, true].flatMap((areMembers) =>
    all
      .filter((place) => isMember(place) === areMembers)
      .slice(0, Math.max(0, roomFor(areMembers))),
  );
  const isWhole = (place: Place) => older.some((one) => isSame(one, place));
  const more = all.filter(
    (place) => fits.includes(place) || isWhole(place) || isLedTo(place, leads),
  );
  if (more.length === 0) return { late, waiting };
  return drawn.below === null || hasPosts(drawn.below)
    ? { late, waiting: [...waiting, ...more] }
    : { late: [...late, ...more], waiting };
}

const isMember = ({ kind }: Place) => kind === 'member';

/** Where the letters lead, and the row she left. Each has a row also without room for it. */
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

/** If nothing in the open swarms fits, everybody who can has to answer first. But she waits only once: then
 * what has come counts, and if that is nothing, the first that comes. Once the list is drawn, what is late is
 * only led to if she can read in the field that it is. */
function placeOf(found: readonly Place[] | null, drawn: Drawn | null, now: Now): Light['place'] {
  if (!found) return null;
  const standing = drawn && [...drawn.shown, ...drawn.called];
  const isRead = (place: Place) =>
    !standing || begins(place.name, now.typed) || standing.some((one) => isSame(one, place));
  const first = found.find(isRead);
  if (first) return first;
  const isOwed = someoneOwes(now);
  if (isOwed && !now.isDue) return null;
  const best = exactFirst(now.typed, askedFor([], now)).find(isRead);
  if (best) return best;
  // If no open swarm could be asked, that is no decision.
  if (!isOwed)
    return now.swarms.some((swarm) => swarm.isOpen && hasAnswered(swarm, now)) ? 'none' : null;
  const isUnasked = drawn?.below === 'unasked';
  return !isUnasked && rowsOf(postsIn(now)).length > 0 ? 'none' : null;
}

const hasAnswered = ({ isOpen, topics, hasAllTopics, older, names }: Heard, now: Now) =>
  topics !== null &&
  answerIn(names, now) !== undefined &&
  (!isOpen || hasAllTopics || answerIn(older, now) !== undefined);

const owes = (swarm: Heard, now: Now) => swarm.hasLine && !hasAnswered(swarm, now);
const someoneOwes = (now: Now) => now.swarms.some((swarm) => owes(swarm, now));

/** Somebody has answered in full, and neither a place nor a member has come. */
const isNothingYet = (now: Now) =>
  knownIn(now).length === 0 &&
  askedFor([], now).length === 0 &&
  now.swarms.some((swarm) => hasAnswered(swarm, now));

const postsIn = (now: Now) => answerIn(now.below(), now) ?? null;
const nearIn = (now: Now) => answerIn(now.near(), now) ?? null;

const SEARCH = [{ kind: 'search' }] as const;
/** Where no posts are asked for, the way to them. */
export const rowsOf = (below: Light['below']): readonly Goal[] =>
  below === 'unasked' ? SEARCH : (below ?? []);

const hasPosts = (below: Light['below']) => rowsOf(below).some(({ kind }) => kind === 'post');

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
  const rows = [...light.shown, ...(light.called ?? []), ...(light.late ?? [])];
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

/** The row she left. Only its own swarm is asked, whoever else may still owe an answer. */
function canStillCome(below: Light['below'], now: Now): boolean {
  const stood = answerIn(now.stood, now);
  if (!stood) return false;
  if (stood.kind === 'search') return below === null;
  const heard = now.swarms.find(({ swarm }) => swarm === stood.swarm);
  if (!heard?.hasLine) return false;
  return stood.kind === 'post' ? below === null : owes(heard, now);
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
