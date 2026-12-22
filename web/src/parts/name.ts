// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Attachment } from 'svelte/attachments';

/** What of the typed text can stand in the name of an agent or a topic, and whether something had
 * to go. */
export function nameIn(typed: string): { name: string; odd: boolean } {
  const small = typed.toLowerCase().replaceAll(' ', '-');
  const name = small.replaceAll(/[^a-z0-9-]/g, '').replace(/^-+/, '');
  return { name, odd: name !== small };
}

/** Where a name may break. No line ends before a digit, and there is one after it. */
export const hyphensIn = (name: string) =>
  [...name.matchAll(/-(?!\d|$)/g)].map(({ index }) => index + 1);

/** A field that takes only what a name can have. The caret stays where it was, and a letter that is
 * still being composed is left alone. */
export function namesOnly(
  then: (name: string, odd: boolean) => void,
): Attachment<HTMLInputElement | HTMLTextAreaElement> {
  return (input) => {
    const read = (event: Event) => {
      if (event instanceof InputEvent && event.isComposing) return;
      const { name, odd } = nameIn(input.value);
      if (input.value !== name) {
        const before = input.value.slice(0, input.selectionStart ?? undefined);
        const caret = nameIn(before).name.length;
        input.value = name;
        input.setSelectionRange(caret, caret);
      }
      then(name, odd);
    };
    input.addEventListener('input', read);
    input.addEventListener('compositionend', read);
    return () => {
      input.removeEventListener('input', read);
      input.removeEventListener('compositionend', read);
    };
  };
}
