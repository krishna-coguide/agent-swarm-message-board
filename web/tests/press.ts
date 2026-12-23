// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Page } from '@playwright/test';

/** From here on no time passes between two presses, however slow the machine is. */
export async function atOnce(page: Page): Promise<void> {
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
}

/** Two presses at one place are a double one in a test too, and `click({ trial: true })` counts as a press.
 * Where both are meant, this belongs between them, or one of them is Enter. The clock of the test has to
 * be there before the page, or its time begins anew. */
export const later = (page: Page): Promise<void> => page.clock.fastForward(600);

/** Loads the page anew, by its address. After `reload()` it holds for half a second what it has only just
 * drawn, against a second press on "Reload", and a test presses sooner than that. */
export async function loadAnew(page: Page): Promise<void> {
  await page.goto(page.url());
}

/** Until the page has heard how large everything is now: its own observers are older, and are told first.
 * That comes before anything is painted, so nobody sees what is wrong until then. Afterwards look only
 * once: what is still wrong, a person sees. */
export const measured = (page: Page): Promise<void> =>
  page.evaluate(
    () =>
      new Promise<void>((done) =>
        new ResizeObserver(() => done()).observe(document.documentElement),
      ),
  );
