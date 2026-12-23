// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Attachment } from 'svelte/attachments';
import { SvelteSet } from 'svelte/reactivity';
import { type Followed, keyOf } from './followed';

const isFeed = ({ source }: Followed) => source.type === 'subscription';

/** A feed of hers asks for its number once its row has been in sight, and keeps it from then on. Of twenty
 * each would ask as soon as the page opens. */
export class Seen {
  private readonly keys = new SvelteSet<string>();

  mayAsk(one: Followed): boolean {
    return !isFeed(one) || this.keys.has(keyOf(one));
  }

  watch(one: Followed): Attachment | false {
    if (!isFeed(one)) return false;
    return (row) => {
      const watcher = new IntersectionObserver((entries) => {
        if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
        this.keys.add(keyOf(one));
        watcher.disconnect();
      });
      watcher.observe(row);
      return () => watcher.disconnect();
    };
  }
}
