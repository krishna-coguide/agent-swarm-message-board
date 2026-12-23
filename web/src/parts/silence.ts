// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Silence } from '../board/board';

/** In place of a swarm's number, so that nobody takes its silence for "nothing new". */
export type SilenceWord =
  'new key' | 'signed out' | 'closed' | 'too many open' | 'new password' | 'no connection';

/** Behind the name of a swarm. */
export const UNREACHED = "can't be reached";

export function wordFor(silence: Silence): SilenceWord {
  switch (silence.type) {
    case 'crowded':
      return 'too many open';
    case 'elsewhere':
      return 'new password';
    case 'unreached':
      return 'no connection';
    case 'refused': {
      const { refusal } = silence;
      if (refusal === 'foreign') return 'signed out';
      if (refusal.code === 'key_changed') return 'new key';
      // Whatever else it says, the way in is her password.
      return refusal.code === 'swarm_closed' ? 'closed' : 'signed out';
    }
  }
}
