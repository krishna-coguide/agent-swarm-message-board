// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

/** How long a moving picture runs once, in milliseconds, from the times its frames say. Null if it says
 * none, or in a way that is not read here. */
export function lengthOf(file: DataView): number | null {
  const times = [...(readerOf(file)?.(file) ?? [])];
  // Browsers show a frame that says next to nothing for a tenth of a second.
  const length = times.reduce((sum, time) => sum + (time <= 10 ? 100 : time), 0);
  return length || null;
}

function readerOf(file: DataView): ((file: DataView) => Generator<number>) | null {
  if (file.byteLength < 12) return null;
  if (textAt(file, 0, 3) === 'GIF') return timesOfGif;
  if (textAt(file, 1, 3) === 'PNG') return timesOfPng;
  if (textAt(file, 8, 4) === 'WEBP') return timesOfWebp;
  return null;
}

function textAt(file: DataView, at: number, length: number): string {
  return String.fromCharCode(...new Uint8Array(file.buffer, file.byteOffset + at, length));
}

function* timesOfGif(file: DataView): Generator<number> {
  const coloursIn = (flags: number) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  let at = 13 + coloursIn(file.getUint8(10));
  while (at + 10 < file.byteLength) {
    const kind = file.getUint8(at);
    if (kind === 0x21) {
      if (file.getUint8(at + 1) === 0xf9) yield file.getUint16(at + 4, true) * 10;
      at += 2;
    } else if (kind === 0x2c) at += 11 + coloursIn(file.getUint8(at + 9));
    else return;
    // Parts, each with its length before it, up to an empty one.
    while (at < file.byteLength && file.getUint8(at) > 0) at += file.getUint8(at) + 1;
    at += 1;
  }
}

function* timesOfPng(file: DataView): Generator<number> {
  for (let at = 8; at + 36 < file.byteLength; at += file.getUint32(at) + 12)
    if (textAt(file, at + 4, 4) === 'fcTL')
      yield (file.getUint16(at + 28) * 1000) / (file.getUint16(at + 30) || 100);
}

function* timesOfWebp(file: DataView): Generator<number> {
  for (let at = 12; at + 24 < file.byteLength;) {
    if (textAt(file, at, 4) === 'ANMF') yield file.getUint32(at + 20, true) & 0xffffff;
    const size = file.getUint32(at + 4, true);
    at += 8 + size + (size % 2);
  }
}
