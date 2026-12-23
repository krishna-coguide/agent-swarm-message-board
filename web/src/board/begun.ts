// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import {
  ANYWHERE,
  dropAnywhere,
  dropPointers,
  FILES,
  isSame,
  keepAnywhere,
  keyOf,
  pointers,
  type Remembered,
  swarms,
} from '../remembered';
import { isCount, isNames, isObject, object, orNull } from './checks';
import { isText, laterThan, parse, type Text, wholeText } from './kept';

/** A New post that was begun while no swarm was open. This browser keeps its words by themselves, and
 * under each of her names a pointer to them. */
export type Found = {
  id: string;
  /** Who points to it: every name she was in with when she began it, and where its topics were. The
   * first one decides: only while it is in does anybody find the text. */
  names: readonly Remembered[];
  /** Where its topics are, and under which name it was to go out. Null while it has none. */
  place: Remembered | null;
  /** By hash, the swarms whose servers have the file. */
  homes: Record<string, string[]>;
  text: Text;
};

type Pointer = {
  /** When it was made, in ms. */
  since: number;
  topics: string[];
  new_topics: string[];
  about: number | null;
};
const NO_PLACE = { topics: [], new_topics: [], about: null };
const isPointer = object<Pointer>({
  since: isCount,
  topics: isNames,
  new_topics: isNames,
  about: orNull(isCount),
});
const isFiles = object({ files: isNames });
const isKept = object({ text: isText });
type Pointed = {
  who: Remembered;
  to: Pointer;
  /** By hash, those that its server has. They stand by themselves: one can be there in the same moment as
   * another tab chooses another place. */
  files: string[];
};

/** By the ID of the text, the one that has pointed longest first. */
function pointed(): Map<string, Pointed[]> {
  const bare: Pointer = { since: 0, ...NO_PLACE };
  const all = pointers().map(({ id, who, key }) => {
    const to = parse(localStorage.getItem(key), isPointer, (kept) => ({ ...bare, ...kept }));
    const files = parse(localStorage.getItem(key + FILES), isFiles)?.files ?? [];
    return { id, who, to: to ?? bare, files };
  });
  all.sort((a, b) => a.to.since - b.to.since || (a.who.swarm < b.who.swarm ? -1 : 1));
  return Map.groupBy(all, ({ id }) => id);
}

const isPlace = ({ to }: Pointed) => to.topics.length + to.new_topics.length > 0;

function foundAt(id: string, kept: string | null, from: readonly Pointed[]): Found | null {
  const text = parse(kept, isKept, ({ text }) => ({
    text: isObject(text) ? wholeText(text) : text,
  }))?.text;
  if (!text) return null;
  // Two tabs can have chosen one each in the same moment. Then she chooses again.
  const [place, ...others] = from.filter(isPlace);
  const to = others.length === 0 ? place?.to : undefined;
  const { topics, new_topics, about } = to ?? NO_PLACE;
  const homes: Found['homes'] = {};
  for (const { who, files } of from)
    for (const file of files) homes[file] = [...(homes[file] ?? []), who.swarm];
  return {
    id,
    names: from.map(({ who }) => who),
    place: (to && place?.who) ?? null,
    homes,
    text: { ...text, topics, new_topics, about },
  };
}

/** What stands under this ID, or stood there when another tab wrote `kept`. */
export const begunAt = (id: string, kept = localStorage.getItem(ANYWHERE + id)): Found | null =>
  foundAt(id, kept, pointed().get(id) ?? []);

/** Of these, the latest first. */
export function begun(names: readonly Remembered[]): Found[] {
  return [...pointed()]
    .flatMap(([id, from]) => foundAt(id, localStorage.getItem(ANYWHERE + id), from) ?? [])
    .filter((found) => isFoundBy(names, found))
    .map(placed)
    .sort((a, b) => b.text.changedAt - a.text.changedAt);
}

export const isFoundBy = (names: readonly Remembered[], { names: [first] }: Found): boolean =>
  first !== undefined && names.some((who) => isSame(who, first));

/** Only what has changed: what this tab has read may be gone by now in another one, and must not come back
 * for nothing. False if this browser has no room. */
function write(key: string, value: object): boolean {
  const kept = JSON.stringify(value);
  if (localStorage.getItem(key) === kept) return true;
  try {
    localStorage.setItem(key, kept);
    return true;
  } catch {
    return false;
  }
}

/** The pointers come first, or a crash in between would leave words that are nobody's, and topics go from
 * one swarm before they stand in another. False if this browser has no room for all of it. */
export function keepBegun({ id, names, place, homes, text }: Found): boolean {
  const from = pointed().get(id) ?? [];
  const now = laterThan(Math.max(0, ...from.map(({ to }) => to.since)));
  const point = (who: Remembered, topics: Omit<Pointer, 'since'>): boolean => {
    const known = from.find((one) => isSame(one.who, who));
    const key = keyOf(who.swarm, who.name, ANYWHERE + id);
    const there = Object.keys(homes).filter((file) => homes[file]?.includes(who.swarm));
    const files = [...new Set([...(known?.files ?? []), ...there])];
    // Taken back it is seen where she has pressed, whoever is in at the others by now.
    const [first] = from;
    const isFirst = first && names[0] && isSame(who, names[0]) && !isSame(who, first.who);
    const since = isFirst
      ? 0
      : (known?.to.since ?? now + names.findIndex((one) => isSame(one, who)));
    const isKept = write(key, { since, ...topics });
    return isKept && (files.length === 0 || write(key + FILES, { files }));
  };
  const { topics, new_topics, about, ...words } = text;
  const others = (from.length > 0 ? from.map(({ who }) => who) : names).filter(
    (who) => !place || !isSame(who, place),
  );
  if (!others.every((who) => point(who, NO_PLACE))) return false;
  if (place && !point(place, { topics, new_topics, about })) {
    // Loaded anew, she must not stand at topics that she has left. Without any it is smaller.
    point(place, NO_PLACE);
    return false;
  }
  const kept = JSON.stringify({ text: words });
  return localStorage.getItem(ANYWHERE + id) === kept || keepAnywhere(id, kept);
}

/** The words first: a pointer to nothing is nothing. `isOnItsWay`: its swarm may not take it, and then only
 * the pointers know whose it was. They go with the letter. */
export function dropBegun(id: string, isOnItsWay: boolean): void {
  dropAnywhere(id);
  if (!isOnItsWay) dropPointers(id);
}

/** Whose it was, also once only the letter has its words. */
export const namesOf = (id: string): Remembered[] =>
  (pointed().get(id) ?? []).map(({ who }) => who);

export const isIn = (who: Remembered) =>
  swarms().some(({ swarm, name }) => swarm === who.swarm && name === who.name);

/** Without its place, if she is no longer there under that name. Topics are names in one swarm, and a
 * post by its number too. */
export function placed(found: Found): Found {
  if (found.place && isIn(found.place)) return found;
  return { ...found, place: null, text: { ...found.text, ...NO_PLACE } };
}
