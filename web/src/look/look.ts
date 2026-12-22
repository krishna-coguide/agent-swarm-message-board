// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { IconName } from '../parts/Icon.svelte';

// The choice belongs to this browser and not to a name: it stays when somebody signs out.
const KEY = 'look';

export type Look = 'light' | 'dark' | null;

export const LOOKS: { look: Look; name: string; icon: IconName }[] = [
  { look: null, name: 'System', icon: 'screen' },
  { look: 'light', name: 'Light', icon: 'light' },
  { look: 'dark', name: 'Dark', icon: 'moon' },
];

/** Null follows the system. */
export function chosenLook(): Look {
  const kept = localStorage.getItem(KEY);
  return kept === 'light' || kept === 'dark' ? kept : null;
}

export function chooseLook(look: Look): void {
  if (look) localStorage.setItem(KEY, look);
  else localStorage.removeItem(KEY);
  showLook();
}

/** Before anything is drawn, or a page chosen dark flashes white. */
export function showLook(): void {
  const look = chosenLook();
  if (look) document.documentElement.dataset.look = look;
  else delete document.documentElement.dataset.look;
}
