// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { LIMITS } from '../board/contract';
import type { SentUploads, UploadState } from '../board/uploads.svelte';
import { sizeOf } from '../files/shown';

type Listed = { upload: { name: string }; state: UploadState };
type Swarm = { swarm: string; me: string; offlineSince: number | null; isCrowded: boolean };

/** Why a text with these files cannot go yet, or null. First what she has to do something about: a
 * file on its way needs only time. Without a swarm none is on its way. */
export function filesProblem(
  { list: shown, adding, isCrowdedOut }: Pick<SentUploads, 'list' | 'adding' | 'isCrowdedOut'>,
  to: Swarm | null,
): string | null {
  const list: Listed[] = [...shown, ...adding];
  const named = (wanted: UploadState) => list.find(({ state }) => state === wanted)?.upload.name;
  const large = named('too_large');
  if (large) return `${large} is too large. At most ${sizeOf(LIMITS.file_max_bytes)}.`;
  const empty = named('empty');
  if (empty) return `${empty} is empty. Take it out.`;
  const over = list.length - LIMITS.item_max_files;
  if (over > 0)
    return `More than ${LIMITS.item_max_files} files. Take ${over === 1 ? 'one' : over} out.`;
  const gone = named('gone');
  if (gone) return `${gone} is no longer here.`;
  const failed = named('failed');
  if (failed) return `${failed} did not get through.`;
  const coming = list.filter(({ state }) => state === 'waiting' || state === 'sending');
  const [first] = coming;
  if (!first || !to) return null;
  const { swarm, me, offlineSince, isCrowded } = to;
  const isOne = coming.length === 1;
  // Its own line, or hers.
  if (isCrowded || (isCrowdedOut && offlineSince === null))
    return `${swarm} is open ten times as ${me}. ${isOne ? 'The file goes on' : 'The files go on'} as soon as one is closed.`;
  if (offlineSince !== null)
    return `No connection. ${isOne ? 'The file goes on by itself.' : 'The files go on by themselves.'}`;
  return isOne ? `${first.upload.name} is on its way.` : `${coming.length} files are on their way.`;
}
