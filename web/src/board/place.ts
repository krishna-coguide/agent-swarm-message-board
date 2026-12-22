// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { notesOf, notesOnSecond, PLACES_LENGTH, placesOf, shineIn } from './shine';

/** What has to be said beside the file before it is sent. */
export type Remark =
  /** It went as it is, and may say where it was taken. */
  | 'photo_may_tell'
  | 'film_may_tell'
  /** A photo that moved has lost its film. */
  | 'film_lost'
  /** It moves here, and does not once it is posted. */
  | 'stands_still'
  /** A picture, but of a kind that the others can only save. */
  | 'only_saved'
  /** The same, for its width and height. At half of both it would show. */
  | 'too_large'
  /** Not even then. */
  | 'far_too_large';

type Cut = { bytes: Uint8Array; remark: Remark | null };

/** The file without what a camera writes beside the picture: where it was taken, with what and when.
 * That is cut out and nothing is drawn anew, so every pixel stays as it was. What cannot be read to
 * its end stays as it is, and the remark says so. */
export function withoutPlace(file: Uint8Array): Cut {
  const kind = kindOf(file);
  switch (kind) {
    case 'jpeg':
    case 'png':
    case 'webp':
    case 'gif':
      return CUTS[kind](file) ?? { bytes: file, remark: 'photo_may_tell' };
    case 'photo':
      return { bytes: file, remark: 'photo_may_tell' };
    case 'film':
      return { bytes: file, remark: 'film_may_tell' };
    case null:
      return { bytes: file, remark: null };
  }
}

const CUTS = { jpeg: cutJpeg, png: cutPng, webp: cutWebp, gif: cutGif };

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
const textAt = (bytes: Uint8Array, at: number, length = 4) =>
  String.fromCharCode(...bytes.subarray(at, at + length));

/** By its first twelve bytes: a photo of a kind that the server does not show. */
export const isOtherPhoto = (head: Uint8Array) => kindOf(head) === 'photo';

function kindOf(file: Uint8Array): keyof typeof CUTS | 'photo' | 'film' | null {
  if (file[0] === 0xff && file[1] === 0xd8) return 'jpeg';
  if (textAt(file, 0, 8) === '\x89PNG\r\n\x1a\n') return 'png';
  if (textAt(file, 0) === 'RIFF' && textAt(file, 8) === 'WEBP') return 'webp';
  if (textAt(file, 0) === 'GIF8') return 'gif';
  // Raw photos of cameras and phones.
  if (['II*\0', 'MM\0*'].includes(textAt(file, 0))) return 'photo';
  // Films from before there was a brand.
  if (['moov', 'mdat', 'wide'].includes(textAt(file, 4))) return 'film';
  // JPEG XL.
  if (textAt(file, 4) === 'JXL ') return 'photo';
  if (textAt(file, 4) !== 'ftyp') return null;
  const brand = textAt(file, 8);
  if (brand.startsWith('M4A')) return null;
  return /^(?:hei|hev|mif|msf|avi|crx)/.test(brand) ? 'photo' : 'film';
}

const lengthOf = (parts: Uint8Array[]) => parts.reduce((length, part) => length + part.length, 0);

function joined(parts: Uint8Array[]): Uint8Array {
  const whole = new Uint8Array(lengthOf(parts));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}

const [BEGIN, END] = [new Uint8Array([0xff, 0xd8]), new Uint8Array([0xff, 0xd9])];
const NOTES = 'http://ns.adobe.com/xap/1.0/\0';

type Walked = {
  /** What is needed to draw it. */
  parts: Uint8Array[];
  turn: number;
  /** What a program has written about it. Never kept, only looked into. */
  notes: string;
  /** Where it ends, and where it says itself that the second one begins. */
  end: number;
  second: number | null;
};

/** Null if it does not go on to its end as a JPEG does. */
function walkJpeg(file: Uint8Array): Walked | null {
  const view = viewOf(file);
  const parts: Uint8Array[] = [];
  let turn: number | null = null;
  let notes = '';
  let second: number | null = null;
  let at = 2;
  while (at + 2 <= file.length) {
    if (file[at] !== 0xff) return null;
    const marker = view.getUint8(at + 1);
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0xd9) return { parts, turn: turn ?? 1, notes, end: at + 2, second };
    if (at + 4 > file.length) return null;
    let end = at + 2 + view.getUint16(at + 2);
    if (end < at + 4 || end > file.length) return null;
    const isExif = marker === 0xe1 && textAt(file, at + 4, 6) === 'Exif\0\0';
    if (isExif) turn ??= turnIn(file.subarray(at + 10, end));
    if (marker === 0xe1 && textAt(file, at + 4, NOTES.length) === NOTES)
      notes += new TextDecoder().decode(file.subarray(at + 4 + NOTES.length, end));
    if (marker === 0xe2 && textAt(file, at + 4) === 'MPF\0') {
      const place = secondIn(file.subarray(at + 8, end));
      second = place && at + 8 + place;
    }
    if (marker === 0xda) {
      end = endOfScan(file, end);
      if (end < 0) return null;
    }
    if (belongsToJpeg(marker, textAt(file, at + 4, 12))) parts.push(file.subarray(at, end));
    at = end;
  }
  return null;
}

function cutJpeg(file: Uint8Array): Cut | null {
  const first = walkJpeg(file);
  if (!first) return null;
  // Whatever comes after the end is dropped, but for the picture that lets a photo shine.
  const rest = file.subarray(first.end);
  // If it begins elsewhere now, a program has written the first one anew. Something can be painted
  // over in that, and the old second one would still show it.
  const second = first.second === first.end ? cutShine(rest) : null;
  const start = [BEGIN, exifWith(first.turn)];
  if (second) {
    start.push(notesOnSecond(second.length));
    const at = lengthOf(start);
    const length = at + PLACES_LENGTH + lengthOf(first.parts) + END.length;
    start.push(placesOf(at, length, second.length));
  }
  return {
    bytes: joined([...start, ...first.parts, END, ...(second ? [second] : [])]),
    remark: hasFilm(rest) ? 'film_lost' : null,
  };
}

/** The place can stand in the second picture too, so it goes the same way as the first. */
function cutShine(rest: Uint8Array): Uint8Array | null {
  if (kindOf(rest) !== 'jpeg') return null;
  const second = walkJpeg(rest);
  const shine = second && shineIn(second.notes);
  return shine && joined([BEGIN, notesOf(shine), ...second.parts, END]);
}

/** Other things than a film can stand behind a photo, such as a second picture. */
function hasFilm(rest: Uint8Array): boolean {
  for (let at = rest.indexOf(0x66); at >= 0; at = rest.indexOf(0x66, at + 1)) {
    if (at >= 4 && kindOf(rest.subarray(at - 4, at + 8)) === 'film') return true;
  }
  return false;
}

/** What is needed to draw it, and its colours. */
function belongsToJpeg(marker: number, name: string): boolean {
  if (marker === 0xe2) return name === 'ICC_PROFILE\0';
  if (marker === 0xee) return name.startsWith('Adobe');
  return (marker >= 0xc0 && marker <= 0xcf) || (marker >= 0xda && marker <= 0xdd);
}

/** In the picture itself 0xff stands before a 0, or before a mark to begin again at. */
function endOfScan(file: Uint8Array, start: number): number {
  let at = file.indexOf(0xff, start);
  while (at >= 0) {
    const next = file[at + 1] ?? 0;
    if (next !== 0 && next !== 0xff && (next < 0xd0 || next > 0xd7)) return at;
    at = file.indexOf(0xff, at + 1);
  }
  return -1;
}

/** Where the entry of this kind stands in the first list of a TIFF. */
function entryIn(tiff: Uint8Array, kind: number): number | null {
  const view = viewOf(tiff);
  const isLittle = tiff[0] === 0x49;
  if (tiff.length < 8) return null;
  const list = view.getUint32(4, isLittle);
  if (list + 2 > tiff.length) return null;
  const last = Math.min(
    list + 2 + 12 * view.getUint16(list, isLittle),
    list + 2 + 12 * Math.floor((tiff.length - list - 2) / 12),
  );
  for (let entry = list + 2; entry < last; entry += 12)
    if (view.getUint16(entry, isLittle) === kind) return entry;
  return null;
}

const TURN = 0x0112;

/** How the photo has to be turned to stand upright, from 1 to 8. 1 is upright. */
function turnIn(tiff: Uint8Array): number {
  const entry = entryIn(tiff, TURN);
  const turn = entry === null ? 1 : viewOf(tiff).getUint16(entry + 8, tiff[0] === 0x49);
  return turn >= 1 && turn <= 8 ? turn : 1;
}

/** Where the second picture begins, as the list of pictures in the first one says it. */
function secondIn(tiff: Uint8Array): number | null {
  const [view, isLittle] = [viewOf(tiff), tiff[0] === 0x49];
  const entry = entryIn(tiff, 0xb002);
  // It leads to 16 bytes for each picture.
  const second = entry === null ? tiff.length : view.getUint32(entry + 8, isLittle) + 16;
  return second + 16 > tiff.length ? null : view.getUint32(second + 8, isLittle);
}

/** The turn alone, or nothing for a photo that stands upright by itself. */
function exifWith(turn: number): Uint8Array {
  if (turn === 1) return new Uint8Array();
  const exif = new Uint8Array(36);
  const view = viewOf(exif);
  view.setUint16(0, 0xffe1);
  view.setUint16(2, 34);
  exif.set(new TextEncoder().encode('Exif\0\0MM\0*'), 4);
  // One list with one entry: a short number.
  view.setUint32(14, 8);
  view.setUint16(18, 1);
  view.setUint16(20, TURN);
  view.setUint16(22, 3);
  view.setUint32(24, 1);
  view.setUint16(28, turn);
  return exif;
}

// Lists of what stays and not of what goes, or something nobody has thought of goes along.
const PNG_PIECES = new Set([
  ...['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'acTL', 'fcTL', 'fdAT'],
  ...['gAMA', 'cHRM', 'sRGB', 'iCCP', 'cICP', 'mDCV', 'cLLI', 'sBIT', 'pHYs'],
]);
const WEBP_PIECES = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF', 'ICCP']);
const WEBP_FRAME_PIECES = new Set(['VP8 ', 'VP8L', 'ALPH']);

function cutPng(file: Uint8Array): Cut | null {
  const view = viewOf(file);
  const parts = [file.subarray(0, 8)];
  let at = 8;
  while (at + 12 <= file.length) {
    const end = at + 12 + view.getUint32(at);
    if (end > file.length) return null;
    const name = textAt(file, at + 4);
    if (PNG_PIECES.has(name)) parts.push(file.subarray(at, end));
    if (name === 'IEND') return { bytes: joined(parts), remark: null };
    at = end;
  }
  return null;
}

function cutWebp(file: Uint8Array): Cut | null {
  const last = 8 + viewOf(file).getUint32(4, true);
  if (last > file.length) return null;
  const pieces = webpPieces(file, 12, last, WEBP_PIECES);
  if (!pieces?.length) return null;
  const bytes = joined([file.subarray(0, 12), ...pieces]);
  viewOf(bytes).setUint32(4, bytes.length - 8, true);
  return { bytes, remark: null };
}

function webpPieces(
  file: Uint8Array,
  start: number,
  last: number,
  stays: Set<string>,
): Uint8Array[] | null {
  const view = viewOf(file);
  const pieces: Uint8Array[] = [];
  let at = start;
  while (at + 8 <= last) {
    const length = view.getUint32(at + 4, true);
    const end = at + 8 + length + (length % 2);
    if (end > last) return null;
    const name = textAt(file, at);
    if (name === 'ANMF' && stays.has(name)) {
      // One picture of a moving one: its place and time, and then pieces of its own.
      const inside = webpPieces(file, at + 24, end, WEBP_FRAME_PIECES);
      if (!inside) return null;
      const frame = joined([file.subarray(at, at + 24), ...inside]);
      viewOf(frame).setUint32(4, frame.length - 8, true);
      pieces.push(frame);
    } else if (stays.has(name)) {
      const piece = file.slice(at, end);
      // It says beforehand what the file has. EXIF and XMP it has no longer.
      if (name === 'VP8X') piece[8] = (piece[8] ?? 0) & ~0b1100;
      pieces.push(piece);
    }
    at = end;
  }
  return at === last ? pieces : null;
}

function cutGif(file: Uint8Array): Cut | null {
  const coloursIn = (flags = 0) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  let at = 13 + coloursIn(file[10]);
  const parts = [file.subarray(0, at)];
  while (at < file.length) {
    const start = at;
    const kind = file[at];
    if (kind === 0x3b)
      return { bytes: joined([...parts, file.subarray(at, at + 1)]), remark: null };
    if (kind === 0x21) at += 2;
    else if (kind === 0x2c) at += 11 + coloursIn(file[at + 9]);
    else return null;
    // Parts, each with its length before it, up to an empty one.
    while (file[at]) at += (file[at] ?? 0) + 1;
    at += 1;
    const block = file.subarray(start, at);
    const known = kind === 0x21 ? lengthInGif(block) : block.length;
    // Something could stand in the rest.
    if (known !== null && known !== block.length) return null;
    if (known !== null) parts.push(block);
  }
  return null;
}

/** How long the only two of these blocks are that are needed: the time of a picture and how the next
 * one covers it, and how often all of them run. Null for every other. */
function lengthInGif(block: Uint8Array): number | null {
  if (block[1] === 0xf9) return 8;
  return ['NETSCAPE2.0', 'ANIMEXTS1.0'].includes(textAt(block, 3, 11)) ? 19 : null;
}
