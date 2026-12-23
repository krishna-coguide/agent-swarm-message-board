// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { ComponentProps } from 'svelte';
import type EndLine from '../../src/feeds/EndLine.svelte';

export type Since = ComponentProps<typeof EndLine>['since'];

/** A Wednesday, where she is. */
export const NOW = new Date(2026, 7, 19, 14, 30).getTime();
const at = (month: number, day: number, hour: number, minute = 0): Since => ({
  at: new Date(2026, month - 1, day, hour, minute).getTime(),
});
export const SINCE = {
  today: at(8, 19, 9, 20),
  yesterday: at(8, 18, 23, 50),
  sunday: at(8, 16, 8),
  date: at(8, 2, 8),
  ahead: at(8, 20, 9),
  made: 'made',
  never: null,
} satisfies Record<string, Since>;
export const isSince = (name: string | null): name is keyof typeof SINCE =>
  name !== null && Object.hasOwn(SINCE, name);
