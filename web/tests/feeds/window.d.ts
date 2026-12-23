// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { BegunSentence } from '../../src/feeds/begunSentence.svelte';
import type { carryOut } from '../../src/feeds/carryOut';
import type { Press } from '../../src/feeds/press';
import type { AtFeed } from './atFeed.svelte';
import type { Listed } from './listed.svelte';
import type { Shaped } from './shaped.svelte';
import type { Visit } from './visit.svelte';

declare global {
  interface Window {
    /** On the board of the page. */
    carryOut(press: Press): ReturnType<typeof carryOut>;
    /** Hers in this tab, and it listens. */
    beginSentence(): BegunSentence;
    sentence: BegunSentence;
    /** At what one of her feeds brings. Null: at the whole swarm. */
    lookAt(feed: string | null): Listed;
    listed: Listed;
    countLikeSide(feed: string): void;
    readIn(feed: string): AtFeed;
    atFeed: AtFeed;
    Shaped: typeof Shaped;
    shaped: Shaped;
    Visit: typeof Visit;
    visit: Visit;
  }
}
