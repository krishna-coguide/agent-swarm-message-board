// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Block } from './tree';

/** What stands drawn on the page now, by its swarm, names, files and source, and no longer than that.
 * A comment is made anew when it is stored or let in. Until it is read again it stands as before. */
export const onPage = new Map<string, Block[]>();
