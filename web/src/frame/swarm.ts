// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

/** One that this browser remembers. */
export type Swarm = {
  name: string;
  /** How many posts are new in it. The open one shows them itself, so there it is 0. */
  news: number | 'many';
};
