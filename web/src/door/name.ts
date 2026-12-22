/** What of the typed text can stand in a name, and whether something had to go. */
export function nameIn(typed: string): { name: string; odd: boolean } {
  // Browsers that keep the password fill in `atlas/dana`: the names of two swarms can be the same.
  const own = /\/([^/]+)$/.exec(typed)?.[1] ?? typed;
  const small = own.toLowerCase().replaceAll(' ', '-');
  const name = small.replaceAll(/[^a-z0-9-]/g, '').replace(/^-+/, '');
  return { name, odd: name !== small };
}
