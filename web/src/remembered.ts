// What this browser remembers between visits, so that a link or a bare address finds its way. It
// proves nothing: who is signed in, only the server says. Never a key or a password.
//   name/atlas              the name used in atlas
//   last                    the swarm that was open last
//   of/atlas/dana/...       what the window keeps for dana in atlas
//   of/atlas/dana/unsaved   she may have lost the only copy of her password
//   of/atlas/dana/untried   here she made a new password, and nobody has used it
// One entry for each swarm: with one list, two tabs that join at the same moment lose one.
const nameKey = (swarm: string) => `name/${swarm}`;
const LAST = 'last';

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

export function openedLast(): string | null {
  return localStorage.getItem(LAST);
}

/** Called whenever the server has said who is signed in to the swarm that is open. */
export function remember({ swarm, name }: Remembered): void {
  const before = localStorage.getItem(nameKey(swarm));
  try {
    localStorage.setItem(nameKey(swarm), name);
    localStorage.setItem(LAST, swarm);
  } catch {
    // The browser has no room. She is in all the same. Only another name must not stay: the next
    // welcome would look like somebody else's cookie. Other tabs hear of it as of signing out.
    if (before !== name) localStorage.removeItem(nameKey(swarm));
  }
}

/** Only after the server has answered the signing out: until then the cookie is still there. */
export function forget({ swarm, name }: Remembered): void {
  dropAll(keyOf(swarm, name, ''));
  if (openedLast() === swarm) localStorage.removeItem(LAST);
  // Last, because the other tabs hear of this one.
  localStorage.removeItem(nameKey(swarm));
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

/** Calls when another tab has signed out of the swarm. Returns what ends the listening. */
export function onForgotten(swarm: string, then: () => void): () => void {
  const listen = (event: StorageEvent) => {
    // The key is null when the whole storage was cleared.
    if (event.key === null || (event.key === nameKey(swarm) && event.newValue === null)) then();
  };
  window.addEventListener('storage', listen);
  return () => window.removeEventListener('storage', listen);
}

/** Calls when another tab has signed in to a swarm or out of it, out of every one with null. Returns
 * what ends the listening. */
export function onRemembered(then: (swarm: string | null, isIn: boolean) => void): () => void {
  const listen = ({ key, newValue }: StorageEvent) => {
    if (key === null) then(null, false);
    else if (key.startsWith(nameKey(''))) then(key.slice(nameKey('').length), newValue !== null);
  };
  window.addEventListener('storage', listen);
  return () => window.removeEventListener('storage', listen);
}

function dropAll(start: string): void {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(start)) localStorage.removeItem(key);
  }
}
