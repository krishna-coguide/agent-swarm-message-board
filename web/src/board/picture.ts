import type { File as Kept } from '../wire';

/** As the server has them, for width times height. A moving one takes that much for each step. */
export const PICTURE_MAX_PIXELS = 50_000_000;
const MOVING_MAX_PIXELS = 2_500_000;

/** What the others will see of a file once it is posted. */
export async function sightOf(file: Blob): Promise<Kept['kind'] | 'too_large' | null> {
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
    if (width * height > (moves ? MOVING_MAX_PIXELS : PICTURE_MAX_PIXELS)) return 'too_large';
    return { type: 'picture', width, height, moves };
  } catch {
    return null;
  }
}
