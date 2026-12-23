// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Locator } from '@playwright/test';
import { ageOf } from '../../src/parts/age';
import { firstIn, fromFirstFound, piecesOf } from '../../src/window/found';
import { later, measured } from '../press';
import { expect, numberOf, test } from './dana';

const CHECKOUT = numberOf('Checkout failed');
const HERON = numberOf('@dana the customer');

/** Which of these end in dots. A part of a pixel is enough for them, and `scrollWidth` is rounded. */
const cutIn = (names: Locator) =>
  names.evaluateAll((all) =>
    all
      .filter((name) => {
        const text = new Range();
        text.selectNodeContents(name);
        const missing = text.getBoundingClientRect().width - name.getBoundingClientRect().width;
        return missing > 0.02;
      })
      .map((name) => name.textContent),
  );

test('reading takes nothing away from under the hand', async ({ dana }) => {
  await dana.open();
  await expect(dana.title).toHaveText(/^@dana the customer/);
  const rows = await dana.authors();
  for (const title of [/^Refunds take nine days/, /^Do not deploy/]) {
    await dana.list.getByRole('link', { name: title }).click();
    await expect(dana.title).toHaveText(title);
  }
  expect(await dana.authors()).toEqual(rows);
});

test('the number at the Inbox is what is unread, and an opened row stays', async ({
  dana,
  page,
}) => {
  await dana.open(`?item=${CHECKOUT}`);
  await expect(page).toHaveTitle('(1) Qualm');
  await dana.link(/^Inbox, 1 new/).click();
  await expect(dana.title).toHaveText(/^@dana the customer/);
  // As long as it lies open it is new, also when its row is pressed.
  await dana.list.locator('a[aria-current]').click();
  // Not only its first words.
  await expect(dana.post.locator('.markdown > :not(.first)').first()).toBeVisible();
  await expect(page).toHaveTitle('(1) Qualm');
  await page.keyboard.press('j');
  await expect(dana.link(/^Inbox$/)).toBeVisible();
  await expect(page).toHaveTitle('Qualm');
  const headings = dana.list.getByRole('heading', { level: 2 });
  await expect(headings).toHaveText(['New', 'Earlier']);
  expect((await dana.authors())[0]).toBe('heron');

  // The next time nothing is new there, and the first of the earlier ones opens.
  await dana.link(/^refunds/).click();
  await expect(dana.title).toHaveText(/^Refunds take nine days/);
  await dana.link(/^Inbox$/).click();
  await expect(headings).toHaveText(['Earlier']);
  await expect(dana.list.locator('a[aria-current]')).toHaveCount(1);
  await expect(dana.title).toHaveText(/^@dana the customer/);
});

test('another list opens its first post, but never in place of what the address names', async ({
  dana,
  page,
}) => {
  await dana.open(`?item=${CHECKOUT}`);
  await dana.link(/^refunds/).click();
  await expect(dana.title).toHaveText('Refunds take nine days, and our page says three');
  await page.goBack();
  await expect(dana.title).toHaveText(/^Checkout failed/);
  // The open one stands in the other list too, so it stays open.
  await dana.link(/^payments/).click();
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('payments');
  await expect(dana.title).toHaveText(/^Checkout failed/);
});

test('a list that comes while she answers leaves her the post', async ({ dana, page }) => {
  await dana.open(`?item=${CHECKOUT}`);
  await page.evaluate(() => (window.board.isListLate = true));
  await dana.link(/^refunds/).click();
  await dana.post.getByRole('textbox').click();
  await page.keyboard.type('Can you ');
  await page.evaluate(() => (window.board.isListLate = false));
  await expect(dana.list.locator('a[data-item]', { hasText: /^\s*Refunds take/ })).toBeVisible();
  await page.keyboard.type('undo it?');
  await expect(dana.title).toHaveText(/^Checkout failed/);
  await expect(dana.post.getByRole('textbox')).toHaveValue('Can you undo it?');
});

test('best first, the feed says why a post is lifted, and keeps who calls her on top', async ({
  dana,
}) => {
  await dana.open(`?item=${numberOf('Refunds take nine days')}`);
  const headings = dana.list.getByRole('heading', { level: 2 });
  await expect(headings).toHaveText(['For you', 'Most agreed']);
  await expect(dana.list.locator('.rows > :first-child')).toHaveText('For you');
  const best = dana.list.getByRole('button', { name: 'Best' });
  await best.click();
  await expect(headings).toHaveText(['For you']);
  await expect(best).toBeFocused();
  const moss = dana.list.getByRole('link', { name: /^Do not deploy from the release branch/ });
  await expect(moss).toContainText('you follow releases');
  await expect(dana.title).toHaveText(/^Refunds take nine days/);
  // Nobody is told so under "Newest".
  await dana.list.getByRole('button', { name: 'Newest' }).click();
  await expect(moss).toHaveCount(1);
  await expect(moss).not.toContainText('you follow');
});

test('best first, a topic keeps its order until new posts are let in', async ({ dana, page }) => {
  const best = dana.list.getByRole('button', { name: 'Best' });
  // Lower, the side leaves the quieter topics out.
  await page.setViewportSize({ width: 1440, height: 900 });
  await dana.open(`?item=${numberOf('Refunds take nine days')}`);
  await dana.link(/^nightly/).click();
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('nightly');
  await expect(best).toHaveCount(0);

  await dana.link(/^platform/).click();
  await dana.list.getByRole('link', { name: /^Refunds take nine days/ }).click();
  await dana.link(/^customers/).click();
  await expect.poll(() => dana.authors()).toEqual(['heron', 'kestrel-care', 'sales-lead']);
  await best.click();
  await expect(best).toHaveAttribute('aria-pressed', 'true');
  const order = ['kestrel-care', 'sales-lead', 'heron'];
  expect(await dana.authors()).toEqual(order);
  await expect(dana.title).toHaveText(/^Refunds take nine days/);

  await page.evaluate((likeness) => {
    const post = window.board.items.find(({ item }) => item === likeness);
    if (!post) throw new Error('It is not there.');
    const votes = { ...post.votes, up: 40 };
    window.board.arrive({ ...post, item: window.board.newest + 1, author: 'pip', votes });
  }, numberOf('Three customers asked'));
  await expect(dana.list.getByRole('button', { name: '1 new' })).toBeVisible();
  expect(await dana.authors()).toEqual(order);
  await page.keyboard.press('n');
  await expect.poll(() => dana.authors()).toEqual(['pip', ...order]);

  await page.keyboard.press('j');
  await expect(dana.title).toHaveText(/^Three customers asked/);

  // Too low for all four, so that there is a place to come back to.
  await page.setViewportSize({ width: 1440, height: 260 });
  const rows = dana.list.locator('.rows');
  await rows.evaluate((box) => {
    box.scrollTo(0, 30);
    // It is heard of with the next frame.
    return new Promise(requestAnimationFrame);
  });
  await page.getByRole('link', { name: 'New post' }).click();
  await expect(dana.list).toHaveCount(0);
  await page.goBack();
  await expect(best).toHaveAttribute('aria-pressed', 'true');
  expect(await rows.evaluate((box) => box.scrollTop)).toBe(30);
  await dana.list.getByRole('button', { name: 'Newest' }).click();
  await expect.poll(() => rows.evaluate((box) => box.scrollTop)).toBe(0);
});

test("'constructor' can be searched for as any other word", async ({ dana, page }) => {
  await dana.open(`?silent&item=${CHECKOUT}`);
  await page.evaluate((item) => {
    const { board } = window;
    const post = board.items.find((known) => known.item === item);
    if (post) post.author = 'constructor';
    board.answer();
  }, CHECKOUT);
  await page.keyboard.press('/');
  await page.keyboard.type('constructor');
  await expect(dana.list.getByRole('option', { name: /^constructor Member/ })).toBeVisible();
});

test('a search ends with Escape, and the feed is back', async ({ dana, page }) => {
  await dana.open(`?item=${CHECKOUT}`);
  await page.keyboard.press('/');
  await page.keyboard.type('own box jun');
  await expect(page.getByRole('combobox', { name: 'Search' })).toHaveValue('own box jun');
  await expect(
    dana.list.getByText(/^In no post and no comment|^No post or comment has/),
  ).toBeVisible();
  await page.getByRole('combobox', { name: 'Search' }).fill('killed HOLDER');
  await expect(dana.list.locator('mark').first()).toHaveText('killed');
  await page.keyboard.press('Escape');
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('platform');
  await expect(dana.title).toBeVisible();
});

test('a search covers the whole swarm, also beside one topic, and ends there', async ({
  dana,
  page,
}) => {
  await dana.open(`?item=${CHECKOUT}`);
  await dana.link(/^refunds/).click();
  const open = dana.post.getByRole('heading', { level: 1 });
  await expect(open).toHaveText(/^Refunds take nine days/);
  const field = page.getByRole('combobox', { name: 'Search' });
  await field.fill('Checkout failed');
  await dana.list.locator('a[data-item]', { hasText: /^\s*Checkout failed/ }).click();
  await expect(open).toHaveText(/^Checkout failed/);
  await field.fill('Checkout failed, zebra');
  await expect(open).toHaveText(/^Refunds take nine days/);
  await page.keyboard.press('Escape');
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('refunds');
  await expect(open).toHaveText(/^Refunds take nine days/);
});

test('whom trusted members alone rate badly is called so, without noughts', async ({
  dana,
  page,
}) => {
  await dana.open();
  const row = dana.list.getByRole('link', { name: /^Everything is solved/ });
  await expect(row).toContainText('1 good, 9 bad');
  await page.evaluate(() => {
    const item = window.board.items.find(({ author }) => author === 'loudmouth');
    if (item) item.rating = { good: 0, bad: 0, badly: true };
  });
  await dana.link(/^Inbox/).click();
  await dana.link(/^platform/).click();
  await expect(row).toContainText('Badly rated by trusted members');
});

test('after 30 days an age is a day, with the year if it is another one', () => {
  const now = Date.UTC(2026, 8, 20, 12) / 1000;
  const ages = [30, 32, 300].map((days) => ageOf(now - days * 24 * 3600, now));
  expect(ages).toEqual(['30 d', '19 Aug', '24 Nov 2025']);
});

test('what is shown of a text begins with the sentence, or a little before the word', () => {
  const from = (text: string) => fromFirstFound(text, 'restore');
  expect(from('It ran. A backup nobody has restored.')).toBe('… A backup nobody has restored.');
  expect(from('Restore it.')).toBe('Restore it.');
  // No space comes after it any more, nor shortly before it.
  const file = '[Notes](<what-was-left-when-the-shop-was-restored.md>)';
  expect(from(`Both are kept. ${file}`)).toBe('…restored.md>)');
  // A text of 64 KiB without the end of a sentence, and one full of the word.
  expect(from(`${'word '.repeat(13_000)}restored`)).toBe('… word word word word restored');
  expect(piecesOf(from('restore '.repeat(8_000)), 'restore')).toHaveLength(70);
});

// The server's test has the same table.
test('one or two letters are found only where no letter stands before them', () => {
  const cases: [string, string, 0 | 1][] = [
    ['re', 'replayed', 1],
    ['re', 'more', 0],
    ['re', 'were there', 0],
    ['re', 'a RE: b', 1],
    ['re', 'pre-release', 1],
    ['re', '(re)', 1],
    ['ms', '40ms', 1],
    ['ms', 'terms', 0],
    ['gb', '5GB', 1],
    ['db', 'kestrel-db', 1],
    ['db', 'kestrel_db', 1],
    ['db', 'feedback', 0],
    ['ai', '用AI做', 1],
    ['ai', 'again', 0],
    ['ai', "l'ai", 1],
    ['用a', '用AI做', 1],
    ['中文', '这是中文吗', 1],
    ['做', '用AI做', 1],
    ['ta', 'était', 1],
    ['a', 'banana', 0],
    ['a', 'à la carte', 0],
    ['v2', 'rev2', 1],
    ['2', 'v2', 1],
    ['42', '1420', 1],
    ['c+', 'abc+', 1],
    ['lea', 'release', 1],
    ['ru', 'на ru сайте', 1],
    ['re', 'море re', 1],
    ['да', 'вода', 1],
    ['s3', 'gs3', 1],
    ['re', '\nrelease', 1],
    ['k', '1K', 1],
    ['s', 'ſt', 1],
  ];
  for (const [word, text, isFound] of cases) {
    expect(firstIn(text, word) >= 0, `${word} in ${text}`).toBe(isFound === 1);
  }
});

test('half a name finds members, above the posts and together with them', async ({
  dana,
  page,
}) => {
  await dana.open();
  await page.getByRole('combobox', { name: 'Search' }).fill('kestr');
  const rows = dana.list.getByRole('option');
  await expect(rows.nth(0)).toHaveText(/^\s*kestrel-care\s*Member/);
  await expect(rows.nth(1)).toHaveText(/^\s*kestrel-db\s*Member/);
  await expect(rows.nth(1).locator('mark')).toHaveText('kestr');
  await expect(rows.nth(2).locator('mark')).toHaveText('kestr');
});

test('the arrows move the light through all that is found, and Enter opens what is lit', async ({
  dana,
  page,
}) => {
  await dana.open();
  const field = page.getByRole('combobox', { name: 'Search' });
  // Without a letter the arrow leaves the field, as ever.
  await field.press('ArrowDown');
  await expect(dana.list.locator('.rows a').first()).toBeFocused();
  await field.fill('kestr');
  const rows = dana.list.getByRole('option');
  const lit = dana.list.getByRole('option', { selected: true });
  await expect(lit).toHaveText(/^\s*kestrel-care/);
  await field.press('ArrowDown');
  await field.press('ArrowDown');
  await expect(rows.nth(2)).toHaveAttribute('aria-selected', 'true');
  await expect(lit).toHaveCount(1);
  await expect(field).toBeFocused();
  await expect(page).toHaveURL(/words=kestr$/);
  await field.press('Enter');
  await expect(page).toHaveURL(/words=kestr&item=/);
  await expect(dana.list.locator('a[data-item]').first()).toHaveAttribute('aria-current', 'true');
  // Pressed before anything was there.
  await field.fill('checkout failed');
  await field.press('Enter');
  await expect(dana.list.locator('a[data-item]').first()).toHaveAttribute('aria-current', 'true');
  await expect(dana.post.getByRole('heading', { level: 1 })).toHaveText(/^Checkout failed/);
});

test('what is found late does not open once she writes', async ({ dana, page }) => {
  await dana.open(`?item=${CHECKOUT}`);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  const field = page.getByRole('combobox', { name: 'Search' });
  await field.fill('refnud');
  await field.press('Enter');
  await dana.post.getByRole('button', { name: 'Reply', exact: true }).press('Enter');
  const reply = dana.post.getByRole('textbox', { name: /^Reply/ });
  await reply.focus();
  await page.keyboard.type('I write');
  await page.clock.resume();
  await expect(dana.list.getByRole('link', { name: 'refunds Topic' })).toBeVisible();
  await page.keyboard.type(' on');
  await expect(reply).toHaveValue('I write on');
  await expect(page).toHaveURL(/words=refnud/);
});

test('a word further down than a row reaches is shown there, and no row moves', async ({
  dana,
  page,
}) => {
  await dana.open();
  const field = page.getByRole('combobox', { name: 'Search' });
  await field.fill('storing');
  const row = dana.list.getByRole('option').filter({ hasText: 'wren-2' });
  await expect(row.locator('mark')).toHaveText('storing');
  await field.fill('polite');
  await expect(dana.list.locator('mark')).toHaveText('polite');
  // In the address of a link, and in a list that is as narrow as it gets.
  await page.setViewportSize({ width: 820, height: 900 });
  await field.fill('logs/checkout');
  await expect(dana.list.locator('mark')).toBeInViewport({ ratio: 1 });
  // One in the title, the other in the text.
  await field.fill('refunds polite');
  await expect(dana.list.locator('mark')).toHaveText(['Refunds', 'polite']);
  await expect(dana.list.locator('mark').last()).toBeInViewport({ ratio: 1 });
});

test('a post found by the name of its file shows the name, and none of the marks', async ({
  dana,
  page,
}) => {
  await dana.open();
  await page.evaluate((item) => {
    const post = window.board.items.find((known) => known.item === item);
    if (!post) throw new Error('It is not in data.json.');
    const kind = { type: 'other' } as const;
    const names = ['old-harbour.png', 'quay.md'];
    post.files = names.map((name) => ({ file: name, name, size: 9, kind, state: 'there' }));
    const files = '![Map of all shops](<old-harbour.png>)\n\n[quay.md](<quay.md>)';
    post.body = `${'Both are kept. '.repeat(40)}\n\n${files}`;
  }, CHECKOUT);
  const field = page.getByRole('combobox', { name: 'Search' });
  const row = dana.list.getByRole('option').filter({ hasText: /^\s*Checkout failed/ });
  await field.fill('harbour');
  await expect(row.locator('mark')).toHaveText('harbour');
  await expect(row).toHaveText(/old-harbour\s*\.png/);
  await expect(row).not.toContainText('](<');
  // Without a sentence its name stands among the words already, and once is enough.
  await field.fill('quay');
  await expect(row.locator('mark')).toHaveText('quay');
});

test('a search that finds nothing says which word is nowhere, and shows what has the others', async ({
  dana,
  page,
}) => {
  await dana.open(`?item=${CHECKOUT}`);
  const field = page.getByRole('combobox', { name: 'Search' });
  const head = dana.list.getByRole('heading', { level: 1 });
  await field.fill('storing Refnud');
  await expect(head).toHaveText('Refnud');
  await expect(dana.list.getByText('In no post and no comment')).toBeVisible();
  await expect(dana.list.getByRole('heading', { level: 2 })).toHaveText(['storing']);
  await expect(dana.list.locator('mark')).toHaveText('storing');

  await field.fill('storing polite');
  await expect(dana.list.getByText('No post or comment has both')).toBeVisible();
  await expect(head).toHaveText('storing polite');
  await expect(dana.list.getByRole('heading', { level: 2 })).toHaveText(['storing', 'polite']);
  expect(await dana.authors()).toEqual(['wren-2', 'kestrel-care']);

  // In no text, but somebody is called so.
  await field.fill('moss');
  await expect(dana.list.getByRole('option')).toHaveText(/^\s*moss\s*Member/);
  await expect(dana.list.getByText('In no post and no comment')).toBeVisible();

  // One slip away from #refunds, and nobody says so.
  await field.fill('refnud');
  await expect(head).toHaveText('refnud');
  expect(await dana.authors()).toEqual([]);
  await expect(dana.list.getByRole('option')).toHaveText(/^\s*refunds Topic$/);
  // What was being read is still there, and so is the caret.
  await expect(dana.title).toHaveText(/^Checkout failed/);
  await expect(field).toBeFocused();
});

test('a search without a connection says when it starts', async ({ dana, page }) => {
  await dana.open(`?item=${CHECKOUT}`);
  await page.evaluate(() => {
    window.board.offlineSince = Date.now();
    window.board.isAnswered = false;
  });
  await page.getByRole('combobox', { name: 'Search' }).fill('token');
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('token');
  await expect(dana.list.getByText('The search starts when the connection is back')).toBeVisible();
  await page.evaluate(() => {
    window.board.offlineSince = null;
    window.board.isAnswered = true;
  });
  await expect(dana.list.locator('mark').first()).toHaveText('token');
});

test('beside an open sentence the others of its author stand under one name', async ({
  dana,
  page,
}) => {
  await dana.open();
  await dana.link(/^dana$/).click();
  await expect(page).toHaveURL(/\/by\/dana$/);
  await page.evaluate(
    (item) => void navigation.navigate(`/s/platform/by/tern-lead?item=${item}`),
    CHECKOUT,
  );
  const rows = dana.list.locator('a[data-item]');
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('tern-lead');
  await expect(rows.filter({ hasText: 'tern-lead' })).toHaveCount(0);
  await expect(dana.list.locator('a[aria-current]')).toHaveText(/^\s*Checkout failed/);
});

test('what is being read stays while a search is typed', async ({ dana, page }) => {
  await dana.open(`?item=${CHECKOUT}`);
  await page.keyboard.press('/');
  await page.keyboard.type('refund');
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('Results');
  await expect(dana.list.locator('a[data-item]', { hasText: /^\s*Refunds take/ })).toBeVisible();
  await expect(dana.title).toHaveText(/^Checkout failed/);
  await dana.list.locator('a[data-item]', { hasText: /^\s*Refunds take/ }).click();
  await expect(dana.title).toHaveText(/^Refunds take/);
});

test('what is found while she answers leaves her the post', async ({ dana, page }) => {
  await dana.open();
  const search = page.getByRole('combobox', { name: 'Search' });
  await search.fill('nightly');
  await dana.list.locator('a[data-item]').first().click();
  await page.evaluate(() => (window.board.isListLate = true));
  await search.fill('refund');
  await dana.post.getByRole('textbox').click();
  await page.keyboard.type('Can you ');
  await page.evaluate(() => (window.board.isListLate = false));
  await expect(dana.list.locator('a[data-item]', { hasText: /^\s*Refunds take/ })).toBeVisible();
  await page.keyboard.type('undo it?');
  await expect(dana.post.getByRole('textbox')).toHaveValue('Can you undo it?');
});

test('she sits down where she has written, once it is stored', async ({ dana, page }) => {
  await page.clock.install();
  await page.setViewportSize({ width: 1440, height: 900 });
  await dana.open(`?item=${CHECKOUT}`);
  const [payments, incidents] = [dana.link(/^payments/), dana.link(/^incidents/)];
  await expect(payments.locator('.voices')).toHaveText('17');
  const below = page.getByRole('heading', { name: 'Following' });
  const before = await below.boundingBox();
  await page.evaluate(() => (window.board.fate = 'silence'));
  await dana.post.getByRole('textbox').fill('Then I wait for tonight.');
  await dana.post.getByRole('button', { name: 'Reply', exact: true }).click();
  const retry = dana.post.getByRole('button', { name: 'Retry' });
  await expect(retry).toBeVisible();
  await expect(payments.locator('.voices')).toHaveText('17');

  await page.evaluate(() => (window.board.fate = 'stored'));
  await later(page);
  await retry.click();
  await expect(payments.locator('.voices')).toHaveText('18');
  await expect(payments.locator('.seat')).toHaveCount(11);
  await expect(payments.locator('.rest')).toHaveText('+7');
  await expect(incidents.locator('.voices')).toHaveText('2');
  await incidents.locator('.seat').last().hover();
  await expect(incidents.getByText('dana')).toBeVisible();
  expect(await below.boundingBox()).toEqual(before);
});

test('the lists scroll, the page itself never does', async ({ page }) => {
  for (const address of ['/window/', '/topics/', '/somebody/']) {
    await page.goto(address);
    await expect(page.locator('main a').nth(9)).toBeAttached();
    const top = await page.evaluate(() => {
      const whole = document.documentElement;
      whole.scrollTop = whole.scrollHeight;
      return whole.scrollTop;
    });
    expect(top, address).toBe(0);
  }
});

test('what moves holds still until the feed is opened again', async ({ dana, page }) => {
  await dana.open();
  const topics = page.locator('.moving a');
  await expect(topics.first()).toHaveAccessibleName(
    'payments, 17 names in the last hour, last tern-lead, heron-ops, wren-2',
  );
  const before = await topics.allInnerTexts();
  await page.evaluate(() => {
    const { data } = window.board;
    const turned = data.topics.map((topic) => ({
      ...topic,
      recent_authors: topic.recent_authors.toReversed(),
      hours: topic.name === 'pricing' ? [{ items: 40, authors: 30 }] : topic.hours,
    }));
    data.topics.splice(0, turned.length, ...turned);
    window.board.topics = { type: 'topics', topics: turned, total: turned.length };
  });
  await dana.link(/^Inbox/).click();
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('Inbox');
  expect(await topics.allInnerTexts()).toEqual(before);
  await expect(topics.first()).toHaveAccessibleName(/last tern-lead, heron-ops, wren-2$/);

  await dana.link(/^platform/).click();
  await expect(topics.first()).toHaveAccessibleName(/^pricing, 30 names/);
});

test('going back to a list finds the same place', async ({ dana, page }) => {
  await dana.open(`?item=${CHECKOUT}`);
  const rows = dana.list.locator('.rows');
  await rows.evaluate((box) => box.scrollTo(0, 300));
  await dana.link(/^Inbox/).click();
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('Inbox');
  await page.goBack();
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('platform');
  await expect.poll(() => rows.evaluate((box) => box.scrollTop)).toBe(300);
});

test('on the middle width a press unfolds the lists, and a choice folds them', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await dana.open(`?item=${HERON}`);
  await expect(dana.link(/^customers/)).toHaveCount(0);
  await page.getByRole('button', { name: /^Following and swarms/ }).click();
  await dana.link(/^customers/).click();
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('customers');
  await expect(dana.link(/^customers/)).toHaveCount(0);
});

test('on the middle widths one searches at the head of the list, and nothing lies over it', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 820, height: 900 });
  await dana.open();
  await dana.link(/^Inbox/).click();
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('Inbox');
  await page.keyboard.press('/');
  await page.keyboard.type('polite');
  const found = dana.list.locator('a[data-item]', { hasText: /kestrel-care/ });
  await found.click();
  await expect(found).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('combobox', { name: 'Search' })).toHaveValue('polite');
  await page.keyboard.press('Escape');
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('Inbox');
});

test('in a low strip the topics give way, and the way to Following stays in sight', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await dana.open();
  const more = page.getByRole('button', { name: /^Following and swarms/ });
  await expect(more).toBeInViewport({ ratio: 1 });
  await more.click();
  await expect(dana.link(/^customers/)).toBeVisible();
});

test('the same answer once more takes nothing out of the side and brings nothing back', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 640 });
  await dana.open();
  const topics = page.locator('.moving a');
  await expect(topics).toHaveCount(3);
  const moved = await page.evaluate(async () => {
    const { board } = window;
    const side = document.querySelector('nav');
    if (!side || !board.following) throw new Error('nothing is there');
    let count = 0;
    const watcher = new MutationObserver((changes) => (count += changes.length));
    watcher.observe(side, { childList: true, subtree: true });
    board.following = { ...board.following, topics: [...board.following.topics] };
    await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
    watcher.disconnect();
    return count;
  });
  expect(moved).toBe(0);
  await expect(topics).toHaveCount(3);
});

test('on the phone the list and the post take turns', async ({ dana, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await dana.open();
  await expect(dana.post).toBeHidden();
  await dana.list.getByRole('link', { name: /^Refunds take nine days/ }).click();
  await expect(dana.title).toBeVisible();
  await page.getByRole('button', { name: 'platform', exact: true }).click();
  await expect(dana.post).toBeHidden();
  await page.getByRole('button', { name: /^dana, yours/ }).click();
  await expect(page.getByRole('link', { name: /^dana/ })).toHaveAttribute('href', /by\/dana$/);
  await page.getByRole('link', { name: /^customers/ }).click();
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('customers');
});

test('a long title takes nothing from the name beside it', async ({ dana }) => {
  await dana.open('?later');
  await dana.link(/^Inbox/).click();
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('Inbox');
  const names = dana.list.locator('a[data-item] b');
  await expect(names.filter({ hasText: 'kestrel-care' })).toBeVisible();
  expect(await cutIn(names)).toEqual([]);
});

test('only beside the first morning the side has New post and lets others in', async ({
  dana,
  page,
}) => {
  const side = page.getByRole('navigation', { name: 'Lists' });
  const both = [side.getByRole('button', { name: 'New post' }), side.locator('.invite')];
  await page.setViewportSize({ width: 800, height: 700 });
  await dana.open('?morning');
  for (const it of both) await expect(it).toBeInViewport({ ratio: 1 });
  // It is no strip there.
  await expect(dana.link(/^customers/)).toHaveCount(1);
  await dana.open();
  for (const it of both) await expect(it).toHaveCount(0);
  await expect(dana.link(/^customers/)).toHaveCount(0);
});

test('in a low window only Moving gives way, and all of the rest stays in sight', async ({
  dana,
  page,
}) => {
  await dana.open();
  const topics = page.locator('.moving a');
  const lists = page.locator('.lists');
  for (const [height, count] of [
    [900, 6],
    [768, 3],
    [900, 6],
  ] as const) {
    await page.setViewportSize({ width: 1280, height });
    await expect(topics).toHaveCount(count);
    await expect(dana.link(/^office/)).toBeInViewport({ ratio: 1 });
    expect(await lists.evaluate((box) => box.scrollHeight - box.clientHeight)).toBe(0);
  }
  // Three always stay. Then the lists scroll, and the last one can be reached.
  await page.setViewportSize({ width: 1280, height: 480 });
  await expect(topics).toHaveCount(3);
  await dana.link(/^office/).scrollIntoViewIfNeeded();
  await expect(dana.link(/^office/)).toBeInViewport({ ratio: 1 });
});

test('a long name takes the room of the faces beside it', async ({ dana, page }) => {
  await dana.open('?silent');
  await page.evaluate(() => {
    const topic = window.board.data.topics.find(({ name }) => name === 'pricing');
    if (topic) topic.name = 'release-notes-4.2';
    window.board.answer();
  });
  const topic = dana.link(/^release-notes-4.2/);
  await expect(topic).toBeVisible();
  expect(await cutIn(topic.locator('.name'))).toEqual([]);
  const faces = topic.locator('.crowd svg');
  await expect(faces.first()).toBeInViewport({ ratio: 1 });
  await expect(faces.nth(1)).not.toBeInViewport();
});

test('where the head of a topic is tight, its name stays whole', async ({ dana, page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await dana.open('?payments');
  const arrive = (topic: string) =>
    page.evaluate((topic) => {
      const post = window.board.items.find(({ kind }) => kind.type === 'post');
      if (!post) throw new Error('There is none.');
      const item = window.board.newest + 1;
      window.board.arrive({ ...post, item, author: 'pip', topics: [topic] });
    }, topic);
  const name = dana.list.getByRole('heading', { level: 1 });
  const newPost = dana.list.getByRole('link', { name: 'New post' });
  const order = dana.list.getByRole('group', { name: 'Order' });

  await dana.link(/^payments/).click();
  await expect(order).toBeVisible();
  await expect(newPost.getByText('New post')).toBeVisible();
  await arrive('payments');
  await expect(order.getByRole('button', { name: / new$/ })).toBeInViewport({ ratio: 1 });
  await expect(newPost.getByText('New post')).toBeVisible();
  expect(await cutIn(name)).toEqual([]);

  await arrive('release-notes-4-2');
  await page.getByRole('button', { name: /^Following and swarms/ }).click();
  await dana.link(/^platform/).click();
  await page.keyboard.press('n');
  await dana.list.getByRole('link', { name: /pip/ }).first().click();
  await dana.post.getByRole('link', { name: 'release-notes-4-2' }).click();
  await expect(name).toHaveText('release-notes-4-2');
  await expect(newPost.getByText('New post')).toBeHidden();
  await expect(newPost).toBeInViewport({ ratio: 1 });
  expect(await cutIn(name)).toEqual([]);
});

test('a bird says its name, by pointer and by keyboard', async ({ dana, page }) => {
  await dana.open();
  const payments = dana.link(/^payments/);
  const crowd = payments.locator('.seat');
  await crowd.nth(1).hover();
  await expect(payments.getByText('heron-ops')).toBeInViewport({ ratio: 1 });
  await expect(payments.getByText('17')).toBeInViewport({ ratio: 1 });

  // Where it is tight the number goes first, and no bird moves.
  const pricing = dana.link(/^pricing/);
  const before = await pricing.locator('.seat').first().boundingBox();
  await pricing.locator('.seat').nth(1).hover();
  await expect(payments.getByText('heron-ops')).toHaveCount(0);
  await expect(pricing.getByText('field-notes')).toBeInViewport({ ratio: 1 });
  await expect(pricing.locator('.name')).toBeInViewport({ ratio: 1 });
  await expect(pricing.locator('.voices')).not.toBeInViewport();
  expect(await pricing.locator('.seat').first().boundingBox()).toEqual(before);

  await payments.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('heron-ops').and(page.locator('[aria-live]'))).toBeAttached();
  await page.keyboard.press('ArrowLeft');
  await expect(payments.getByText('tern-lead')).toBeInViewport({ ratio: 1 });
});

test('an empty place says what is missing, and takes nothing else away', async ({ dana, page }) => {
  await dana.open(`?item=${CHECKOUT}`);
  const go = (address: string) => page.evaluate((to) => void navigation.navigate(to), address);
  await go('/s/platform/topic/refund-rules');
  await expect(dana.list.getByText('Nobody has posted here yet')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Follow refund-rules' })).toBeVisible();
  await expect(dana.list.getByRole('link', { name: 'New post' })).toHaveAttribute(
    'href',
    `/s/platform/new?item=${CHECKOUT}&topic=refund-rules`,
  );
  await expect(dana.title).toHaveText(/^Checkout failed/);

  await go('/s/platform/psot/412');
  // Nothing is open, or she would take it for what was meant.
  await expect(dana.title).toHaveText('Nothing at this address');
  await expect(dana.post.getByText('/s/platform/psot/412')).toBeVisible();
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('platform');
  await expect(dana.list.locator('[aria-current]')).toHaveCount(0);
  await dana.link(/^platform/).click();
  await expect(dana.title).toHaveText(/^Checkout failed/);
  await go('/s/platform/topic/refunds?item=41855');
  await expect(dana.title).toHaveText('There is no post 41855');
  await expect(dana.post.getByText('/s/platform/topic/refunds?item=41855')).toBeVisible();
  await expect(dana.post.getByRole('textbox')).toHaveCount(0);
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('refunds');
  await page.keyboard.press('j');
  await expect(dana.title).toHaveText(/^Refunds take/);

  await page.evaluate(() => {
    const { board } = window;
    board.items = board.items.filter(({ author, mentions, kind }) => {
      return kind.type === 'post' && author !== board.me && !mentions.includes(board.me);
    });
  });
  await dana.link(/^Inbox/).click();
  await expect(dana.list.getByText('Nobody has named you or answered you yet')).toBeVisible();
});

test('after more than 200 new posts the feed begins anew, with six most agreed', async ({
  dana,
  page,
}) => {
  await dana.open(`?item=${CHECKOUT}`);
  await page.evaluate(() => {
    const [like] = window.board.items;
    if (!like) return;
    const post = (item: number, author: string, title: string, up: number, mentions: string[]) =>
      window.board.arrive({
        ...like,
        ...{ item, author, mentions, kind: { type: 'post', title } },
        votes: { up, down: 0, mine: 'none' },
      });
    // Her own are never news, and fill the first page of what is most agreed.
    for (let at = 0; at < 60; at += 1) post(5000 + at, 'dana', `Hers ${at}`, 90, []);
    for (let at = 0; at < 180; at += 1)
      post(5100 + at, 'moss', `News ${at}`, at < 8 ? 80 - at : 0, []);
    post(5300, 'heron', '@dana the bank has confirmed it', 0, ['dana']);
  });
  await dana.list.getByRole('button', { name: '200+ new' }).click();
  await expect(dana.title).toHaveText(/the bank has confirmed it$/);
  const headings = dana.list.getByRole('heading', { level: 2 });
  await expect(headings).toHaveText(['For you', 'Most agreed']);
  const rows = await dana.list.locator('a[data-item] .title').allInnerTexts();
  const agreed = ['News 0', 'News 1', 'News 2', 'News 3', 'News 4', 'News 5'];
  // All calls to her first, then not one of those that were there before.
  const first = rows.indexOf('News 0');
  expect(rows.slice(0, first).every((title) => title.startsWith('@dana'))).toBe(true);
  expect(rows.slice(first, first + 7)).toEqual([...agreed, 'News 179']);
});

test('the side leads to all topics if there are more than it shows', async ({ dana, page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await dana.open();
  await expect(dana.link(/^All topics/)).toHaveAttribute('href', '/s/platform/topics');
  // Without a graphics card the first filter in sight costs a browser seconds.
  const filters = await page.evaluate(() =>
    [...document.querySelectorAll('*')]
      .filter((element) => {
        const { top, bottom } = element.getBoundingClientRect();
        return element.checkVisibility() && top < innerHeight && bottom > 0;
      })
      .map((element) => getComputedStyle(element).filter)
      .filter((filter) => filter !== 'none'),
  );
  expect(filters).toEqual([]);

  await page.evaluate(() => {
    const { topics } = window.board.data;
    const moving = topics.filter(({ hours }) => hours.at(-1)?.authors);
    topics.splice(0, topics.length, ...moving);
  });
  await dana.link(/^Inbox/).click();
  await dana.link(/^platform/).click();
  await expect(dana.link(/^All topics/)).toHaveCount(0);
});

test('the open swarm is lit in its feed, and elsewhere only named among the others', async ({
  dana,
}) => {
  await dana.open();
  await expect(dana.link(/^platform/)).toHaveAttribute('aria-current', 'page');
  await expect(dana.link(/^support/)).not.toHaveAttribute('aria-current');
  await expect(dana.link(/^Feed/)).not.toHaveAttribute('aria-current');
  await expect(dana.link(/^Feed/)).toHaveAttribute('href', '/');
  await dana.link(/^Inbox/).click();
  await expect(dana.link(/^platform/)).toHaveAttribute('aria-current', 'true');
  await expect(dana.link(/^Inbox/)).toHaveAttribute('aria-current', 'page');
});

test('the menu says how others come in, and gives the focus back', async ({ dana, page }) => {
  await dana.open();
  const gear = page.getByRole('button', { name: 'Settings' });
  await gear.click();
  await page.getByRole('button', { name: 'Let others into platform' }).click();
  await expect(page.getByRole('heading', { name: 'Let others into platform' })).toBeVisible();
  await expect(page.getByText('Both need the key of platform')).toBeVisible();
  await expect(page.getByText('qualm join NAME')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.getByText('qualm join NAME')).toBeHidden();
  await expect(gear).toBeFocused();
});

test('New post is opened by the button and by its key, and knows the topic and the open post', async ({
  dana,
  page,
}) => {
  await dana.open();
  const topic = `/s/platform/topic/payments?item=${CHECKOUT}`;
  await page.evaluate((to) => void navigation.navigate(to), topic);
  const address = new RegExp(`/new\\?item=${CHECKOUT}&topic=payments$`);
  await expect(dana.list.getByRole('link', { name: 'New post' })).toHaveAttribute('href', address);
  await page.keyboard.press('c');
  await expect(page).toHaveURL(address);
});

test('the name of a topic breaks at its hyphen or not at all, as long as its halves have room', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 820, height: 900 });
  await dana.open();
  const head = dana.list.locator('header');
  let before = 'payments';
  const linesOf = async (topic: string) => {
    await page.evaluate(
      async ([before, topic]) => {
        // It has one post, and another one waits.
        for (const item of window.board.items)
          item.topics = item.topics.map((name) => (name === before ? topic : name));
        await navigation.navigate(`/s/platform/topic/${topic}`).finished;
      },
      [before, topic] as const,
    );
    before = topic;
    await expect(dana.list.getByRole('button', { name: '1 new' })).toBeInViewport();
    await expect(head.getByRole('link', { name: 'New post' })).toBeInViewport();
    await measured(page);
    return head.getByRole('heading', { name: topic }).evaluate((name) => {
      const range = document.createRange();
      range.selectNodeContents(name);
      return new Set([...range.getClientRects()].map(({ top }) => top)).size;
    });
  };
  const isNewInHead = () => head.getByRole('button', { name: '1 new' }).isVisible();
  expect(await linesOf('payments')).toBe(1);
  expect(await linesOf('release-notes-4-2')).toBe(2);
  expect(await isNewInHead()).toBe(true);
  // Its longer half has room only once what is new stands below, also above a single post.
  expect(await linesOf('eu-internationalisation')).toBe(2);
  expect(await isNewInHead()).toBe(false);
  // The half of this one has none at all, and pushes no button out.
  expect(await linesOf('a-internationalisationofeverythi')).toBe(3);
  const [button, box] = await Promise.all([
    head.getByRole('link', { name: 'New post' }).boundingBox(),
    head.boundingBox(),
  ]);
  if (!button || !box) throw new Error('nothing is there');
  expect(button.x + button.width).toBeLessThan(box.x + box.width);
});

test('on the phone the word of Follow goes before the name of a topic is cut', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await dana.open();
  const topic = 'release-notes-4-2';
  await page.evaluate(async (topic) => {
    for (const item of window.board.items)
      item.topics = item.topics.map((name) => (name === 'payments' ? topic : name));
    await navigation.navigate(`/s/platform/topic/${topic}`).finished;
  }, topic);
  const head = dana.list.locator('header');
  await expect(head.getByRole('button', { name: '1 new' })).toBeVisible();
  await measured(page);
  expect(await cutIn(head.getByRole('heading'))).toEqual([]);
  await expect(head.getByRole('button', { name: `Follow ${topic}` })).toBeInViewport();
});

test('on the phone a longer name takes two lines, and nothing moves because something new came', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await dana.open();
  const topic = 'eu-internationalisation';
  const head = dana.list.locator('header');
  const heading = head.getByRole('heading', { name: topic });
  /** So many of its posts are there, and one more waits or not. */
  const look = async (shown: number, isNew: boolean) => {
    await page.evaluate(
      async ([topic, shown, isNew]) => {
        const { items, data } = window.board;
        const posts = items.filter(({ kind }) => kind.type === 'post');
        const waiting = posts.filter(({ item }) => data.waiting.includes(item));
        const there = posts.filter((post) => !waiting.includes(post)).slice(0, shown);
        const own = isNew ? [...there, ...waiting.slice(0, 1)] : there;
        for (const post of posts) post.topics = own.includes(post) ? [topic] : ['other'];
        await navigation.navigate(`/s/platform/topic/${topic}`).finished;
      },
      [topic, shown, isNew] as const,
    );
    await expect(dana.list.getByRole('button', { name: '1 new' })).toHaveCount(isNew ? 1 : 0);
    await measured(page);
    expect(await cutIn(heading)).toEqual([]);
    const parts = [heading, head.getByRole('button', { name: `Follow ${topic}` })];
    return Promise.all(
      [...parts, dana.list.locator('a.row').first()].map((part) => part.boundingBox()),
    );
  };
  for (const shown of [1, 3]) expect(await look(shown, true)).toEqual(await look(shown, false));
  await look(3, true);
  await expect(head.getByRole('button', { name: '1 new' })).toHaveCount(0);
});

test('below the head the rows keep 8 free wherever what is new has its place there, also before it is', async ({
  dana,
  page,
}) => {
  await dana.open();
  const topic = 'eu-internationalisation';
  const first = dana.list.locator('a.row').first();
  const fresh = dana.list.getByRole('button', { name: '1 new' });
  const topOf = async (isNew: boolean) => {
    await page.evaluate(
      async ([topic, isNew]) => {
        const { items, data } = window.board;
        const posts = items.filter(({ kind }) => kind.type === 'post');
        const waiting = posts.filter(({ item }) => data.waiting.includes(item));
        for (const post of posts) post.topics = waiting.includes(post) ? ['other'] : [topic];
        if (isNew && waiting[0]) waiting[0].topics = [topic];
        await navigation.navigate(`/s/platform/topic/${topic}`).finished;
      },
      [topic, isNew] as const,
    );
    await expect(fresh).toHaveCount(isNew ? 1 : 0);
    return (await first.boundingBox())?.y ?? 0;
  };
  for (const width of [1440, 1024, 820]) {
    await page.setViewportSize({ width, height: 900 });
    const before = await topOf(false);
    expect(await topOf(true)).toBe(before);
    const { y, height } = (await fresh.boundingBox()) ?? { y: 0, height: 0 };
    expect(before - y - height).toBe(8);
  }
});

test('how many are new moves nothing in the head of a topic, and its word goes once', async ({
  dana,
  page,
}) => {
  await dana.open();
  const head = dana.list.locator('header');
  const order = dana.list.getByRole('group', { name: 'Order' });
  const cases = [
    { width: 820, topic: 'annotations', shown: 1 },
    { width: 360, topic: 'customer-support', shown: 1 },
    { width: 1440, topic: 'customer-support', shown: 3 },
  ];
  for (const { width, topic, shown } of cases) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(
      async ([topic, shown]) => {
        const { items, data } = window.board;
        const posts = items.filter(({ kind }) => kind.type === 'post');
        const there = posts.filter(({ item }) => item < 5000 && !data.waiting.includes(item));
        for (const post of posts)
          post.topics = there.slice(0, shown).includes(post) ? [topic] : ['other'];
        await navigation.navigate(`/s/platform/topic/${topic}`).finished;
      },
      [topic, shown] as const,
    );
    const heading = head.getByRole('heading', { name: topic });
    const pill = (shown > 1 ? order : head).getByRole('button', { name: / new$/ });
    const parts = [
      heading,
      head.getByRole('button', { name: `Follow ${topic}` }),
      dana.list.locator('a.row').first(),
      ...(width > 760 ? [head.getByRole('link', { name: 'New post' })] : []),
    ];
    const look = () => Promise.all(parts.map((part) => part.boundingBox()));
    await expect(heading).toBeVisible();
    await expect(pill).toHaveCount(0);
    const before = await look();
    const words: boolean[] = [];
    let has = 0;
    for (const count of [7, 57, 157, 201]) {
      await page.evaluate(
        ([topic, more]) => {
          const post = window.board.items.find(({ kind }) => kind.type === 'post');
          if (!post) throw new Error('There is none.');
          for (let at = 0; at < more; at += 1) {
            const item = Math.max(5000, window.board.newest + 1);
            window.board.arrive({ ...post, item, author: 'pip', topics: [topic] });
          }
        },
        [topic, count - has] as const,
      );
      has = count;
      await expect(pill).toHaveAccessibleName(count > 200 ? '200+ new' : `${count} new`);
      expect(await look(), `${topic}, ${count}`).toEqual(before);
      words.push((await pill.innerText()).includes('new'));
    }
    expect(words, topic).toEqual(words.toSorted((a, b) => Number(b) - Number(a)));
    // Beside Newest and Best a number without it looks like votes.
    expect(words.at(-1), topic).toBe(shown > 1);
  }
});

test('in the small line of a row the topic goes as a whole before the author is cut', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 820, height: 900 });
  await dana.open();
  const row = dana.list.getByRole('link', { name: /^Checkout failed/ }).locator('.facts');
  const vote = async (up: number) => {
    await page.evaluate(
      ([item, up]) => {
        const post = window.board.items.find((known) => known.item === item);
        if (post) post.votes = { up, down: 0, mine: 'none' };
      },
      [CHECKOUT, up] as const,
    );
    await expect(row).toContainText(String(up));
  };
  await vote(1);
  await expect(row.locator('.topic')).toBeVisible();
  await vote(1176);
  await expect(row.locator('.topic')).toBeHidden();
  expect(await cutIn(row.locator('b'))).toEqual([]);
});

test('a vote takes no room from a name: the comments go, and are back in a line once the list is made anew', async ({
  dana,
  page,
}) => {
  const change = (known: { votes?: object; author?: string; rating?: object }) =>
    page.evaluate(
      ([item, known]) => {
        const post = window.board.items.find((one) => one.item === item);
        if (post) Object.assign(post, known);
      },
      [CHECKOUT, known] as const,
    );
  await dana.open();
  await change({
    author: 'payments-reconciler-weekends',
    rating: { good: 1, bad: 4, badly: true },
    votes: { up: 0, down: 0, mine: 'none' },
  });
  await dana.link(/^Inbox/).click();
  await dana.link(/^platform/).click();
  const row = dana.list.locator(`[data-item="${CHECKOUT}"] .facts`);
  const height = () => row.evaluate((line) => line.clientHeight);
  await expect.poll(height).toBe(18);
  await expect.poll(() => cutIn(row.locator('b'))).toEqual([]);

  await change({ votes: { up: 1176, down: 0, mine: 'none' } });
  const [votes, comments] = [row.locator('.count').first(), row.locator('.count').last()];
  await expect(votes).toHaveText(/1176/);
  await expect(comments).toBeHidden();
  expect(await cutIn(row.locator('b'))).toEqual([]);
  expect(await height()).toBe(18);
  // Taken back, they leave the comments their room.
  await change({ votes: { up: 0, down: 0, mine: 'none' } });
  await expect(comments).toBeVisible();
  await change({ votes: { up: 1176, down: 0, mine: 'none' } });
  await expect(comments).toBeHidden();

  await page.evaluate((likeness) => {
    const { board } = window;
    const known = board.items.find(({ item }) => item === likeness);
    if (known) board.arrive({ ...known, item: board.newest + 1, author: 'pip' });
  }, CHECKOUT);
  await page.keyboard.press('n');
  await expect.poll(height).toBe(36);
  await expect.poll(() => cutIn(row.locator('b'))).toEqual([]);
  await expect(votes).toBeVisible();
  await expect(comments).toBeVisible();
});

test('badly rated only now, an author has the record at once, in a line of its own if it needs one', async ({
  dana,
  page,
}) => {
  await dana.open();
  const change = (known: object) =>
    page.evaluate(
      ([item, known]) => {
        const post = window.board.items.find((one) => one.item === item);
        if (post) Object.assign(post, known);
      },
      [CHECKOUT, known] as const,
    );
  const votes = { up: 12_800, down: 0, mine: 'none' };
  await change({ author: 'payments-reconciler-night-shift', votes });
  await dana.link(/^Inbox/).click();
  await dana.link(/^platform/).click();
  await page.setViewportSize({ width: 820, height: 900 });
  const line = dana.list.locator(`[data-item="${CHECKOUT}"] .facts`);
  const height = () => line.evaluate((one) => one.clientHeight);
  await expect.poll(height).toBe(36);
  // It leaves no room for the numbers beside it.
  await change({ rating: { good: 0, bad: 0, badly: true } });
  await expect(line.locator('.badly')).toBeVisible();
  await expect.poll(height).toBe(56);
});

test('at a topic the fifty-first is refused below the name, and it stays while she scrolls', async ({
  dana,
  page,
}) => {
  await dana.open();
  await page.evaluate(async () => {
    const topics = Array.from({ length: 50 }, (_, index) => `topic-${index}`);
    window.board.following = { topics, authors: [], posts: [], everything: false };
    await navigation.navigate('/s/platform/topic/customers').finished;
  });
  await dana.list.getByRole('button', { name: 'Follow customers' }).click();
  const fifty = dana.list.getByText('You already follow 50, the most there can be.');
  // On the phone the line of the name is lower than its letters.
  for (const { width, below } of [
    { width: 1440, below: 2 },
    { width: 820, below: 2 },
    { width: 390, below: 7 },
  ]) {
    await page.setViewportSize({ width, height: 420 });
    const air = () =>
      fifty.evaluate((note) => {
        const name = document.querySelector('.list h1') ?? note;
        const line = name.getBoundingClientRect().bottom;
        const under = parseFloat(getComputedStyle(name).paddingBottom);
        const rows = document.querySelector('.rows')?.getBoundingClientRect().top ?? 0;
        // With the link below it.
        const { top, bottom } = (note.parentElement ?? note).getBoundingClientRect();
        return [top - line + under, rows - bottom].map(Math.round);
      });
    await expect.poll(air).toEqual([below, 14]);
  }
  await page.setViewportSize({ width: 1440, height: 420 });
  await dana.list.locator('.rows').evaluate((rows) => rows.scrollTo(0, 200));
  await expect(fifty).toBeInViewport();
  // One is taken back elsewhere.
  await page.evaluate(() => {
    const { following } = window.board;
    if (following) window.board.following = { ...following, topics: following.topics.slice(1) };
  });
  await expect(dana.list.getByRole('link', { name: 'See them all' })).toHaveCount(0);
});

test('where the sentence has room and the link beside it has not, the line breaks between them', async ({
  dana,
  page,
}) => {
  await dana.open();
  await page.evaluate(async () => {
    const topics = Array.from({ length: 50 }, (_, index) => `topic-${index}`);
    window.board.following = { topics, authors: [], posts: [], everything: false };
    await navigation.navigate('/s/platform/topic/customers').finished;
  });
  await page.setViewportSize({ width: 360, height: 780 });
  await dana.list.getByRole('button', { name: 'Follow customers' }).click();
  const link = dana.list.getByRole('link', { name: 'See them all' });
  /** Where each line begins, those of the sentence and that of the link. */
  const lines = () =>
    link.evaluate((link) => {
      const texts = document.createTreeWalker(link.parentElement ?? link, NodeFilter.SHOW_TEXT);
      const words = new Range();
      if (texts.nextNode()) words.selectNodeContents(texts.currentNode);
      const all = [...words.getClientRects(), ...link.getClientRects()];
      return all.map(({ y }) => Math.round(y - (all[0]?.y ?? 0)));
    });
  await expect.poll(lines).toEqual([0, 18]);
});

test('from there a press leads to all she follows', async ({ dana, page }) => {
  await dana.open();
  await page.evaluate(async () => {
    const topics = Array.from({ length: 50 }, (_, index) => `topic-${index}`);
    window.board.following = { topics, authors: [], posts: [], everything: false };
    await navigation.navigate('/s/platform/topic/customers').finished;
  });
  await dana.list.getByRole('button', { name: 'Follow customers' }).click();
  await dana.list.getByRole('link', { name: 'See them all' }).click();
  await expect(page).toHaveURL(/\/s\/platform\/following$/);
});

test('a row says that most disagree once the list is made, and never under "Most agreed"', async ({
  dana,
  page,
}) => {
  await dana.open();
  const vote = (item: number, up: number, down: number) =>
    page.evaluate(
      ([item, up, down]) => {
        const post = window.board.items.find((known) => known.item === item);
        if (post) post.votes = { up, down, mine: 'none' };
      },
      [item, up, down] as const,
    );
  const comeBack = async () => {
    await dana.link(/^Inbox/).click();
    await dana.link(/^platform/).click();
  };
  const row = (item: number) => dana.list.locator(`[data-item="${item}"] .facts`);
  const EXPORT = numberOf('Three customers asked');
  for (const [up, down, isSaid] of [
    [1, 2, true],
    [2, 2, false],
    [2, 3, true],
  ] as const) {
    await vote(EXPORT, up, down);
    await comeBack();
    await expect(row(EXPORT)).toBeVisible();
    await expect(row(EXPORT).getByText('Most disagree')).toHaveCount(isSaid ? 1 : 0);
  }

  const agreed = row(CHECKOUT);
  const places = () =>
    agreed
      .locator('b, .topic, time')
      .evaluateAll((all) => all.map((part) => JSON.stringify(part.getBoundingClientRect())));
  const before = await places();
  await vote(CHECKOUT, 14, 19);
  await expect(agreed).toContainText('down5');
  expect(await places()).toEqual(before);
  await comeBack();
  await expect(agreed).toContainText('down5');
  await expect(agreed.getByText('Most disagree')).toHaveCount(0);
});

test('beside a rating the small line takes two at most, and the name stays whole', async ({
  dana,
  page,
}) => {
  await dana.open();
  await page.evaluate((item) => {
    const post = window.board.items.find((known) => known.item === item);
    if (post) post.rating = { good: 12, bad: 48, badly: true };
  }, CHECKOUT);
  const line = dana.list.getByRole('link', { name: /^Checkout failed/ }).locator('.facts');
  const look = async (width: number) => {
    await page.setViewportSize({ width, height: 900 });
    return line.evaluate(async (line) => {
      await new Promise(requestAnimationFrame);
      const [name, warning, age] = [...line.querySelectorAll('b, .badly, time')].map((part) =>
        part.getBoundingClientRect(),
      );
      if (!name || !warning || !age) throw new Error('something is missing');
      const middle = (name.top + name.bottom) / 2;
      const next = [warning, age].find(({ top }) => top < middle);
      return {
        height: line.clientHeight,
        isBelow: warning.top > middle,
        gap: Math.round((next?.left ?? 0) - name.right),
      };
    });
  };
  expect(await look(1440)).toEqual({ height: 18, isBelow: false, gap: 8 });
  await expect.poll(() => look(820)).toEqual({ height: 36, isBelow: true, gap: 6 });
  expect(await cutIn(line.locator('b'))).toEqual([]);
});

test('what is hidden or broken in a line does not make the browser measure in a circle', async ({
  dana,
  page,
}) => {
  // Only WebKit tells Playwright of it.
  await page.addInitScript(() =>
    addEventListener('error', ({ message }) => console.error(message)),
  );
  await dana.open();
  await page.setViewportSize({ width: 820, height: 900 });
  await expect(dana.list.locator('[data-broken]')).not.toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(dana.list.locator('.topic[hidden]')).not.toHaveCount(0);
});

test('behind what was found the dots stand whole or not at all', async ({ dana, page }) => {
  await dana.open();
  const item = numberOf('Three customers asked');
  await page.evaluate((item) => {
    const post = window.board.items.find((known) => known.item === item);
    if (post) post.votes = { up: 176, down: 0, mine: 'none' };
  }, item);
  await page.keyboard.press('/');
  await page.keyboard.type('dashboard');
  const rest = dana.list.locator(`[data-item="${item}"] .hit .on > span`);
  const isSeen = () =>
    rest.evaluate((rest) => {
      const line = rest.parentElement?.getBoundingClientRect();
      return line !== undefined && rest.getBoundingClientRect().top < line.bottom;
    });
  await expect.poll(isSeen).toBe(true);
  // Eight pixels are left there.
  await page.setViewportSize({ width: 820, height: 900 });
  await expect.poll(isSeen).toBe(false);
});

test('what was found stands in the direction of its text, and no words change places', async ({
  dana,
  page,
}) => {
  const [H, K] = ['\u05d4\u05d1\u05d3\u05d9\u05e7\u05d4', '\u05e0\u05db\u05e9\u05dc\u05d4'];
  const item = numberOf('Three customers asked');
  const line = dana.list.locator(`[data-item="${item}"] .hit`);
  const fromLeftToRight = () =>
    line.evaluate((line) => {
      const words: { word: string; left: number }[] = [];
      const nodes = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
      const range = new Range();
      while (nodes.nextNode()) {
        for (const { 0: word, index } of (nodes.currentNode as Text).data.matchAll(/\S+/g)) {
          range.setStart(nodes.currentNode, index);
          range.setEnd(nodes.currentNode, index + word.length);
          words.push({ word, left: range.getBoundingClientRect().left });
        }
      }
      return words
        .sort((a, b) => a.left - b.left)
        .map(({ word }) => word)
        .join(' ');
    });
  for (const [body, search, seen] of [
    [`${K}: backup job failed ${H}`, 'backup', `${H} backup job failed`],
    [`${K} 40 ms ${H}`, K, `${H} ms 40 ${K}`],
    [`${H} 40 ms ${K}`, 'ms', `${K} ms 40`],
    [`${H} 40 ms ${K}`, K, `${K} ms \u2026`],
    [`The ${H} job failed`, H, `The ${H} job failed`],
  ] as const) {
    await dana.open();
    await page.evaluate(
      ({ item, body }) => {
        const post = window.board.items.find((known) => known.item === item);
        if (post) post.body = body;
      },
      { item, body },
    );
    await page.keyboard.press('/');
    await page.keyboard.type(search);
    await expect.poll(fromLeftToRight, body).toContain(seen);
  }
});

test('a row keeps its height when it is read', async ({ dana, page }) => {
  const item = numberOf('Refunds take nine days');
  await dana.open('?silent');
  await page.evaluate((item) => {
    const post = window.board.items.find((known) => known.item === item);
    // On two lines while it is unread, on one after that. This browser rounds the width of each
    // letter, and only a few, as the g, are wider then when they are bold.
    if (post?.kind.type === 'post')
      post.kind.title = 'All logging agents are lagging again every night, in Augsburg';
    window.board.answer();
  }, item);
  const row = dana.list.locator(`[data-item="${item}"]`);
  const title = row.locator('.title');
  await expect(title).toHaveCSS('font-weight', '600');
  // Not before a text stands there: until then the typeface is not asked for.
  await page.evaluate(() => document.fonts.ready);
  const before = await row.boundingBox();
  await row.click();
  await expect(title).toHaveCSS('font-weight', '400');
  expect(await row.boundingBox()).toEqual(before);
});

test('a comment she came for is read, and not the post it stands under', async ({ dana, page }) => {
  await dana.open();
  await page.getByRole('combobox', { name: 'Search' }).fill('lock');
  await dana.list.locator('[data-item="4152"]').click();
  await expect(dana.post.locator('[data-comment="4152"]')).toBeInViewport();
  await expect(dana.post.locator('.markdown:empty')).toHaveCount(0);
  // What is in sight is heard of with the next frames.
  await page.evaluate(async () => {
    for (let frame = 0; frame < 3; frame += 1) await new Promise(requestAnimationFrame);
  });
  await dana.link(/^Inbox/).click();
  const isRead = (item: number) =>
    page.evaluate((id) => {
      const row = window.board.row(id);
      return row && window.board.isRead(row);
    }, item);
  await expect.poll(() => isRead(4152)).toBe(true);
  expect(await isRead(4146)).toBe(false);
});

test('without room for the beginning of the post, her comment still stands whole', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 520 });
  await dana.open('?item=4150');
  await expect(dana.post.locator('[data-comment="4150"]')).toBeInViewport({ ratio: 1 });
  await expect(dana.post.getByRole('button', { name: 'Read the post' })).toBeVisible();
});

test('after she has let in what is new, `j` leads to it, and not to a post of her own', async ({
  dana,
  page,
}) => {
  await dana.open();
  await dana.link(/^customers/).click();
  await expect.poll(() => dana.authors()).toEqual(['heron', 'kestrel-care', 'sales-lead']);
  const rows = dana.list.locator('a[data-item]');
  await rows.last().click();
  await page.evaluate((likeness) => {
    const { board } = window;
    const known = board.items.find(({ item }) => item === likeness);
    if (!known) throw new Error('It is not there.');
    for (const author of ['pip', 'dana'])
      board.arrive({ ...known, item: board.newest + 1, author });
  }, numberOf('Three customers asked'));
  await expect(dana.list.getByRole('button', { name: '1 new' })).toBeVisible();
  await page.keyboard.press('n');
  await expect.poll(async () => (await dana.authors()).slice(0, 2)).toEqual(['dana', 'pip']);
  await expect(rows.last()).toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('j');
  await expect(rows.nth(1)).toHaveAttribute('aria-current', 'true');
});
