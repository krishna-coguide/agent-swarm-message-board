// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { createContext } from 'svelte';
import { createSubscriber } from 'svelte/reactivity';

const TICK_MS = 10_000;

/** The time in Unix seconds, for everything that says how long ago it was. It ticks only while
 * something shows it. */
export function followClock(): () => number {
  const follow = createSubscriber((update) => {
    const timer = setInterval(update, TICK_MS);
    return () => clearInterval(timer);
  });
  return () => {
    follow();
    return Math.floor(Date.now() / 1000);
  };
}

export const [getNow, setNow] = createContext<() => number>();
