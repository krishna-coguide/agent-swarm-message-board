// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { MediaQuery } from 'svelte/reactivity';

/** A device that lies in a pocket sleeps, and then nothing goes out by itself. */
export const sleeps = new MediaQuery('(hover: none) and (pointer: coarse)');
