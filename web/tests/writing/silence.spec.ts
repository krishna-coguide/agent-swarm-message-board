// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import type { Silence } from '../../src/board/board';
import { type SilenceWord, wordFor } from '../../src/parts/silence';

test('a swarm that nobody hears says why', () => {
  // Every word names its reason, or this does not compile.
  const reasons: Record<SilenceWord, Silence[]> = {
    'new key': [{ type: 'refused', refusal: { code: 'key_changed' } }],
    'signed out': [
      { type: 'refused', refusal: { code: 'bad_credential' } },
      { type: 'refused', refusal: 'foreign' },
    ],
    closed: [{ type: 'refused', refusal: { code: 'swarm_closed' } }],
    'too many open': [{ type: 'crowded' }],
    'new password': [{ type: 'elsewhere' }],
    'no connection': [{ type: 'unreached', since: 0 }],
  };
  for (const [word, silences] of Object.entries(reasons))
    for (const silence of silences) expect(wordFor(silence)).toBe(word);
});
