// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { Post } from './post';
import type { Block } from './tree';

/** `files` are the names of those that go with the post. `isPaper`: the text is one of them. */
export type Question = { body: string; mentions: string[]; files: string[]; isPaper?: boolean };
/**
 * 'ready' comes once, when the file has loaded, and 'done' after each question. Before it come
 * the trees that can be drawn, the better one last: without colours, then with them. None means:
 * show the source.
 */
export type Answer = Block[] | 'ready' | 'done';

function answer(message: Answer): void {
  postMessage(message);
}

function read({ body, mentions, files, isPaper }: Question): void {
  const post = new Post(body, mentions, files, isPaper);
  answer(post.blocks);
  if (post.namesLanguage) {
    // Some grammars take minutes for text that is no code. The page has a copy of the plain
    // tree, so this one can change.
    post.colourCode();
    answer(post.blocks);
  }
}

onmessage = ({ data }: MessageEvent<Question>) => {
  try {
    try {
      read(data);
    } catch (error) {
      if (error instanceof RangeError) throw error;
      // Now and then Firefox says "too much recursion" at a regular expression on a short text, in
      // about 1 of 600 readings of a post with 16,000 pieces of code, and not the next time.
      read(data);
    }
  } catch {
    // Past a bound, or too deep for marked or a grammar. What was answered so far stands.
  }
  answer('done');
};

answer('ready');
