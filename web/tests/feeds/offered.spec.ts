// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test } from '@playwright/test';
import { laterOpen } from '../press';

const field = (page: Page) => page.getByLabel('What you want to hear about');
const line = (page: Page) => page.locator('.small').first();
const names = (page: Page) => page.getByRole('option').locator('b').allTextContents();
const marked = (page: Page) => page.locator('[role=option][aria-selected=true] b');
const wants = (page: Page) =>
  page.evaluate(() => {
    const { topics, authors } = window.opened.shaping.wants;
    return [...topics, ...authors].join(' ');
  });
const asked = (page: Page) => page.evaluate(() => [...window.opened.looks.keys()]);
/** Under load her letters come slowly, and then the first of them are asked for as well. */
const isAskedFor = (page: Page, letters: string) =>
  expect.poll(() => asked(page)).toContain(letters);
const answer = (page: Page, letters: string, found: { members?: string[]; older?: boolean }) =>
  page.evaluate(([letters, found]) => window.opened.looks.get(letters)?.(found), [
    letters,
    found,
  ] as const);

/** The tests say who is in the swarm, and whether it has an older topic. */
async function open(page: Page, query = 't=releases'): Promise<void> {
  await page.goto(`/naming/?holds&${query}`);
  await field(page).focus();
}

test('while a member is still looked for, Enter takes nobody, and then the one who fits', async ({
  page,
}) => {
  await open(page);
  await page.keyboard.type('zo');
  await expect(page.getByRole('option')).toHaveCount(12);
  await page.keyboard.press('Enter');
  await isAskedFor(page, 'zo');
  await expect(marked(page)).toHaveCount(0);
  await expect(line(page)).not.toContainText('No topic');
  await answer(page, 'zo', { members: ['zoe'] });
  await expect(marked(page)).toHaveText('zoe');
  expect(await wants(page)).toBe('releases');
  await page.keyboard.press('Enter');
  expect(await wants(page)).toBe('releases zoe');
  await expect(page.getByText('The list')).toBeVisible();
});

test('who comes later moves nothing, and what she has marked herself stays', async ({ page }) => {
  await open(page);
  await page.keyboard.type('p');
  await expect(marked(page)).toHaveText('payments');
  const before = await names(page);
  await page.keyboard.press('ArrowDown');
  await expect(marked(page)).toHaveText('pricing');
  await isAskedFor(page, 'p');
  await answer(page, 'p', { members: ['paul'] });
  await expect.poll(() => names(page)).toEqual([...before, 'paul']);
  await expect(marked(page)).toHaveText('pricing');
});

test('an answer to letters that have gone marks nobody', async ({ page }) => {
  await open(page);
  await page.keyboard.type('zo');
  await isAskedFor(page, 'zo');
  await page.keyboard.press('Escape');
  await answer(page, 'zo', { members: ['zoe'] });
  await expect(page.getByText('The list')).toBeVisible();
  expect(await page.evaluate(() => window.opened.shaping.hand)).toBe(null);
});

test('a topic too old for the page is found by its whole name', async ({ page }) => {
  await open(page);
  await page.keyboard.type('zeppelin');
  await isAskedFor(page, 'zeppelin');
  await answer(page, 'zeppelin', { older: true });
  await expect(marked(page)).toHaveText('zeppelin');
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.opened.shaping.wants.topics)).toEqual([
    'releases',
    'zeppelin',
  ]);
});

test('no name fits: Enter takes none, and the arrows go through all that stand there', async ({
  page,
}) => {
  await open(page);
  // No name has a space, so nobody needs to be asked.
  await page.keyboard.type('what matters');
  await expect(line(page)).toHaveText('No topic or member has that name.');
  expect(await asked(page)).not.toContain('what matters');
  await page.keyboard.press('Enter');
  expect(await wants(page)).toBe('releases');
  await page.keyboard.press('ArrowDown');
  await expect(marked(page)).toHaveText('customers');
  await expect(line(page)).toContainText('with customers');
  await page.keyboard.press('Enter');
  expect(await wants(page)).toBe('releases customers');
});

test('a name that is in the sentence already: Enter takes no other one', async ({ page }) => {
  await open(page);
  await page.keyboard.type('releases');
  await isAskedFor(page, 'releases');
  await answer(page, 'releases', { members: [] });
  await expect(page.getByRole('option')).toHaveCount(12);
  await page.keyboard.press('Enter');
  expect(await wants(page)).toBe('releases');
  await expect(marked(page)).toHaveCount(0);
});

test('while nobody is found yet, no names of an earlier search stand there', async ({ page }) => {
  await open(page);
  await page.keyboard.type('pay');
  await expect(marked(page)).toHaveText('payments');
  await page.keyboard.press('Enter');
  expect(await wants(page)).toBe('releases payments');
  await page.keyboard.type('zo');
  await expect(page.getByRole('option')).toHaveCount(11);
  expect(await names(page)).not.toContain('payments');
});

test('Backspace held takes her letters and no word', async ({ page }) => {
  await open(page, 't=releases customers');
  await page.keyboard.type('pay');
  for (let at = 0; at < 9; at += 1) await page.keyboard.down('Backspace');
  await page.keyboard.up('Backspace');
  expect(await wants(page)).toBe('releases customers');
});

test('the pointer passes over a name and leaves: what fits her letters is marked again', async ({
  page,
}) => {
  await open(page);
  await page.keyboard.type('p');
  await expect(marked(page)).toHaveText('payments');
  await page.mouse.move(5, 5);
  await page.getByRole('option', { name: /^pricing/ }).hover();
  await expect(marked(page)).toHaveText('pricing');
  await page.mouse.move(5, 5);
  await expect(marked(page)).toHaveText('payments');
  await page.keyboard.press('Enter');
  expect(await wants(page)).toBe('releases payments');
});

test('a name that begins with her letters is marked before one that has them inside', async ({
  page,
}) => {
  await open(page);
  await page.keyboard.type('he');
  await expect(marked(page)).toHaveText('heron');
  expect(await names(page)).toEqual(['everything-the-customers-ask-for', 'heron']);
});

/** The sentence as she sees it, with the caret in it. */
const seen = (page: Page) =>
  page.locator('.sentence').evaluate((sentence) => {
    const copy = sentence.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('.caret').forEach((caret) => caret.replaceWith('|'));
    copy.querySelectorAll('button, [hidden], svg, .spoken').forEach((other) => other.remove());
    return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
  });

test('her letters stand where they are in the marked name, and it keeps its own', async ({
  page,
}) => {
  await open(page);
  for (const [letters, sentence] of [
    ['Ref', 'Tell me about releases and ref|unds.'],
    ['fun', 'Tell me about releases and refun|ds.'],
    ['ments', 'Tell me about releases and payments|.'],
    ['customers-', 'Tell me about releases and everything-the-customers-|ask-for.'],
  ] as const) {
    await page.keyboard.type(letters);
    await expect.poll(async () => `${await seen(page)}.`).toBe(sentence);
    await page.keyboard.press('Escape');
  }
});

const LONG = 'everything-the-customers-ask-for';

for (const width of [1024, 320])
  test(`a long name she points at stays under the pointer, and is whole once she takes it, at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    await page.getByRole('button', { name: 'Add a topic or a member' }).click();
    const option = page.getByRole('option', { name: LONG });
    const { x: left = 0, y: top = 0 } = (await option.boundingBox()) ?? {};
    const [x, y] = [left + 60, top + 10];
    // The first move on a page counts as none.
    await page.mouse.move(x, y - 3);
    await page.mouse.move(x, y);
    await expect(marked(page)).toHaveText(LONG);
    await expect.poll(() => seen(page)).toMatch(/ and \|?everything-[a-z-]*-…$/);
    await expect(page.locator('.sentence .spoken')).toHaveText(LONG);
    // What it brings comes a little later.
    await expect(line(page)).toContainText(`with ${LONG}`);
    expect((await option.boundingBox())?.y).toBe(top);

    await page.mouse.down();
    await page.mouse.up();
    expect(await wants(page)).toBe(`releases ${LONG}`);
    await expect.poll(() => seen(page)).toMatch(new RegExp(`^Tell me about releases and ${LONG}`));
  });

test('no name moves where the line needs another row for what she points at', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await open(page);
  await page.getByRole('button', { name: 'Add a topic or a member' }).click();
  const option = page.getByRole('option', { name: LONG });
  const said = line(page).locator('p').first();
  const heightOf = async () => (await said.boundingBox())?.height ?? 0;
  const [before, low] = [await option.boundingBox(), await heightOf()];
  await page.mouse.move(5, 5);
  await option.hover();
  await expect(said).toContainText(`with ${LONG}`);
  expect(await heightOf()).toBeGreaterThan(low);
  expect((await option.boundingBox())?.y).toBe(before?.y);
});

test('of a marked name without room her own letters stay in sight', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await open(page);
  await page.getByRole('button', { name: 'Add a topic or a member' }).click();
  await page.keyboard.type('everything-the');
  await expect
    .poll(() => seen(page))
    .toBe('Tell me about releases and everything-the|-customers-…');
  await page.keyboard.type('-customers-ask');
  await expect.poll(() => seen(page)).toContain('everything-the-customers-ask|');
});

for (const keys of [['ArrowLeft', 'Home'], ['Control+ArrowLeft'], ['Control+a', 'ArrowLeft']])
  test(`the caret stays behind her letters, in the field too: ${keys.join(', ')}`, async ({
    page,
  }) => {
    await open(page);
    await page.keyboard.type('zebr');
    for (const key of [...keys, 'a']) await page.keyboard.press(key);
    await expect(field(page)).toHaveValue('zebra');
  });

test('a name without her letters stands alone, and Backspace brings them back whole', async ({
  page,
}) => {
  await open(page);
  await page.keyboard.type('what matters');
  const hers = 'Tell me about releases, and what matters|';
  await expect.poll(() => seen(page)).toBe(hers);
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => seen(page)).toBe('Tell me about releases and customers|');
  await page.keyboard.press('Backspace');
  await expect.poll(() => seen(page)).toBe(hers);
  await page.keyboard.press('Backspace');
  await expect.poll(() => seen(page)).toBe('Tell me about releases, and what matter|');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => seen(page)).toBe('Tell me about releases, and what matter|');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.type('s');
  await expect.poll(() => seen(page)).toBe(hers);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  expect(await wants(page)).toBe('releases customers');
});

test('what the page hears meanwhile moves no name until her next key', async ({ page }) => {
  await open(page);
  await page.keyboard.press('ArrowDown');
  const before = await names(page);
  await page.evaluate(() => {
    const { opened } = window;
    opened.topics = opened.topics.toReversed().map((topic, at) => ({ ...topic, last: 99 - at }));
  });
  await page.evaluate(() => new Promise(requestAnimationFrame));
  expect(await names(page)).toEqual(before);
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => names(page)).not.toEqual(before);
});

test('the field names the row that is marked', async ({ page }) => {
  await open(page);
  await expect(field(page)).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.type('Pay');
  await expect(marked(page)).toHaveText('payments');
  const id = await field(page).getAttribute('aria-activedescendant');
  await expect(page.locator(`[id="${id}"]`)).toHaveAttribute('aria-selected', 'true');
  const list = await field(page).getAttribute('aria-controls');
  await expect(page.locator(`[id="${list}"]`)).toHaveRole('listbox');
});

test('the second click of a double one on a name opens nothing below', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Add a topic or a member' }).click();
  await page.evaluate(() => {
    window.opened.below = 0;
  });
  await page.getByRole('option', { name: /^customers/ }).dblclick();
  expect(await wants(page)).toBe('releases customers');
  expect(await page.evaluate(() => window.opened.below)).toBe(0);
  await page.getByText('The list').click();
  expect(await page.evaluate(() => window.opened.below)).toBe(1);
});

test('a feed may be called what every object has', async ({ page }) => {
  await page.goto('/naming/?case=nineteen');
  await page.evaluate(() => {
    const { feeds, wants } = window.opened;
    feeds.delete('feed-1');
    feeds.set('constructor', wants);
  });
  const feed = page.getByRole('listitem').filter({ hasText: 'constructor' });
  await expect(feed).toContainText('not opened here');
});

test('at nineteen her feeds stand there, and none moves when one ends or is opened elsewhere', async ({
  page,
}) => {
  await page.clock.install();
  await page.goto('/naming/?case=nineteen');
  const feeds = page.getByRole('list', { name: 'Your feeds' }).getByRole('listitem');
  await expect(feeds).toHaveCount(19);
  // A click that waited for its end would scroll the list meanwhile.
  await laterOpen(page);
  const order = () => feeds.locator('.name b').allTextContents();
  const places = () =>
    feeds.evaluateAll((all) => all.map((feed) => feed.getBoundingClientRect().top));
  const [names, before] = [await order(), await places()];
  expect([names[0], names.at(-2), names.at(-1)]).toEqual(['feed-1', 'feed-18', 'feed-19']);
  await page.evaluate(() => {
    window.opened.latest = 0;
  });
  const end = feeds.nth(2).getByRole('button', { name: 'End it' });
  // The first move on a page counts as none.
  await page.mouse.move(1, 1);
  await feeds.nth(2).hover();
  await end.hover();
  await expect(line(page)).toContainText('feed-3 ends.');
  await end.click();
  await expect(line(page)).toContainText('feed-3 has ended.');
  await expect(page.getByLabel('Call it')).toBeVisible();
  expect(await order()).toEqual(names);
  expect(await places()).toEqual(before);
  await laterOpen(page);
  await feeds.nth(2).getByRole('button', { name: 'Bring it back' }).click();
  await expect(line(page)).toContainText('feed-3 is back, from now on.');
  await expect(page.getByLabel('Call it')).toBeHidden();
  expect(await places()).toEqual(before);
});

test('in a low window the sentence stays in sight, and each search begins at the top', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 420 });
  await open(page);
  for (let at = 0; at < 12; at += 1) await page.keyboard.press('ArrowDown');
  await expect(marked(page)).toBeInViewport();
  await expect(page.locator('.sentence')).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowDown');
  await expect(marked(page)).toHaveText('customers');
  await expect(marked(page)).toBeInViewport();
});

test('with Escape what stood below the sentence is where she left it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 420 });
  await open(page);
  const rows = page.locator('.rows');
  // Its place is known with the next picture.
  await rows.evaluate(async (box) => {
    box.scrollTo(0, 90);
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  await page.keyboard.press('ArrowDown');
  expect(await rows.evaluate((box) => box.scrollTop)).toBe(0);
  await page.keyboard.press('Escape');
  await expect.poll(() => rows.evaluate((box) => box.scrollTop)).toBe(90);
});

for (const width of [1440, 1024, 800, 390])
  test(`sentence, line and names begin on one edge, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    await page.getByRole('button', { name: 'Add a topic or a member' }).click();
    const left = await page.locator('.sentence').evaluate((at) => at.getBoundingClientRect().left);
    const title = await page.getByText('You follow').evaluate((element) => {
      const text = document.createRange();
      text.setStart(element, 0);
      text.setEnd(element, 1);
      return text.getBoundingClientRect().left;
    });
    expect(title).toBe(left);
    expect(await line(page).evaluate((at) => at.getBoundingClientRect().left)).toBe(left);
  });

test('at nineteen, without a line: she can ask what would end, and nothing ends', async ({
  page,
}) => {
  await page.goto('/naming/?case=nineteen');
  await page.evaluate(() => (window.opened.isOffline = true));
  const feed = page.getByRole('listitem').filter({ hasText: 'feed-3' });
  const end = feed.getByRole('button', { name: 'End it' });
  await expect(end).toHaveAttribute('aria-disabled', 'true');
  await end.focus();
  await expect(line(page)).toContainText('feed-3 ends.');
  await page.evaluate(() => (window.opened.isOffline = false));
  await expect(end).not.toHaveAttribute('aria-disabled', 'true');
  await expect(end).toBeFocused();
  expect(await page.evaluate(() => window.opened.pressed)).toEqual([]);
});
