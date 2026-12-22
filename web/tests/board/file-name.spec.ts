// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { fileNameFor } from '../../src/board/fileName';

test('a file gets a name that the server takes, as near to its own as can be', () => {
  const long = 'a'.repeat(200);
  const names: [own: string, name: string, ...taken: string[]][] = [
    ['hours.png', 'hours.png'],
    ['hours.png', 'hours-2.png', 'hours.png'],
    ['hours.png', 'hours-3.png', 'hours.png', 'hours-2.png'],
    ['Makefile', 'Makefile-2', 'Makefile'],
    ['.env', '.env-2', '.env'],
    ['../a\\b<c>.png', '..-a-b-c-.png'],
    ['gnp.\u202eexe', 'gnp.-exe'],
    ['two\nlines\u2028.md', 'two-lines-.md'],
    // As a Mac writes it, and as everybody else does.
    ['u\u0308ber.png', '\u00fcber.png'],
    [' shot .png ', 'shot.png'],
    [`${long}.png`, `${'a'.repeat(116)}.png`],
    [`${long}.png`, `${'a'.repeat(114)}-2.png`, `${'a'.repeat(116)}.png`],
    ['\u{1f426}'.repeat(150), '\u{1f426}'.repeat(120)],
    ...['', '.', '..', '  '].map((own): [string, string] => [own, 'file']),
  ];
  for (const [own, name, ...taken] of names) {
    expect(fileNameFor(own, (other) => taken.includes(other), 120)).toBe(name);
  }
});
