// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

/** A `$derived` does not hear of state that is made while it runs, and a window may well ask for a
 * list and read it in the same one. A root is a place of its own. */
export function apart<Value>(make: () => Value): Value {
  let made: { value: Value } | undefined;
  $effect.root(() => {
    made = { value: make() };
  });
  if (!made) throw new Error('a root runs at once');
  return made.value;
}
