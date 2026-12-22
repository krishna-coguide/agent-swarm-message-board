// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Page } from '@playwright/test';

/** From here on no time passes between two presses, however slow the machine is. */
export async function atOnce(page: Page): Promise<void> {
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
}

/** A hand does not press this fast. What is pressed now is meant, and no second half of the press before.
 * The clock of the test has to be there before the page, or its time begins anew. */
export const later = (page: Page): Promise<void> => page.clock.fastForward(600);
