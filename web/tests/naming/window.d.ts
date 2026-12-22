// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Opened } from './world.svelte';

declare global {
  interface Window {
    opened: Opened;
  }
}
