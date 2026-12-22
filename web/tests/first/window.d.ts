// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Seat } from '../../src/first/seat';
import type { Data } from '../window/scripted.svelte';

declare global {
  interface Window {
    /** `from` is her seat at the door, if she comes from there. */
    start?: Partial<Data> & { from?: Seat };
  }
}
