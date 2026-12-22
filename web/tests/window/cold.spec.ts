import { expect, test } from './dana';

// Not for merging: the same question to the old page and to the new one. No text is held back, and
// what the page does after a second it does here too.
for (const [width, height] of [
  [1440, 900],
  [390, 844],
  [1000, 420],
] as const)
  test(`cold: hers is in sight within 5 s, ${width} wide`, async ({ dana, page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => Object.assign(window, { isLate: true }));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height });
    const start = Date.now();
    await dana.open('?later&item=4185');
    const opened = Date.now() - start;
    const comment = page.getByRole('article').filter({ hasText: 'those are the 74 who wrote' });
    const inSight = (timeout: number) =>
      expect(comment)
        .toBeInViewport({ ratio: 0.9, timeout })
        .then(
          () => true,
          () => false,
        );
    const state = () =>
      page.evaluate(() => {
        const box = document.querySelector('.scroll');
        return JSON.stringify({
          isTrying: box?.classList.contains('trying'),
          undrawn: box?.querySelectorAll('.first, .markdown:empty').length,
          comments: box?.querySelectorAll('[data-comment]').length,
        });
      });
    const isThere = await inSight(5_000);
    const said = [`heading ${opened}`, isThere ? 'IN SIGHT' : 'NOT IN 5 S', Date.now() - start];
    said.push(await state());
    if (!isThere) said.push((await inSight(40_000)) ? 'in sight' : 'never', Date.now() - start);
    const isDrawn = await expect(page.locator('.scroll :is(.first, .markdown:empty)'))
      .toHaveCount(0, { timeout: 40_000 })
      .then(
        () => true,
        () => false,
      );
    said.push(isDrawn ? 'all drawn' : 'never all drawn', Date.now() - start, await state());
    console.log('COLD', width, ...said);
    expect(isThere).toBe(true);
  });
