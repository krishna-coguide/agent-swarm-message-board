// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { File } from '../../src/wire';

declare global {
  type PagePost = {
    id: string;
    body: string;
    mentions: string[];
    swarm?: string;
    files?: File[];
  };

  type PagePaper = { text: string; files?: File[] };

  interface Window {
    showPaper(paper: PagePaper): void;
    showPosts(posts: PagePost[]): void;
  }
}
