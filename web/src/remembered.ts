// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

// What this browser remembers between visits, so that a link or a bare address finds its way. It
// proves nothing: who is signed in, only the server says. Never a key or a password.
//   name/atlas              the name used in atlas
//   last                    the swarm that was open last
//   of/atlas/dana/...       what the window keeps for dana in atlas
//   of/atlas/dana/unsaved   she may have lost the only copy of her password
//   of/atlas/dana/untried   here she made a new password, and nobody has used it
//   of/atlas/dana/refused   since when atlas does not let her in, in ms
//   anywhere/ID             a post begun while no swarm was open; its owner stands in it
// One entry for each swarm: with one list, two tabs that join at the same moment lose one.
const nameKey = (swarm: string) => `name/${swarm}`;
const LAST = 'last';
const REFUSED = 'refused';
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

/** Called whenever the server has said who is signed in to a swarm, open or not. */
export function remember({ swarm, name }: Remembered): void {
  localStorage.removeItem(keyOf(swarm, name, REFUSED));
  const before = localStorage.getItem(nameKey(swarm));
  try {
    localStorage.setItem(nameKey(swarm), name);
  } catch {
    // The browser has no room. She is in all the same. Only another name must not stay: the next
    // welcome would look like somebody else's cookie. Other tabs hear of it as of signing out.
    if (before !== name) localStorage.removeItem(nameKey(swarm));
  }
}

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
  dropAll(keyOf(swarm, name, ''));
  handOn({ swarm, name });
  if (openedLast() === swarm) localStorage.removeItem(LAST);
  // Last, because the other tabs hear of this one.
  localStorage.removeItem(nameKey(swarm));
}

/** A post that belongs to no swarm yet outlives signing out of one: it goes to the next that she is
 * still signed in to, and only its topics were of the one that is left. With the last one it goes. */
function handOn(left: Remembered): void {
  // Without whoever has signed in there by now.
  const others = swarms().filter(({ swarm }) => swarm !== left.swarm);
  const [next] = others;
  for (const { key, begun } of begunBy([left, ...others])) {
    if (!next) localStorage.removeItem(key);
    if (!next || !begun) continue;
    const place = isSame(left, begun.place) ? null : begun.place;
    const owner = isSame(left, begun.owner) ? next : begun.owner;
    try {
      const text = JSON.stringify({ ...begun, owner, place });
      localStorage.setItem(key, text);
    } catch {
      // The browser has no room, and the old one stays.
    }
  }
}

/** Whether such a post would be lost if these sign out and nobody is left, also one that this page cannot
 * read. */
export const hasAnywhere = (names: readonly Remembered[]) => begunBy(names).length > 0;

/** Not of somebody else who will come back, as whatever is kept under another name. */
function begunBy(names: readonly Remembered[]) {
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(ANYWHERE))
    .map((key) => ({ key, begun: parsed(localStorage.getItem(key)) }))
    .filter(({ begun }) => !begun?.owner || names.some((who) => isSame(who, begun.owner)));
}

export function isSame({ swarm, name }: Remembered, other: unknown): boolean {
  const who = (other ?? {}) as Partial<Remembered>;
  return swarm === who.swarm && name === who.name;
}

function parsed(text: string | null): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text ?? '');
    return typeof value === 'object' ? (value as Record<string, unknown> | null) : null;
  } catch {
    return null;
  }
}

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
