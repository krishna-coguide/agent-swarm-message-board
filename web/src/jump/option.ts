// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { type Goal, isSameGoal } from './light';

/** Of its row. No name has a stroke like these in it, so no two are the same. */
export function idOf(list: string, goal: Goal): string {
  if (goal.kind === 'search') return `${list}_search`;
  const name = goal.kind === 'post' ? goal.item : goal.name.replaceAll(' ', '-');
  return `${list}_${goal.kind}_${goal.swarm}_${name}`;
}

/** What makes a link of any kind a row that the field leads to: the caret stays there. */
export const optionOf = (list: string, goal: Goal, lit: Goal | null) =>
  ({
    id: idOf(list, goal),
    role: 'option',
    tabindex: -1,
    'aria-selected': lit !== null && isSameGoal(goal, lit),
  }) as const;
