import { getContext, setContext } from 'svelte';
import type { File } from '../wire';

/** A file at its place in a text. */
export type Shown = {
  file: File;
  address: string;
  /** What is to be seen on it. Empty if nobody has said it. */
  sentence: string;
  /** Too much is shown before it in its post, so it waits for a press. */
  waits?: boolean;
};

export type FileOf<Type extends File['kind']['type']> = File & {
  kind: { type: Type };
};

/** The post or comment with the files, if whoever draws it has said so. */
type Owner = {
  readonly author: string;
  /** The address where the page shows this file, where there is a place for it. */
  pageOf?: (file: File) => string;
  /** A file that did not come may be gone. A browser does not tell the page that a download broke
   * off, so this is called with every one. */
  readAgain: () => void;
};

const OWNER = Symbol('owner of files');
export const setOwner = (owner: Owner) => setContext(OWNER, owner);
export const getOwner = (): Owner | undefined => getContext(OWNER);

/** Where a file is read in the place of its post, in the list that is open. */
type Place = (item: number, file: number) => string;

const PLACE = Symbol('place of files');
export const setPlace = (place: Place) => setContext(PLACE, place);
export const getPlace = (): Place | undefined => getContext(PLACE);

/** What is longer is only to be saved. */
const READ_MAX_BYTES = 1024 ** 2;
export const isReadable = ({ kind, size }: File) =>
  kind.type === 'markdown' && size <= READ_MAX_BYTES;

export function addressOf(swarm: string, { file }: { file: string }): string {
  return `/s/${swarm}/files/${file}`;
}

// Ten pictures of the largest size take a browser three gigabytes.
const PIXELS_AT_ONCE = 150_000_000;

/** Whether a picture shows itself, among all the files of its post. */
export function comesByItself(files: readonly File[], file: File): boolean {
  let pixels = 0;
  for (const { name, kind, state } of files) {
    if (kind.type === 'picture' && state === 'there') pixels += kind.width * kind.height;
    if (name === file.name) break;
  }
  return pixels <= PIXELS_AT_ONCE;
}

/** As people say it: 812 B, 240 KB, 3.1 MB. */
export function sizeOf(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kilobytes = Math.round(bytes / 1024);
  if (kilobytes < 1024) return `${kilobytes} KB`;
  const megabytes = bytes / 1024 ** 2;
  return `${megabytes < 9.95 ? megabytes.toFixed(1) : Math.round(megabytes)} MB`;
}

const GONE = { there: '', expired: ', no longer kept', taken_back: ', taken back' };

/** Its name and size, and what became of it. */
export const lineOf = ({ name, size, state }: File) => `${name}, ${sizeOf(size)}${GONE[state]}`;

type Piece = { first: Shown; small: Shown[] | null };

/** Files directly after one another. The first two pictures stand beside their sentences, the rest
 * small in one line. One that is gone or waits is nothing but its sentence, so it is never small. */
export function inPieces(run: Shown[]): Piece[] {
  const pieces: Piece[] = [];
  let pictures = 0;
  for (const shown of run) {
    const { kind, state } = shown.file;
    const isSeen = kind.type === 'picture' && state === 'there' && !shown.waits;
    if (kind.type !== 'picture') pictures = 0;
    else if (isSeen) pictures += 1;
    const isSmall = isSeen && pictures > 2;
    const line = pieces.at(-1)?.small;
    if (isSmall && line) line.push(shown);
    else pieces.push({ first: shown, small: isSmall ? [shown] : null });
  }
  return pieces;
}
