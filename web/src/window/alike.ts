// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

/** The names that share the longest beginning with one that nobody has. */
export type Alike = { start: string; names: string[] };

/** One letter says nothing. */
const LEAST_LETTERS = 2;

/** Asks with half of what is left each time: five questions for the longest name. Null if no name
 * begins like it. */
export async function alikeTo(
  typed: string,
  find: (start: string) => Promise<string[]>,
): Promise<Alike | null> {
  const name = typed.toLowerCase();
  let alike: Alike | null = null;
  let [least, most] = [LEAST_LETTERS, name.length];
  while (least <= most) {
    const length = Math.ceil((least + most) / 2);
    const start = name.slice(0, length);
    const names = await find(start);
    if (names.length) {
      alike = { start, names };
      least = length + 1;
    } else {
      most = length - 1;
    }
  }
  return alike;
}
