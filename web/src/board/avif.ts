// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { LIMITS } from './contract';

type Shown = { file: File; hasStopped: boolean };

/** The server shows no AVIF, so one becomes a JPEG, or a PNG if it can be seen through, and one that
 * moves becomes its first picture. What cannot be drawn stays as it is, like any other file. */
export async function withoutAvif(file: File): Promise<Shown> {
  // One that cannot be read says so when it goes up.
  const start = await file
    .slice(0, 12)
    .arrayBuffer()
    .catch(() => new ArrayBuffer());
  const head = String.fromCharCode(...new Uint8Array(start));
  if (!/ftypavi[fs]$/.test(head)) return { file, hasStopped: false };
  const drawn = await redrawn(file).catch(() => null);
  if (!drawn || drawn.size > LIMITS.file_max_bytes) return { file, hasStopped: false };
  const name = `${file.name.replace(/\.avifs?$/i, '')}.${drawn.type === 'image/png' ? 'png' : 'jpg'}`;
  return {
    file: new File([drawn], name, { type: drawn.type }),
    hasStopped: head.endsWith('s'),
  };
}

async function redrawn(file: File): Promise<Blob | null> {
  if (!isCanvasTrue()) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const found = propertiesOf(bytes);
  const [turnAt, ...otherTurns] = found.turns;
  if (!found.isRead || found.isMirrored || otherTurns.length > 0) return null;
  // Not every browser turns it, so none is told to, and it is turned here.
  const turn = turnAt === undefined ? 0 : (bytes[turnAt] ?? 0) & 3;
  if (turnAt !== undefined) bytes[turnAt] = 0;
  const picture = await createImageBitmap(new Blob([bytes]));
  const { width, height } = picture;
  if (width * height > LIMITS.picture_max_pixels) return null;
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = turn % 2 === 0 ? [width, height] : [height, width];
  const pen = canvas.getContext('2d');
  pen?.translate(canvas.width / 2, canvas.height / 2);
  pen?.rotate((-turn * Math.PI) / 2);
  pen?.drawImage(picture, -width / 2, -height / 2);
  picture.close();
  return new Promise((resolve) => {
    canvas.toBlob(resolve, found.isSeeThrough ? 'image/png' : 'image/jpeg', 0.92);
  });
}

/** A browser that hides who is reading gives back noise, and no error. */
export function isCanvasTrue(): boolean {
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!pen) return false;
  pen.fillStyle = 'rgb(10, 120, 230)';
  pen.fillRect(0, 0, 16, 16);
  const { data } = pen.getImageData(0, 0, 16, 16);
  return data.every((value, at) => value === [10, 120, 230, 255][at % 4]);
}

/** What the file says of its picture, from the boxes `meta`, `iprp` and `ipco`. */
function propertiesOf(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const found = { isRead: false, turns: [] as number[], isMirrored: false, isSeeThrough: false };
  const textIn = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  const walk = (start: number, last: number): void => {
    let at = start;
    while (at + 8 <= last) {
      const length = view.getUint32(at);
      const end = length === 0 ? last : at + length;
      // A box of 4 GiB and more has its length elsewhere, and none that is taken is so large.
      if (end < at + 8 || end > last) return;
      switch (textIn(at + 4, at + 8)) {
        case 'meta':
          walk(at + 12, end);
          break;
        case 'iprp':
          walk(at + 8, end);
          break;
        case 'ipco':
          found.isRead = true;
          walk(at + 8, end);
          break;
        case 'irot':
          found.turns.push(at + 8);
          break;
        case 'imir':
          found.isMirrored = true;
          break;
        case 'auxC':
          found.isSeeThrough ||= textIn(at + 12, Math.min(end, at + 100)).includes('alpha');
          break;
      }
      at = end;
    }
  };
  walk(0, bytes.length);
  return found;
}
