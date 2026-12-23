// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test } from '@playwright/test';

const field = (page: Page) => page.getByLabel('What you want to hear about');
const wants = (page: Page) =>
  page.evaluate(() => {
    const { topics, authors } = window.opened.shaping.wants;
    return [...topics, ...authors].join(' ');
  });
const hand = (page: Page) =>
  page.evaluate(() => {
    const { hand } = window.opened.shaping;
    if (!hand || hand.type === 'ends') return null;
    return `${hand.type} ${[...hand.part.topics, ...hand.part.authors].join(' ')}`;
  });

async function open(page: Page, query = 't=releases customers&a=heron'): Promise<void> {
  await page.goto(`/naming/?${query}`);
  await expect(field(page)).toBeAttached();
}

test('left and right go from word to word, and Backspace marks before it takes out', async ({
  page,
}) => {
  await open(page);
  await field(page).focus();
  const marked: (string | null)[] = [];
  for (const key of ['Left', 'Left', 'Left', 'Left', 'Right', 'Right', 'Right']) {
    await page.keyboard.press(`Arrow${key}`);
    marked.push(await hand(page));
  }
  const [heron, customers, releases] = ['heron', 'customers', 'releases'].map(
    (name) => `takesOut ${name}`,
  );
  expect(marked).toEqual([heron, customers, releases, releases, customers, heron, null]);
  await page.keyboard.press('Backspace');
  expect([await hand(page), await wants(page)]).toEqual([heron, 'releases customers heron']);
  await page.keyboard.press('Backspace');
  expect([await hand(page), await wants(page)]).toEqual([null, 'releases customers']);
});

test('she types a name, and Enter takes what stands there', async ({ page }) => {
  await open(page, 't=releases');
  await field(page).focus();
  await page.keyboard.type('pi');
  expect(await hand(page)).toBe('adds pip');
  await page.keyboard.press('Enter');
  expect(await wants(page)).toBe('releases pip');
  await expect(field(page)).toHaveValue('');
  await expect(field(page)).toBeFocused();
});

test('what is no name is not taken, and Escape closes one thing after the other', async ({
  page,
}) => {
  await open(page, 't=releases');
  await field(page).focus();
  await page.keyboard.type('what matters');
  await page.keyboard.press('Enter');
  expect([await wants(page), await hand(page)]).toEqual(['releases', null]);
  await expect(field(page)).toHaveValue('what matters');
  await page.keyboard.press('Escape');
  await expect(field(page)).toHaveValue('');
  await expect(page).not.toHaveTitle('left');
  await page.keyboard.press('Escape');
  await expect(page).toHaveTitle('left');
});

test('Backspace without a letter closes the choosing and marks the last word', async ({ page }) => {
  await open(page);
  await field(page).focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Backspace');
  expect(await page.evaluate(() => window.opened.shaping.choosing)).toBe(null);
  expect(await hand(page)).toBe('takesOut heron');
});

test('the pointer on the cross marks, on the word it does not, and a press takes it out', async ({
  page,
}) => {
  await open(page);
  await page.getByText('customers', { exact: true }).hover();
  expect(await hand(page)).toBe(null);
  const cross = page.getByRole('button', { name: 'Take customers out' });
  await cross.hover();
  expect(await hand(page)).toBe('takesOut customers');
  await cross.click();
  expect(await wants(page)).toBe('releases heron');
});

test('no line begins with a comma, not even behind a name that breaks', async ({ page }) => {
  await open(page, 't=release-notes-for-the-big-customer-in-lyon&a=heron');
  for (const width of [400, 380, 360, 340, 320, 300, 280]) {
    await page.setViewportSize({ width, height: 600 });
    const starts = await page.locator('.sentence').evaluate((sentence) => {
      const left = sentence.getBoundingClientRect().left;
      const walker = document.createTreeWalker(sentence, NodeFilter.SHOW_TEXT);
      const found: number[] = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const at = node.textContent?.indexOf(',') ?? -1;
        if (at < 0) continue;
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + 1);
        const { x, width } = range.getBoundingClientRect();
        if (width > 0) found.push(x - left);
      }
      return found;
    });
    expect(starts).toHaveLength(1);
    expect(Math.min(...starts)).toBeGreaterThan(10);
  }
});

test('a pointer leaves the caret where it is, the keys lead it along', async ({ page }) => {
  await open(page, 't=ab cd ef');
  await field(page).focus();
  const caret = async () => (await page.locator('.caret').boundingBox())?.x ?? 0;
  const atEnd = await caret();
  await page.getByText('ab', { exact: true }).hover();
  await page.getByRole('button', { name: 'Take ab out' }).hover();
  expect([await hand(page), await caret()]).toEqual(['takesOut ab', atEnd]);
  await page.mouse.move(300, 500);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  expect(await caret()).toBeLessThan(atEnd);
});

test('the last word is out: the names stand there at once', async ({ page }) => {
  await open(page, 't=releases');
  await field(page).focus();
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  expect(await page.evaluate(() => window.opened.shaping.choosing)).toEqual({ typed: '' });
});

test('without a word the names stay, however often she presses Backspace', async ({ page }) => {
  await open(page, 't=releases');
  await field(page).focus();
  for (let press = 0; press < 4; press += 1) await page.keyboard.press('Backspace');
  await page.keyboard.type('cu');
  for (let press = 0; press < 4; press += 1) await page.keyboard.press('Backspace');
  await page.getByRole('option', { name: /^customers/ }).click();
  expect(await wants(page)).toBe('customers');
});

test('without a word Escape takes the letters first, and then she leaves', async ({ page }) => {
  await open(page, 't=releases');
  await field(page).focus();
  for (const key of ['Backspace', 'Backspace', 'c', 'u', 'Escape']) await page.keyboard.press(key);
  await expect(field(page)).toHaveValue('');
  await expect(page.getByRole('option', { name: /^customers/ })).toBeVisible();
  await expect(page).not.toHaveTitle('left');
  await page.keyboard.press('Escape');
  await expect(page).toHaveTitle('left');
});

test('nothing moves when she points or goes from word to word', async ({ page }) => {
  // So short that others stand behind them on the same line.
  await open(page, 't=ab cd ef');
  const places = () =>
    page.locator('[data-word]').evaluateAll((all) =>
      all.map((one) => {
        const { x, y } = one.getBoundingClientRect();
        return [x, y];
      }),
    );
  const before = await places();
  await page.getByText('ab', { exact: true }).hover();
  expect(await places()).toEqual(before);
  await field(page).focus();
  for (let step = 0; step < 3; step += 1) {
    await page.keyboard.press('ArrowLeft');
    expect(await places()).toEqual(before);
  }
});

test('one voice says the word and what follows from it, once she rests', async ({ page }) => {
  await open(page, 't=releases');
  const said = page.getByRole('status');
  await field(page).focus();
  // The field has read it out itself.
  await expect(field(page)).toHaveAccessibleDescription(
    'Tell me about releases. 5 in the last 7 days, 3 of them today. These would have come.',
  );
  await page.keyboard.press('Backspace');
  await expect(said).toHaveText(
    'releases. Backspace takes it out. Nothing in the last 7 days without releases, 5 with.',
  );
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type('pi');
  await expect(said).toHaveText('7 in the last 7 days with pip, 5 without.');
  await page.keyboard.press('Enter');
  await expect(said).toHaveText(/^pip added\. 7 in the last 7 days, 4 of them today\./);
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await expect(said).toHaveText(/^pip taken out\. 5 in the last 7 days/);
  await page.getByLabel('Call it').focus();
  await expect(said).toHaveText(/^You can't rename it later\./);
});

test('a word pressed in the list or in the line below is said too', async ({ page }) => {
  await page.goto('/naming/?case=morning');
  const said = page.getByRole('status');
  await page.locator('[data-word]', { hasText: 'refunds' }).hover();
  await page.getByRole('button', { name: 'Take refunds out' }).click();
  await expect(said).toHaveText(/^refunds taken out\. No longer refunds\./);
  await page.getByRole('button', { name: 'refunds', exact: true }).click();
  await expect(said).toHaveText(/^refunds added\. 42 in the last 7 days/);
  await page.getByRole('button', { name: 'Add a topic or a member' }).click();
  await page.getByRole('option', { name: 'pip' }).click();
  await expect(said).toHaveText(/^pip added\. 44 in the last 7 days/);
});

test('what stands below is said once, and not each time her hand has left a word', async ({
  page,
}) => {
  await page.goto('/naming/?case=morning');
  const said = page.getByRole('status');
  const agent = 'If an agent works under your name, this feed wakes it too.';
  const words = page.locator('[data-word]');
  await words.filter({ hasText: 'refunds' }).hover();
  await page.getByRole('button', { name: 'Take refunds out' }).click();
  await expect(said).toHaveText(new RegExp(`No longer refunds\\..*${agent}$`));
  await field(page).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(said).toHaveText(/Backspace takes it out\..*without.*with\.$/);
  // Out of sight, and still there to be read.
  await expect(page.getByRole('paragraph').filter({ hasText: agent })).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  await expect(said).toHaveText(/No longer refunds\..*7 days[^.]*\.$/);
});

test('opened with a sentence she has begun to change: what stands below is said with her next press', async ({
  page,
}) => {
  await page.clock.install({ time: '2026-12-23T14:00:00Z' });
  await page.clock.pauseAt('2026-12-23T14:00:01Z');
  await page.goto('/naming/?case=morning');
  await page.evaluate(() => {
    const { opened } = window;
    opened.change({ wants: { ...opened.wants, topics: ['releases'] } });
  });
  await expect(page.locator('.small').first()).toContainText('No longer refunds.');
  await page.clock.runFor(3_000);
  const said = page.getByRole('status');
  await expect(said).toHaveText('');
  await page.locator('[data-word]', { hasText: 'heron' }).hover();
  await page.getByRole('button', { name: 'Take heron out' }).click();
  await page.mouse.move(0, 0);
  await page.clock.runFor(3_000);
  await expect(said).toHaveText(/^heron taken out\..* this feed wakes it too\.$/);
});

test('on opening only the field speaks', async ({ page }) => {
  await page.clock.install();
  await open(page, 't=releases');
  await page.clock.runFor(100);
  await expect(page.locator('.small')).toContainText('5 in the last 7 days');
  await page.clock.runFor(3_000);
  await expect(page.getByRole('status')).toHaveText('');
});

test('a letter that is still being composed is left alone', async ({ page }) => {
  await open(page, 't=releases');
  await field(page).focus();
  await field(page).evaluate((input) => {
    if (!(input instanceof HTMLInputElement)) throw new Error('no field');
    input.value = ' p';
    input.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
    const enter = { key: 'Enter', bubbles: true, isComposing: true };
    input.dispatchEvent(new KeyboardEvent('keydown', enter));
  });
  await expect(field(page)).toHaveValue(' p');
  expect(await wants(page)).toBe('releases');
});

test('the sentence runs on behind a long name, and short ones stay whole', async ({ page }) => {
  await open(page, 't=release-notes-for-the-big-customer ab&a=heron');
  await page.setViewportSize({ width: 344, height: 600 });
  const rows = (name: string) =>
    page.locator('[data-word]', { hasText: name }).evaluate((word) => {
      const all = [...word.querySelectorAll('.piece')].map((piece) => piece.getClientRects());
      const rects = all.flatMap((one) => [...one]);
      return { rows: new Set(rects.map(({ y }) => Math.round(y))).size };
    });
  expect((await rows('release-notes')).rows).toBe(2);
  expect((await rows('heron')).rows).toBe(1);
  const { x, y } = (await page.getByText('ab', { exact: true }).boundingBox()) ?? {};
  const end = await page.getByText('customer', { exact: true }).boundingBox();
  expect(y).toBe(end?.y);
  expect(x).toBeGreaterThan((end?.x ?? 0) + (end?.width ?? 0));
});

test('at the end `and` stays beside a short name, and a long one never leaves the sentence', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 600 });
  const ending = () =>
    page.locator('.sentence').evaluate((sentence) => {
      const name = [...sentence.querySelectorAll('[data-word] .piece')].at(-1);
      const rows = [...(name?.getClientRects() ?? [])];
      const plus = sentence.querySelector('.plus')?.getBoundingClientRect();
      const row = rows.at(-1);
      if (!row || !plus) throw new Error('something is missing');
      return {
        isBeside: plus.top < row.bottom && plus.bottom > row.top,
        isInside:
          Math.max(...rows.map(({ right }) => right)) <= sentence.getBoundingClientRect().right,
      };
    });
  await open(page, 't=releases&a=kestrel-care');
  expect(await ending()).toEqual({ isBeside: true, isInside: true });
  // Nothing in it says where to break.
  await open(page, 't=releases&a=everybodywhoworksonthepaymentsat');
  expect((await ending()).isInside).toBe(true);
});

test('a line that begins with `and` begins at its edge', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await open(page, 't=everything-the-customers-ask-for');
  const sentence = page.locator('.sentence');
  await expect(sentence).toContainText('ask-for and');
  const { edge, start, isBelow } = await sentence.evaluate((sentence) => {
    const name = [...sentence.querySelectorAll('.piece')].at(-1)?.getBoundingClientRect();
    const text = sentence.querySelector('.on')?.firstChild;
    if (!text || !name) throw new Error('something is missing');
    const and = document.createRange();
    and.setStart(text, text.textContent?.indexOf('and') ?? 0);
    and.setEnd(text, and.startOffset + 'and'.length);
    const { left, top } = and.getBoundingClientRect();
    return {
      edge: sentence.getBoundingClientRect().left,
      start: left,
      isBelow: top >= name.bottom - 1,
    };
  });
  expect(isBelow).toBe(true);
  expect(start).toBeCloseTo(edge, 0);
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 600 } });

  test('the first tap marks and brings no keyboard, the second takes it out, one elsewhere leaves it', async ({
    page,
  }) => {
    await open(page);
    const word = page.getByText('customers', { exact: true });
    await word.tap();
    expect(await hand(page)).toBe('takesOut customers');
    await expect(field(page)).not.toBeFocused();
    await page.touchscreen.tap(200, 500);
    expect(await hand(page)).toBe(null);
    await word.tap();
    await page.getByRole('button', { name: 'Take customers out' }).tap();
    expect(await wants(page)).toBe('releases heron');
  });

  test('the plus brings the names, and only a tap on the sentence the keyboard', async ({
    page,
  }) => {
    await open(page);
    await page.getByRole('button', { name: 'Add a topic or a member' }).tap();
    expect(await page.evaluate(() => window.opened.shaping.choosing)).toEqual({ typed: '' });
    await expect(field(page)).not.toBeFocused();
    // On words of the house.
    const box = await page.locator('.sentence').boundingBox();
    await page.touchscreen.tap((box?.x ?? 0) + 30, (box?.y ?? 0) + 12);
    await expect(field(page)).toBeFocused();
  });

  test('on a long name each row takes the tap, and its cross stays on the page', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 600 });
    // With a plain "and" behind it, a name can end at the very edge.
    await open(page, 't=release-notes-for-the-big-customer ab');
    for (const row of ['release-', 'customer']) {
      await page.getByText(row, { exact: true }).tap();
      expect(await hand(page)).toBe('takesOut release-notes-for-the-big-customer');
      await page.touchscreen.tap(200, 500);
    }
    await page.getByText('release-', { exact: true }).tap();
    const cross = page.getByRole('button', { name: 'Take release-notes-for-the-big' });
    for (let width = 320; width <= 400; width += 1) {
      await page.setViewportSize({ width, height: 600 });
      const box = await cross.boundingBox();
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
    }
  });
});
