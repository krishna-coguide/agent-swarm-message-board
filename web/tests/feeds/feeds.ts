// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import examples from '../../../crates/wire/examples.json' with { type: 'json' };
import { countOf, isNothing, NOTHING, plus, without } from '../../src/feeds/parts';
import type { Step } from '../../src/feeds/press';
import type { Follows, Refusal } from '../../src/wire';

const refusal = (problem: 'empty' | 'too_many'): Refusal => ({
  code: 'invalid',
  field: 'subscription',
  problem,
});

/** Does what the server does, and refuses what it refuses. */
export class Feeds extends Map<string, Follows> {
  /** What the feed holds then, null if there is none. */
  answer({ name, ...call }: Step): Follows | Refusal | null {
    const held = this.get(name);
    if (call.type === 'subscribe') {
      if (isNothing(call.add)) return refusal('empty');
      const holds = plus(held ?? NOTHING, call.add);
      if (countOf(holds) > examples.limits.subscription_max_parts) return refusal('too_many');
      this.set(name, holds);
      return holds;
    }
    if (!held) return null;
    if (call.remove.type === 'whole') {
      this.delete(name);
      return null;
    }
    const holds = without(held, call.remove);
    if (isNothing(call.remove) || isNothing(holds)) return refusal('empty');
    this.set(name, holds);
    return holds;
  }
}
