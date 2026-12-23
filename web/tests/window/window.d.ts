// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Stake } from '../../src/board/stake';
import type { ScriptedBoard } from './scripted.svelte';

declare global {
  interface Window {
    board: ScriptedBoard;
    /** Where a test holds the texts back. */
    holdsTexts?: boolean;
    /** The first so many, or all. */
    letTextsCome: (count?: number) => void;
    /** The second ends in which all of a conversation may still come at once. */
    isLate?: boolean;
    /** What is measured in the head is told only by `measure`. */
    isMeasuredLate?: boolean;
    measure: () => void;
    /** What signing out would lose. */
    stakes?: Stake[];
    /** She has begun a feed. */
    hasFeed?: boolean;
    changedFeeds?: string[];
    /** Without which a text would stay. */
    lostFiles?: string[];
    /** She looks at all of her swarms. */
    isAll?: boolean;
  }
}
