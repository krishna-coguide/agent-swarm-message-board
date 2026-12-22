// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

// A name is shown and never a path, and `<` or `>` would end it in the text. The rest is what the
// server takes in no name: see `limits.ts`.
const FORBIDDEN = /[/\\<>\p{Cc}\u2028\u2029\u{202d}\u{202e}\u{e0000}-\u{e01ef}]/gu;

/** The name a file goes under: like its own, but one that the server takes and no other has. */
export function fileNameFor(
  own: string,
  isTaken: (name: string) => boolean,
  maxChars: number,
): string {
  const plain = own.normalize('NFC').replaceAll(FORBIDDEN, '-').trim();
  const [, stem = 'file', ending = ''] = /^(\.*[^.].*?)(\.[^.\s]{1,12})?$/u.exec(plain) ?? [];
  for (let copy = 1; ; copy += 1) {
    const end = `${copy === 1 ? '' : `-${copy}`}${ending}`;
    const room = maxChars - [...end].length;
    const name = `${[...stem].slice(0, room).join('').trimEnd()}${end}`;
    if (!isTaken(name)) return name;
  }
}

/** New ones for those of `names` that are taken. */
export function otherNames(
  names: readonly string[],
  taken: readonly string[],
  maxChars: number,
): Map<string, string> {
  const given = new Map<string, string>();
  for (const name of names.filter((name) => taken.includes(name))) {
    const all = [...taken, ...names, ...given.values()];
    given.set(
      name,
      fileNameFor(name, (other) => all.includes(other), maxChars),
    );
  }
  return given;
}
