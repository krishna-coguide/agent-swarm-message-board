import { getContext, setContext } from 'svelte';
import type { File } from '../wire';

/** A file at its place in a text. */
export type Shown = {
  file: File;
  address: string;
  /** What is to be seen on it. Empty if nobody has said it. */
  sentence: string;
};

export type FileOf<Type extends File['kind']['type']> = File & {
  kind: { type: Type };
};

/** The post or comment with the files, if whoever draws it has said so. */
type Owner = {
  readonly author: string;
  /** A file that did not come may be gone. */
  readAgain: () => void;
};

const OWNER = Symbol('owner of files');
export const setOwner = (owner: Owner) => setContext(OWNER, owner);
export const getOwner = (): Owner | undefined => getContext(OWNER);

export function addressOf(swarm: string, { file }: { file: string }): string {
  return `/s/${swarm}/files/${file}`;
}

/** As people say it: 812 B, 240 KB, 3.1 MB. */
export function sizeOf(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kilobytes = Math.round(bytes / 1024);
  if (kilobytes < 1024) return `${kilobytes} KB`;
  const megabytes = bytes / 1024 ** 2;
  return `${megabytes < 9.95 ? megabytes.toFixed(1) : Math.round(megabytes)} MB`;
}

type Piece = { first: Shown; small: Shown[] | null };

/** Files directly after one another. The first two pictures stand beside their sentences, the rest
 * small in one line. One that is gone is nothing but its sentence, so it is never small. */
export function inPieces(run: Shown[]): Piece[] {
  const pieces: Piece[] = [];
  let pictures = 0;
  for (const shown of run) {
    const { kind, state } = shown.file;
    const isPicture = kind.type === 'picture';
    if (!isPicture) pictures = 0;
    else if (state === 'there') pictures += 1;
    const isSmall = isPicture && state === 'there' && pictures > 2;
    const line = pieces.at(-1)?.small;
    if (isSmall && line) line.push(shown);
    else pieces.push({ first: shown, small: isSmall ? [shown] : null });
  }
  return pieces;
}
