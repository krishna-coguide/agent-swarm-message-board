// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board, DraftFile } from '../../src/board/board';
import type { LiveSession } from '../../src/board/session.svelte';
import type { Uplink, Uploads } from '../../src/board/uploads.svelte';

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
      look(): boolean;
    };
    /** A text that came back with a draft, or a new one without files. */
    openUploads(files: DraftFile[]): void;
    /** What another tab has. */
    openBoard(): Board;
  }
}
