// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { ANYWHERE, isSame, type Remembered, swarms } from '../remembered';
import { type Check, isNames, isObject, isString, object, orNull } from './checks';
import { isText, parse, type Text, wholeText } from './kept';

/** A New post that was begun while no swarm was open, as this browser keeps it. */
export type Begun = {
  /** Whose it is: one swarm, and her name there. Whoever comes in after her does not find it. */
  owner: Remembered;
  /** Where its topics are, and under which name it was to go out. Null while it has none. */
  place: Remembered | null;
  /** By hash, the swarms whose servers have the file. */
  homes: Record<string, string[]>;
  text: Text;
};
export type Found = Begun & { id: string };

const isHomes: Check<Begun['homes']> = (value): value is Begun['homes'] =>
  isObject(value) && Object.values(value).every(isNames);
const isOwner = object<Remembered>({ swarm: isString, name: isString });
const isBegun = object<Begun>({
  owner: isOwner,
  place: orNull(isOwner),
  homes: isHomes,
  text: isText,
});

export const begunIn = (kept: string | null): Begun | null =>
  parse(kept, isBegun, ({ text, ...rest }) => ({
    homes: {},
    ...rest,
    text: isObject(text) ? wholeText(text) : text,
  }));

/** Of these, the latest first. */
export function begun(names: readonly Remembered[]): Found[] {
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(ANYWHERE))
    .flatMap((key) => {
      const found = begunIn(localStorage.getItem(key));
      return found ? [{ ...found, id: key.slice(ANYWHERE.length) }] : [];
    })
    .filter(({ owner }) => names.some((who) => isSame(who, owner)))
    .map(placed)
    .sort((a, b) => b.text.changedAt - a.text.changedAt);
}

export const isIn = (who: Remembered) =>
  swarms().some(({ swarm, name }) => swarm === who.swarm && name === who.name);

/** Without its place, if she is no longer there under that name. Topics are names in one swarm, and a
 * post by its number too. */
export function placed(found: Found): Found {
  if (found.place && isIn(found.place)) return found;
  const text = { ...found.text, topics: [], new_topics: [], about: null };
  return { ...found, place: null, text };
}
