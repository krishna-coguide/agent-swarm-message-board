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
