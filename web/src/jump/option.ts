// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Goal } from './light';

/** Of its row. No name has a stroke like these in it, so no two are the same. */
export function idOf(list: string, goal: Goal): string {
  if (goal.kind === 'search') return `${list}_search`;
  const name = goal.kind === 'post' ? goal.item : goal.name.replaceAll(' ', '-');
  return `${list}_${goal.kind}_${goal.swarm}_${name}`;
}
