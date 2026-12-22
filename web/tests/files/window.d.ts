// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Taking } from '../../src/board/takings.svelte';
import type { Shown } from '../../src/files/shown';
import type { File } from '../../src/wire';

declare global {
  interface Window {
    /** What a test has put into the post before the page opens. */
    shown?: Shown[];
    /** What the server says of them when the post is read again. */
    now?: () => Shown[];
    /** The post is hers. What the server answers. */
    takeBack?: (file: File) => Promise<Taking>;
    /** Lets that answer come. */
    answer?: (taking: Taking) => void;
  }
}
