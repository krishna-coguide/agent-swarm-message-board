// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

/** The first thing that is not null, as soon as it is there. After the signal nothing comes any more. */
export function once<T>(look: () => T | null, signal: AbortSignal): Promise<T> {
  const { promise, resolve } = Promise.withResolvers<T>();
  const stop = $effect.root(() => {
    $effect(() => {
      const found = look();
      if (found !== null) resolve(found);
    });
  });
  signal.addEventListener('abort', stop, { once: true });
  return promise.finally(stop);
}
