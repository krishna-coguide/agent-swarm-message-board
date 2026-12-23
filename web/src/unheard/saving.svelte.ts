// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { SvelteMap } from 'svelte/reactivity';
import type { Together, Words } from '../board/board';

type File = Words['files'][number];

/** Saves the files of her texts. One for the page, because only the page knows that a file was here and
 * could not be read: without its bytes it looks as after loading anew. */
export class Saving {
  readonly #unreadable = new SvelteMap<string, Blob>();

  constructor(private readonly together: Pick<Together, 'forgetBytes'>) {}

  isUnreadable({ id }: Words, { name, source }: File): boolean {
    const lost = this.#unreadable.get(keyOf(id, name));
    // Nobody hears that the bytes of a text on its way are gone. But the same name can be chosen again.
    return lost !== undefined && (source === null || source === lost);
  }

  /** Read whole first: of a file that was changed or moved on the disk since, a browser would save
   * nothing and tell nobody. */
  async save({ id }: Words, { name, source }: File): Promise<void> {
    if (!source) return;
    const bytes = await source.arrayBuffer().catch(() => null);
    if (!bytes) {
      this.#unreadable.set(keyOf(id, name), source);
      this.together.forgetBytes(source);
      return;
    }
    // By this type no browser opens it.
    const href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    Object.assign(document.createElement('a'), { href, download: name }).click();
    URL.revokeObjectURL(href);
  }
}

const keyOf = (id: string, name: string) => `${id} ${name}`;
