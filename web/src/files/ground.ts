// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Attachment } from 'svelte/attachments';
import { isCanvasTrue } from '../board/avif';

const LIGHT = '#fff';
const DARK = '#1d1d20';
/** How bright a colour is, as contrast is measured (WCAG). */
const DARK_SHINE = 0.0123;
/** With less contrast an edge hardly stands out from its ground. */
const LEAST_CONTRAST = 1.8;
/** From here on, of 255, there is something to see. */
const LEAST_ALPHA = 100;
const LONGEST = 320;

/** What lies behind a picture that is drawn on nothing, the same by night and by day: white, or dark if
 * more of its edges would be lost on white. */
export function groundOf(picture: ImageBitmap | HTMLImageElement): string {
  if (!isCanvasTrue()) return LIGHT;
  const [wide, high] =
    picture instanceof HTMLImageElement
      ? [picture.naturalWidth, picture.naturalHeight]
      : [picture.width, picture.height];
  const scale = Math.min(1, LONGEST / Math.max(wide, high));
  const width = Math.max(1, Math.round(wide * scale));
  const height = Math.max(1, Math.round(high * scale));
  const pen = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  if (!pen) return LIGHT;
  // Without it Chromium loses thin lines.
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(picture, 0, 0, width, height);
  const { data } = pen.getImageData(0, 0, width, height);
  const isSeen = (x: number, y: number) =>
    // The edge of the picture itself is none.
    x < 0 || y < 0 || x >= width || y >= height || alphaAt(x, y) >= LEAST_ALPHA;
  const alphaAt = (x: number, y: number) => data[(y * width + x) * 4 + 3] ?? 0;

  let lostOnLight = 0;
  let lostOnDark = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (alphaAt(x, y) < LEAST_ALPHA) continue;
      if (isSeen(x - 1, y) && isSeen(x + 1, y) && isSeen(x, y - 1) && isSeen(x, y + 1)) continue;
      const at = (y * width + x) * 4;
      const shine = shineOf(data.subarray(at, at + 3));
      if (contrast(shine, 1) < LEAST_CONTRAST) lostOnLight += 1;
      if (contrast(shine, DARK_SHINE) < LEAST_CONTRAST) lostOnDark += 1;
    }
  }
  return lostOnLight > lostOnDark ? DARK : LIGHT;
}

function shineOf([red = 0, green = 0, blue = 0]: Uint8ClampedArray): number {
  const linear = (value: number) => (value / 255) ** 2.2;
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** Until its ground is known a picture is not seen. Its place is kept, and a JPEG has no such places. */
export function onGround(name: string): Attachment<HTMLImageElement> {
  return (picture) => {
    if (/\.jpe?g$/i.test(name)) return;
    const show = () => {
      picture.style.opacity = '';
      picture.style.background = groundOf(picture);
    };
    picture.style.opacity = '0';
    picture.addEventListener('load', show);
    if (picture.complete && picture.naturalWidth) show();
    return () => {
      picture.removeEventListener('load', show);
      picture.style.background = picture.style.opacity = '';
    };
  };
}
