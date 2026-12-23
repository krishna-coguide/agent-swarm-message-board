// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board, DraftFile } from '../../src/board/board';
import type { LiveTogether } from '../../src/board/together.svelte';
import type { LiveSession } from '../../src/board/session.svelte';
import type { Uplink, Uploads } from '../../src/board/uploads.svelte';
import type { Moving } from '../../src/frame/moving.svelte';

declare global {
  interface Window {
    session: LiveSession;
    uplink: Uplink;
    uploads: Uploads;
    /** What it keeps. */
    draft: {
      body: string;
      files: readonly DraftFile[];
      changedAt: number | null;
      catchUp(): boolean;
    };
    /** A text that came back with a draft, or a new one without files. */
    openUploads(files: DraftFile[]): void;
    /** What another tab has. */
    openBoard(): Board;
    /** Of the page with several swarms. */
    together: LiveTogether;
    /** She goes away from the sentence of a feed. */
    leave?: () => void;
    /** The topics that move in all of them. */
    moving: Moving;
    Moving: typeof Moving;
  }
}
