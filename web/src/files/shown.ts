// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { getContext, setContext } from 'svelte';
import type { Taking } from '../board/takings.svelte';
import type { Uploads } from '../board/uploads.svelte';
import { unturned } from '../markdown/hidden';
import type { File } from '../wire';

/** A file at its place in a text. */
export type Shown = {
  file: File;
  /** Empty for one that has not gone up. */
  address: string;
  /** What is to be seen on it. Empty if nobody has said it. */
  sentence: string;
  /** Too much is shown before it in its post, so it waits for a press. */
  waits?: boolean;
};

/** The post or comment with the files, if whoever draws it has said so. */
type Owner = {
  readonly author: string;
  readonly swarm?: string;
  /** The address where the page shows this file, where there is a place for it. */
  pageOf?: (file: File) => string;
  /** A file that did not come may be gone. A browser does not tell the page that a download broke
   * off, so this is called with every one. */
  readAgain: () => void;
  /** Its bytes, if this page has them: of a text that is not sent the server may not have it. */
  sourceOf?: (name: string) => Blob | null;
  /** From where it comes, if the text alone does not say it. */
  addressOf?: (name: string) => string;
  /** Only for the author. */
  readonly takeBack?: ((file: File) => void) | undefined;
  /** What became of that. */
  taking?: (file: File) => Taking | null;
  /** The one she took back last. The focus goes with it. */
  pressed?: string;
  readonly isOffline?: boolean;
};

const OWNER = Symbol('owner of files');
export const setOwner = (owner: Owner) => setContext(OWNER, owner);
export const getOwner = (): Owner | undefined => getContext(OWNER);

/** Of a text that is nobody's post yet, also where it stands below one: nothing can be taken back or
 * opened there, and what this page has of its files is drawn from here. The rest comes from where
 * `homeOf` says, by the hash. */
export function setUnsentOwner(
  uploads: () => Pick<Uploads, 'list'>,
  homeOf?: (file: string) => string | null,
): void {
  const find = (name: string) => uploads().list.find(({ upload }) => upload.name === name)?.upload;
  setOwner({
    author: '',
    readAgain: () => {},
    sourceOf: (name) => find(name)?.source ?? null,
    addressOf: (name) => {
      const { hash = null, source = null } = find(name) ?? {};
      const home = hash && !source && homeOf?.(hash);
      return home ? addressOf(home, { file: hash }) : '';
    },
  });
}

/** Where a file is read in the place of its post, in the list that is open. */
type Place = (item: number, file: number) => string;

const PLACE = Symbol('place of files');
export const setPlace = (place: Place) => setContext(PLACE, place);
export const getPlace = (): Place | undefined => getContext(PLACE);

/** What is longer is only to be saved. */
const READ_MAX_BYTES = 1024 ** 2;
export const isReadable = ({ kind, size }: File) =>
  kind.type === 'markdown' && size <= READ_MAX_BYTES;

/** As a whole it would be a strip. So a small one shows its beginning, and a large one is scrolled. */
export const isVeryTall = ({ width, height }: { width: number; height: number }) =>
  height > 3 * width;

export function addressOf(swarm: string, { file }: { file: string }): string {
  return file && `/s/${swarm}/files/${file}`;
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

/** As it is drawn. What a file is is said by its ending, with its dot, so a long name is cut off before
 * it. `ending` is empty if there is none. */
export function partsOf(name: string): [stem: string, ending: string] {
  const drawn = unturned(name);
  const ending = /\.[^.]{1,9}$/.exec(drawn)?.[0] ?? '';
  return [drawn.slice(0, drawn.length - ending.length), ending];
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
export const lineOf = ({ name, size, state }: File) =>
  `${unturned(name)}, ${sizeOf(size)}${GONE[state]}`;

type Piece = { first: Shown; small: Shown[] | null };

/** Files directly after one another. The first two pictures stand beside their sentences, the rest
 * small in one line. One that is gone or waits is nothing but its sentence, so it is never small. One
 * that was taken back still counts, or a small one would grow, and stands below the line. */
export function inPieces(run: Shown[]): Piece[] {
  const pieces: Piece[] = [];
  let pictures = 0;
  let line: Shown[] | null = null;
  for (const shown of run) {
    const { kind, state } = shown.file;
    const isPicture = kind.type === 'picture';
    const isSeen = isPicture && state === 'there' && !shown.waits;
    if (!isPicture) {
      pictures = 0;
      line = null;
    } else if (isSeen || state === 'taken_back') pictures += 1;
    if (pictures > 2 && !line) {
      line = [];
      pieces.push({ first: shown, small: line });
    }
    if (isSeen && line) line.push(shown);
    else pieces.push({ first: shown, small: null });
  }
  return pieces.filter(({ small }) => small?.length !== 0);
}
