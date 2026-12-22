// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board } from '../board/board';
import { unturned } from '../markdown/hidden';
import type { File, Item } from '../wire';
import { isReadable } from './shown';

export type Opened = {
  /** The post or comment it goes with. */
  owner: Item;
  file: File;
  /** What the post is called. */
  title: string;
};

/** The file `at` of an item, from 1. Null if there is none that can be read: then its post stands there. */
export function openedAt(board: Board, item: number, at: number): Opened | null {
  const { post, parts } = board.thread(item);
  if (!post || post === 'gone') return null;
  const owner = [post, ...parts].find((one) => 'item' in one && one.item === item);
  if (!owner || !('author' in owner)) return null;
  const file = owner.files[at - 1];
  if (!file || !isReadable(file)) return null;
  return { owner, file, title: post.kind.type === 'post' ? unturned(post.kind.title) : '' };
}
