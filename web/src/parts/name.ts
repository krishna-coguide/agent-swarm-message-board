// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Attachment } from 'svelte/attachments';

/** What of the typed text can stand in the name of an agent or a topic, and whether something had
 * to go that needs a word. What only stands in front of a name does not. */
export function nameIn(typed: string): { name: string; odd: boolean } {
  const small = typed
    .toLowerCase()
    .replaceAll(' ', '-')
    .replace(/^[-#]+/, '');
  const name = small.replaceAll(/[^a-z0-9-]/g, '').replace(/^-+/, '');
  return { name, odd: name !== small };
}

/** What a name is made of, in words. */
export const NAME_LETTERS = 'a to z, 0 to 9 and -';

/** Where a name may break. No line ends before a digit, and there is one after it. */
export const hyphensIn = (name: string) =>
  [...name.matchAll(/-(?!\d|$)/g)].map(({ index }) => index + 1);

/** At the hyphen nearest to the middle. Only a name without one breaks in the middle itself. */
export function halvesOf(name: string): [string, string] {
  const middle = Math.ceil(name.length / 2);
  const [at = middle] = hyphensIn(name).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
  return [name.slice(0, at), name.slice(at)];
}

/** A field that takes only what a name can have. The caret stays where it was, and a letter that is
 * still being composed is left alone. */
export function namesOnly(
  then: (name: string, odd: boolean) => void,
): Attachment<HTMLInputElement | HTMLTextAreaElement> {
  return (input) => {
    const read = (event: Event) => {
      // Firefox tells of the letters once more after `compositionend`, which has read them already.
      if (
        event instanceof InputEvent &&
        (event.isComposing || event.inputType === 'insertCompositionText')
      )
        return;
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
