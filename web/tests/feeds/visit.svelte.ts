// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { OpenSentence, Presses } from '../../src/feeds/presses.svelte';
import { smallLineOf, spokenLine } from '../../src/feeds/smallLine';

/** She is at an open sentence, and looks at what it brings. */
export class Visit {
  readonly sentence: OpenSentence;
  /** Where `Keep` has led her. */
  readonly kept: string[] = [];
  readonly leave: () => void;

  constructor(presses: Presses, name: string | null) {
    const sentence = presses.of(name);
    if (!sentence) throw new Error('no feed');
    this.sentence = sentence;
    const go = sentence.attend((name) => this.kept.push(name));
    const stop = $effect.root(() => {
      $effect(() => void [this.rows, this.sentence.fitsNothing]);
    });
    this.leave = () => {
      stop();
      go();
    };
  }

  get rows(): number | null {
    const { rows } = this.sentence.shaping;
    return rows && rows !== 'refused' ? rows.length : null;
  }

  get line(): string {
    const now = Math.floor(Date.now() / 1000);
    return spokenLine(smallLineOf(this.sentence.shaping.momentAt(now), now));
  }
}
