// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { File as Kept } from '../wire';
import { LIMITS } from './contract';
import type { Remark } from './place';

type Sight = { kind: Kept['kind']; remark?: Remark };

/** What the others will see of a file once it is posted. */
export async function sightOf(file: Blob): Promise<Sight | null> {
  try {
    // The server looks no further either.
    const head = new TextDecoder('latin1').decode(await file.slice(0, 1_048_576).arrayBuffer());
    // Browsers draw more kinds, but to the server those are other files.
    const isWebp = head.startsWith('RIFF') && head.startsWith('WEBP', 8);
    const isGif = head.startsWith('GIF8');
    const isPng = head.startsWith('PNG', 1);
    const steps = head.indexOf('acTL');
    if (!isWebp && !isGif && !isPng && !head.startsWith('\xff\xd8\xff')) return null;
    const moves =
      isGif ||
      (isPng && steps >= 0 && steps < head.indexOf('IDAT')) ||
      (isWebp && head.includes('ANIM'));
    const picture = await createImageBitmap(file);
    const { width, height } = picture;
    picture.close();
    const most = moves ? LIMITS.moving_picture_max_pixels : LIMITS.picture_max_pixels;
    if (width * height > most) {
      const isAtHalf = Math.ceil(width / 2) * Math.ceil(height / 2) <= most;
      return { kind: { type: 'too_large' }, remark: isAtHalf ? 'too_large' : 'far_too_large' };
    }
    return { kind: { type: 'picture', width, height, moves } };
  } catch {
    return null;
  }
}
