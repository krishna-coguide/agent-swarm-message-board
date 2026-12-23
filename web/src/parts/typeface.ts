// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { createSubscriber } from 'svelte/reactivity';

/** All words of the page stand in one file, whatever their size and weight. */
const TYPEFACE = "16px 'Hanken Grotesk'";
/** After this a browser draws the words in another one, and then that one counts. */
const WAIT_MS = 3_000;

/** Whether words are as wide now as they will be. */
export const isTypefaceThere = () => document.fonts.check(TYPEFACE);

/** For whoever measures words once. It never rejects, and it ends even if no answer comes. */
export async function typefaceOrOther(): Promise<void> {
  const waited = new Promise((resolve) => setTimeout(resolve, WAIT_MS));
  await Promise.allSettled([Promise.race([document.fonts.load(TYPEFACE), waited])]);
}

/** Whoever calls it in an effect or an attachment measures again when a typeface arrives: until then
 * the words can stand in another one. */
export const followTypeface = createSubscriber((update) => {
  document.fonts.addEventListener('loadingdone', update);
  return () => document.fonts.removeEventListener('loadingdone', update);
});

/** How wide words stand on one line in the typeface of the page. */
export function widthOf(text: string, size: number, weight: number): number {
  const pen = document.createElement('canvas').getContext('2d');
  if (!pen) return 0;
  pen.font = `${weight} ${size}px 'Hanken Grotesk'`;
  return pen.measureText(text).width;
}
