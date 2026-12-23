// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

// What this browser remembers between visits, so that a link or a bare address finds its way. It
// proves nothing: who is signed in, only the server says. Never a key or a password.
//   name/atlas              the name used in atlas
//   last                    the swarm that was open last
//   of/atlas/dana/...       what the window keeps for dana in atlas
//   of/atlas/dana/in        she was let in to atlas and has not signed out there, whoever came since. A
//                           value of its own for each time at the door, empty from an older page
//   of/atlas/dana/unsaved   she may have lost the only copy of her password
//   of/atlas/dana/untried   here she made a new password, and nobody has used it
//   of/atlas/dana/refused   since when atlas does not let her in, in ms
//   of/atlas/dana/anywhere/ID   the post with this ID is hers, and its topics if it is to go to atlas
//   anywhere/ID             a post begun while no swarm was open; it names nobody
// One entry for each swarm: with one list, two tabs that join at the same moment lose one.
const nameKey = (swarm: string) => `name/${swarm}`;
const LAST = 'last';
const REFUSED = 'refused';
const IN = 'in';
export const ANYWHERE = 'anywhere/';

/** Everything kept for a name stands under such a key, or signing out would leave it behind. It stays
 * when another name signs in: only its author clears it. */
export const keyOf = (swarm: string, name: string, what: string) => `of/${swarm}/${name}/${what}`;

export type Remembered = { swarm: string; name: string };

export function swarms(): Remembered[] {
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(nameKey('')))
    .sort()
    .map((key) => ({
      swarm: key.slice(nameKey('').length),
      name: localStorage.getItem(key) ?? '',
    }));
}

/** The swarm that was open last, or another one if she has signed out of it. */
export function openedLast(): string | null {
  return localStorage.getItem(LAST) ?? swarms()[0]?.swarm ?? null;
}

/** Called whenever the server has said who is signed in to a swarm, open or not. `isAnew`: at the door,
 * just now. */
export function remember({ swarm, name }: Remembered, isAnew = false): void {
  localStorage.removeItem(keyOf(swarm, name, REFUSED));
  const before = localStorage.getItem(nameKey(swarm));
  try {
    // First, so that it says so too where there is room for this and not for the name.
    if (isAnew || signInOf({ swarm, name }) === null)
      localStorage.setItem(keyOf(swarm, name, IN), crypto.randomUUID());
    localStorage.setItem(nameKey(swarm), name);
  } catch {
    // The browser has no room. She is in all the same. Only another name must not stay: the next
    // welcome would look like somebody else's cookie. Other tabs hear of it as of signing out.
    if (before !== name) localStorage.removeItem(nameKey(swarm));
  }
}

/** Tells one sign-in from the next. Null once she has signed out, or if there was no room for it. */
export const signInOf = ({ swarm, name }: Remembered): string | null =>
  localStorage.getItem(keyOf(swarm, name, IN));

/** She is in, and looks at this one. */
export function rememberOpen(swarm: string): void {
  try {
    localStorage.setItem(LAST, swarm);
  } catch {
    // The browser has no room, and the bare address opens the one before.
  }
}

/** Only after the server has answered the signing out: until then the cookie is still there. */
export function forget({ swarm, name }: Remembered): void {
  // First, or another tab would take a text that goes now for one that was taken back.
  localStorage.removeItem(keyOf(swarm, name, IN));
  dropAll(keyOf(swarm, name, ''));
  if (openedLast() === swarm) localStorage.removeItem(LAST);
  // Last, because the other tabs hear of this one.
  localStorage.removeItem(nameKey(swarm));
  clearLeft({ swarm, name });
}

/** A post that belongs to no swarm yet. False if the browser has no room. */
export function keepAnywhere(id: string, text: string): boolean {
  try {
    localStorage.setItem(ANYWHERE + id, text);
    return true;
  } catch {
    return false;
  }
}

export const dropAnywhere = (id: string): void => localStorage.removeItem(ANYWHERE + id);

/** Beside a pointer: the files that the server there has. */
export const FILES = '/files';

/** Which names point to which post that belongs to no swarm yet. The post itself names nobody, so that
 * nothing of a swarm is left in it after signing out there, and nobody has to write it then: another tab
 * may have sent it by now, and it would lie there again. */
export function pointers(): { id: string; who: Remembered; key: string }[] {
  return Object.keys(localStorage).flatMap((key) => {
    const [of, swarm = '', name = '', what, id, more] = key.split('/');
    return of === 'of' && `${what}/` === ANYWHERE && id !== undefined && more === undefined
      ? [{ id, who: { swarm, name }, key }]
      : [];
  });
}

/** With no post there any more, and none on its way that would come back to it. */
export function dropPointers(id: string): void {
  if (localStorage.getItem(ANYWHERE + id) !== null) return;
  for (const { key } of pointers().filter((one) => one.id === id)) {
    localStorage.removeItem(key);
    localStorage.removeItem(key + FILES);
  }
}

/** She has signed out herself, and has not been in since, whoever stands there now. While her own name does
 * she has not: a tab from before an update writes it without the mark, and there may be no room for that. */
export const hasLeft = ({ swarm, name }: Remembered): boolean =>
  signInOf({ swarm, name }) === null && localStorage.getItem(nameKey(swarm)) !== name;

/** In every tab that hears of her signing out: something can have been written in that same moment, and of
 * two tabs that leave the last two swarms each still sees the pointer of the other. A tab that has slept
 * hears of it late, and must not take what she has begun since. A pointer to nothing is no reason to drop
 * it: a post is written after its pointers. */
export function clearLeft(who: Remembered): void {
  if (hasLeft(who)) dropAll(keyOf(who.swarm, who.name, ''));
  const pointed = new Set(pointers().map(({ id }) => ANYWHERE + id));
  for (const key of Object.keys(localStorage))
    if (key.startsWith(ANYWHERE) && !pointed.has(key)) localStorage.removeItem(key);
}

/** Whether such a post goes if these sign out, also one that this page cannot read. */
export function losesAnywhere(leaving: readonly Remembered[]): boolean {
  const staying = pointers().filter(({ who }) => !leaving.some((one) => isSame(one, who)));
  const kept = new Set(staying.map(({ id }) => ANYWHERE + id));
  return Object.keys(localStorage).some((key) => key.startsWith(ANYWHERE) && !kept.has(key));
}

export const isSame = (one: Remembered, other: Remembered): boolean =>
  one.swarm === other.swarm && one.name === other.name;

type Mark = 'unsaved' | 'untried';

export function mark({ swarm, name }: Remembered, what: Mark, stands: boolean): void {
  try {
    if (stands) localStorage.setItem(keyOf(swarm, name, what), '');
    else localStorage.removeItem(keyOf(swarm, name, what));
  } catch {
    // The browser has no room, and she is not asked.
  }
}

export const isMarked = ({ swarm, name }: Remembered, what: Mark): boolean =>
  localStorage.getItem(keyOf(swarm, name, what)) !== null;

/** The first time counts, whichever tab has seen it. */
export function markRefused({ swarm, name }: Remembered): void {
  const key = keyOf(swarm, name, REFUSED);
  if (localStorage.getItem(key) !== null) return;
  try {
    localStorage.setItem(key, String(Date.now()));
  } catch {
    // The browser has no room, and each day is the first.
  }
}

/** In ms. Null if it is not known. */
export const refusedSince = ({ swarm, name }: Remembered): number | null =>
  Number(localStorage.getItem(keyOf(swarm, name, REFUSED))) || null;

/** Calls when another tab has signed out of the swarm. Returns what ends the listening. */
export function onForgotten(swarm: string, then: () => void): () => void {
  const listen = (event: StorageEvent) => {
    // The key is null when the whole storage was cleared.
    if (event.key === null || (event.key === nameKey(swarm) && event.newValue === null)) then();
  };
  window.addEventListener('storage', listen);
  return () => window.removeEventListener('storage', listen);
}

/** Calls when another tab has signed in to a swarm or out of it, there with the name that has left, and
 * out of every one with null. Returns what ends the listening. */
export function onRemembered(
  then: (swarm: string | null, isIn: boolean, left: string | null) => void,
): () => void {
  const listen = ({ key, newValue, oldValue }: StorageEvent) => {
    if (key === null) then(null, false, null);
    else if (key.startsWith(nameKey('')))
      then(key.slice(nameKey('').length), newValue !== null, oldValue);
  };
  window.addEventListener('storage', listen);
  return () => window.removeEventListener('storage', listen);
}

function dropAll(start: string): void {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(start)) localStorage.removeItem(key);
  }
}
