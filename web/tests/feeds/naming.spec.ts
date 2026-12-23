// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { devices, expect, type Page, test } from '@playwright/test';
import type { Case } from '../naming/world.svelte';
import { laterOpen } from '../press';

async function open(page: Page, name: Case): Promise<void> {
  await page.goto(`/naming/?case=${name}`);
  // Not every browser says of the first move on a page how far it went.
  await page.mouse.move(700, 20);
}
const lineOf = (page: Page) => page.locator('.small').first();
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const pressed = (page: Page) => page.evaluate(() => window.opened.pressed.map(({ type }) => type));
const listAt = async (page: Page) => (await page.locator('.rows').boundingBox())?.y;

const ENDS = 'morning ends. The posts stay. An agent of yours stops waiting for it.';

test.beforeEach(({ page }) => page.clock.install());

test('she names it, and Enter keeps it', async ({ page }) => {
  await open(page, 'made');
  await expect(button(page, 'Keep')).toHaveAttribute('aria-disabled', 'true');
  await button(page, 'Keep').click({ force: true });
  const field = page.getByRole('textbox', { name: 'Call it' });
  await field.click();
  await field.press('Enter');
  expect(await pressed(page)).toEqual([]);
  await field.pressSequentially('Monday morning');
  await expect(field).toHaveValue('monday-morning');
  await expect(lineOf(page)).toHaveText(
    "You can't rename it later. It gets a place under Following.",
  );
  await field.press('Enter');
  await expect.poll(() => pressed(page)).toEqual(['make']);
});

test('a letter that does not go falls out, and the line says why', async ({ page }) => {
  await open(page, 'made');
  const field = page.getByRole('textbox', { name: 'Call it' });
  await field.click();
  await field.pressSequentially('ü');
  await expect(lineOf(page)).toContainText('Letters a to z, digits and hyphens.');
  await expect(button(page, 'Keep')).toHaveAttribute('aria-disabled', 'true');
  await field.pressSequentially('m');
  await expect(lineOf(page)).not.toContainText('Letters');
  await expect(button(page, 'Keep')).toHaveAttribute('aria-disabled', 'false');
});

// What is inserted at once comes in Firefox as from an input method, and the browsers tell of its end
// in another order.
for (const [typed, stays, says] of [
  ['m\u00fc', 'm', 'Letters a to z, digits and hyphens.'],
  ['ab', 'ab', "You can't rename it later."],
] as const)
  test(`of the composed ${typed} there stands ${stays}`, async ({ page }) => {
    await open(page, 'made');
    const field = page.getByRole('textbox', { name: 'Call it' });
    await field.click();
    await page.keyboard.insertText(typed);
    await expect(field).toHaveValue(stays);
    await expect(lineOf(page)).toContainText(says);
  });

test('a long name goes on in the next line, whole', async ({ page }) => {
  await open(page, 'made');
  const field = page.getByRole('textbox', { name: 'Call it' });
  await field.fill('everything-the-customers-ask-for');
  const isWhole = () =>
    field.evaluate(
      ({ scrollHeight, clientHeight }) => scrollHeight <= clientHeight && clientHeight > 40,
    );
  await expect.poll(isWhole).toBe(true);
});

test('from the keyboard: it ends, comes back, and the focus stays', async ({ page }) => {
  await open(page, 'morning');
  const before = await listAt(page);
  await page.getByLabel('What you want to hear about').focus();
  await page.keyboard.press('Tab');
  await expect(button(page, 'End this feed')).toBeFocused();
  await expect(lineOf(page)).toHaveText(ENDS);
  await laterOpen(page);
  await page.keyboard.press('Enter');
  await expect(lineOf(page)).toHaveText('morning has ended. The posts stay.');
  await expect(button(page, 'Bring it back')).toBeFocused();
  await laterOpen(page);
  await page.keyboard.press('Enter');
  await expect(lineOf(page)).toHaveText('morning is back, from now on.');
  await expect(button(page, 'End this feed')).toBeFocused();
  expect(await listAt(page)).toBe(before);
});

test('once an answer has changed the word under her hand, that it trembles says nothing: a press asks first', async ({
  page,
}) => {
  await open(page, 'morning');
  await button(page, 'End this feed').click();
  await button(page, 'Bring it back').click();
  const back = 'morning is back, from now on.';
  await expect(lineOf(page)).toHaveText(back);
  const box = await button(page, 'End this feed').boundingBox();
  if (!box) throw new Error('no button');
  await laterOpen(page);
  await page.mouse.click(box.x + 12, box.y + 12);
  await expect(lineOf(page)).toHaveText(ENDS);
  expect(await pressed(page)).toEqual(['end', 'make']);
  await page.mouse.move(700, 600);
  await expect(lineOf(page)).not.toHaveText(ENDS);
  await button(page, 'End this feed').click();
  await expect.poll(() => pressed(page)).toEqual(['end', 'make', 'end']);
});

for (const pointer of ['mouse', 'pen'] as const)
  test(`a ${pointer} that moves a little during the press only asks`, async ({
    page,
    browserName,
  }) => {
    test.skip(pointer === 'pen' && browserName !== 'chromium', 'only Chromium lends a test a pen');
    await open(page, 'morning');
    await button(page, 'End this feed').click();
    await button(page, 'Bring it back').click();
    await expect(lineOf(page)).toHaveText('morning is back, from now on.');
    const spot = button(page, 'End this feed');
    // Until it takes a press again. A trial click would move the pointer.
    const takesPress = (element: Element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return document.elementFromPoint(x + width / 2, y + height / 2) === element;
    };
    await expect.poll(() => spot.evaluate(takesPress)).toBe(true);
    const box = await spot.boundingBox();
    if (!box) throw new Error('no button');
    if (pointer === 'mouse') {
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 2, box.y + box.height / 2);
      await page.mouse.up();
    } else {
      const pen = { pointerType: 'pen' as const, button: 'left' as const, clickCount: 1 };
      const line = await page.context().newCDPSession(page);
      const at = { x: box.x + 20, y: box.y + 12 };
      await page.mouse.move(700, 600);
      await line.send('Input.dispatchMouseEvent', { ...pen, ...at, type: 'mousePressed' });
      await line.send('Input.dispatchMouseEvent', {
        ...pen,
        x: at.x + 2,
        y: at.y,
        type: 'mouseMoved',
      });
      await line.send('Input.dispatchMouseEvent', {
        ...pen,
        x: at.x + 2,
        y: at.y,
        type: 'mouseReleased',
      });
    }
    await expect(lineOf(page)).toHaveText(ENDS);
    await spot.click();
    await expect.poll(() => pressed(page)).toEqual(['end', 'make', 'end']);
  });

test('nor does a key', async ({ page }) => {
  await open(page, 'morning');
  await page.evaluate(() => void window.opened.shaping.end('morning'));
  await button(page, 'Bring it back').focus();
  await laterOpen(page);
  await page.keyboard.press('Enter');
  await expect(lineOf(page)).toHaveText('morning is back, from now on.');
  await laterOpen(page);
  await page.keyboard.press('Enter');
  await expect(lineOf(page)).toHaveText(ENDS);
  expect(await pressed(page)).toEqual(['end', 'make']);
  await laterOpen(page);
  await page.keyboard.press('Enter');
  await expect.poll(() => pressed(page)).toEqual(['end', 'make', 'end']);
});

test('Enter held in the name keeps it once', async ({ page }) => {
  await open(page, 'made');
  await page.evaluate(() => {
    const follows = window.opened.wants;
    window.opened.answer = ({ name }) => {
      window.opened.feeds.set(name, follows);
      return { type: 'taken', follows };
    };
  });
  await page.getByLabel('Call it').fill('morning');
  await page.keyboard.down('Enter');
  await expect(lineOf(page)).toContainText('There is a morning already.');
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  expect(await pressed(page)).toEqual(['make']);
  await expect(page.getByLabel('Call it')).toHaveValue('morning');
});

test('what was taken out comes back from the line', async ({ page }) => {
  await open(page, 'morning');
  const before = await listAt(page);
  await page.evaluate(() =>
    window.opened.shaping.takeOut({
      topics: ['refunds'],
      authors: [],
      posts: [],
      everything: false,
    }),
  );
  await expect(button(page, 'Keep')).toBeVisible();
  expect(await listAt(page)).toBe(before);
  await button(page, 'refunds').click();
  await expect(button(page, 'End this feed')).toBeVisible();
  await expect(page.locator('.sentence')).toContainText('refunds and releases');
  await expect(page.getByLabel('What you want to hear about')).not.toBeFocused();
});

const LONG = 'heron-operations';
for (const { width, authors, first, last } of [
  { width: 1440, authors: [], first: 'You still follow customers.', last: 1 },
  { width: 360, authors: [LONG], first: `You still follow customers and ${LONG}.`, last: 1 },
  // The last one has no room and is cut off as a whole.
  { width: 280, authors: [LONG], first: '2 taken out. You still follow them.', last: 2 },
])
  test(`she still follows it: at ${width} the two rows are whole, and nothing moves`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page, 'made');
    const before = await listAt(page);
    await page.evaluate((authors) => {
      const { opened } = window;
      const out = { topics: ['customers'], authors, posts: [], everything: false };
      opened.feeds.set('following', out);
      opened.from = out;
    }, authors);
    const line = lineOf(page).locator('p');
    await expect(line).toContainText(first);
    expect(await listAt(page)).toBe(before);
    const rowsOf = await line.evaluate((p) => {
      const { top, right } = p.getBoundingClientRect();
      return [...p.children].map((one) => {
        const box = one.getBoundingClientRect();
        const row = Math.round((box.top - top) / 18);
        const needs = Math.max(
          0,
          ...[...one.children].map((bit) => bit.getBoundingClientRect().right),
        );
        const isSeen = p.contains(document.elementFromPoint(box.left + 5, box.top + 9));
        return [row, isSeen && needs <= right + 1, Math.round(box.height / 18)];
      });
    });
    // Each in its row, whole and to be seen, on one line.
    expect(rowsOf).toEqual([
      [0, true, 1],
      [1, true, 1],
      [last, last === 1, 1],
    ]);
    expect((await line.boundingBox())?.height).toBe(36);
  });

test('from the keyboard the focus goes where the word has gone', async ({ page }) => {
  await open(page, 'morning');
  await page.getByLabel('What you want to hear about').focus();
  for (const key of ['ArrowLeft', 'Backspace']) await page.keyboard.press(key);
  await button(page, 'heron').focus();
  await page.keyboard.press('Enter');
  await expect(button(page, 'heron')).toBeHidden();
  await expect(page.getByLabel('What you want to hear about')).toBeFocused();
});

test('at nineteen: as soon as one has ended she can name hers, and nothing below moves', async ({
  page,
}) => {
  await open(page, 'nineteen');
  const before = await listAt(page);
  await expect(page.getByRole('textbox', { name: 'Call it' })).toBeHidden();
  await page.evaluate(() => void window.opened.shaping.end('feed-7'));
  await expect(page.getByRole('textbox', { name: 'Call it' })).toBeVisible();
  await expect(lineOf(page)).toHaveText('feed-7 has ended. The posts stay.');
  expect(await listAt(page)).toBe(before);
});

test('no room any more with her caret in the name: the line says that, and nothing of the name once there is room again', async ({
  page,
}) => {
  await open(page, 'made');
  const field = page.getByRole('textbox', { name: 'Call it' });
  await field.click();
  await expect(lineOf(page)).toContainText("You can't rename it later.");
  await page.evaluate(() => {
    const { feeds, wants } = window.opened;
    for (let at = 1; at <= 19; at += 1) feeds.set(`feed-${at}`, wants);
  });
  await expect(lineOf(page)).toContainText('You have 19 feeds with a name');
  await page.evaluate(() => void window.opened.feeds.delete('feed-1'));
  await expect(field).toBeVisible();
  await expect(lineOf(page)).toContainText('These would have come.');
});

test('a head that Safari draws before its styles are there is no higher once they are', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'webkit', 'The others draw nothing until then.');
  const styles = Promise.withResolvers<null>();
  await page.route('**/*.css', async (route) => {
    await styles.promise;
    await route.continue();
  });
  await page.goto('/naming/?case=nineteen', { waitUntil: 'commit' });
  const head = page.locator('header');
  await expect(head).toBeAttached();
  styles.resolve(null);
  await expect.poll(() => head.evaluate(({ clientHeight }) => clientHeight)).toBeLessThan(300);
});

for (const [name, says] of [
  ['feed-3', 'You have 19 feeds with a name'],
  ['morning', 'morning has ended.'],
] as const)
  for (const by of ['pointer', 'keyboard'] as const)
    test(`${name} ends elsewhere while she is at its button by ${by}: the line no longer says that it would`, async ({
      page,
    }) => {
      await open(page, name === 'morning' ? 'morning' : 'nineteen');
      const end =
        name === 'morning'
          ? button(page, 'End this feed')
          : page.getByRole('listitem').filter({ hasText: name }).getByRole('button');
      await expect(end).toBeVisible();
      await laterOpen(page);
      if (by === 'pointer') {
        if (name === 'feed-3') await page.getByRole('listitem').filter({ hasText: name }).hover();
        await end.hover();
      } else {
        await end.focus();
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Tab');
      }
      await expect(lineOf(page)).toContainText(`${name} ends.`);
      await page.evaluate((name) => {
        const { feeds, wants } = window.opened;
        if (name === 'feed-3') feeds.set('feed-20', wants);
        feeds.delete(name);
      }, name);
      await expect(lineOf(page)).toContainText(says);
    });

for (const { width, words, name } of [
  { width: 1440, words: 'two', name: 'everything-the-customers-ask-for' },
  { width: 1024, words: 'made', name: 'kestrel-care' },
] as const)
  test(`while she chooses no name moves from under her hand, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, words);
    const sentence = page.locator('.sentence');
    const closed = await listAt(page);
    await page.getByRole('button', { name: 'Add a topic or a member' }).click();
    const first = await listAt(page);
    const low = (await sentence.boundingBox())?.height;
    await page.getByRole('option', { name }).hover();
    await expect.poll(async () => (await sentence.boundingBox())?.height).toBeGreaterThan(low ?? 0);
    expect(await listAt(page)).toBe(first);
    await page.keyboard.type('mo');
    expect(await listAt(page)).toBe(first);
    await page.keyboard.press('Escape');
    await expect.poll(() => listAt(page)).toBe(closed);
  });

test('only her own letters make the head higher, once, and it gives that back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto('/naming/?t=ab');
  const closed = await listAt(page);
  await page.getByRole('button', { name: 'Add a topic or a member' }).click();
  const first = (await listAt(page)) ?? 0;
  await page.keyboard.type('the-one');
  // What the name has behind them takes only the room that is left.
  await expect(page.locator('.sentence .new')).toContainText('…');
  expect(await listAt(page)).toBe(first);
  await page.keyboard.type('-who-answers-in-the-ni');
  await expect.poll(() => listAt(page)).toBeGreaterThan(first);
  const grown = await listAt(page);
  await page.keyboard.type('zz');
  await expect(lineOf(page)).toHaveText('No topic or member has that name.');
  expect(await listAt(page)).toBe(grown);
  await page.keyboard.press('Escape');
  await expect.poll(() => listAt(page)).toBe(closed);
});

test.describe('with a finger', () => {
  const { viewport, hasTouch } = devices['iPhone 13'];
  test.use({ viewport, hasTouch });

  test('a name she takes leaves the line where it was below `Call it`', async ({ page }) => {
    await page.goto('/naming/?t=releases');
    const below = async () => {
      const [keep, line] = await Promise.all([
        button(page, 'Keep').boundingBox(),
        lineOf(page).locator('p').first().boundingBox(),
      ]);
      return (line?.y ?? 0) - (keep?.y ?? 0);
    };
    const before = await below();
    await page.getByRole('button', { name: 'Add a topic or a member' }).tap();
    await expect(button(page, 'Keep')).toHaveCount(0);
    await page.getByRole('option').nth(1).tap();
    await expect.poll(below).toBe(before);
  });

  test('the first tap asks, one elsewhere takes it back, the second ends it', async ({ page }) => {
    await open(page, 'morning');
    await button(page, 'End this feed').tap();
    await expect(lineOf(page)).toHaveText(ENDS);
    await page.locator('.rows').tap();
    await expect(button(page, 'End this feed')).toBeVisible();
    await expect(lineOf(page)).not.toContainText('ends');
    expect(await pressed(page)).toEqual([]);
    await button(page, 'End this feed').tap();
    await button(page, 'End it').tap();
    await expect(button(page, 'Bring it back')).toBeVisible();
    expect(await pressed(page)).toEqual(['end']);
  });
});
