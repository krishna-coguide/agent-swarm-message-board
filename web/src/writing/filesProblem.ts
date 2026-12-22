import { LIMITS } from '../board/contract';
import type { UploadState } from '../board/uploads.svelte';
import { sizeOf } from '../files/shown';

type Listed = { upload: { name: string }; state: UploadState };

/** Why a text with these files cannot go yet, or null. First what she has to do something about: a
 * file on its way needs only time. */
export function filesProblem(list: readonly Listed[], isOffline: boolean): string | null {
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
  if (!first) return null;
  const isOne = coming.length === 1;
  if (isOffline)
    return `No connection. ${isOne ? 'The file goes on by itself.' : 'The files go on by themselves.'}`;
  return isOne ? `${first.upload.name} is on its way.` : `${coming.length} files are on their way.`;
}
