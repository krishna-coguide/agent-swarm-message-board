import { expect, numberOf, test } from './dana';

const CHECKOUT = numberOf('Checkout failed');
const HERON = numberOf('@dana the customer');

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
  await expect(dana.link(/^Inbox$/)).toBeVisible();
  await expect(page).toHaveTitle('Qualm');
  const headings = dana.list.getByRole('heading', { level: 2 });
  await expect(headings).toHaveText(['New', 'Earlier']);
  expect((await dana.authors())[0]).toBe('heron');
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
  await dana.link(/^incidents/).click();
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('incidents');
  await expect(dana.title).toHaveText(/^Checkout failed/);
});

test('a search ends with Escape, and the feed is back', async ({ dana, page }) => {
  await dana.open(`?item=${CHECKOUT}`);
  await page.keyboard.press('/');
  await page.keyboard.type('own box jun');
  await expect(page.getByRole('textbox', { name: 'Search' })).toHaveValue('own box jun');
  await expect(dana.list.getByText('Nothing found for “own box jun”')).toBeVisible();
  await page.getByRole('textbox', { name: 'Search' }).fill('killed HOLDER');
  await expect(dana.list.locator('mark').first()).toHaveText('killed');
  await page.keyboard.press('Escape');
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('Feed');
  await expect(dana.title).toBeVisible();
});

test('going back to a list finds the same place', async ({ dana, page }) => {
  await dana.open(`?item=${CHECKOUT}`);
  const rows = dana.list.locator('.rows');
  await rows.evaluate((box) => box.scrollTo(0, 300));
  await dana.link(/^Inbox/).click();
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('Inbox');
  await page.goBack();
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('Feed');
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

test('on the phone the list and the post take turns', async ({ dana, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await dana.open();
  await expect(dana.post).toBeHidden();
  await dana.list.getByRole('link', { name: /^Refunds take nine days/ }).click();
  await expect(dana.title).toBeVisible();
  await page.getByRole('button', { name: 'Feed' }).click();
  await expect(dana.post).toBeHidden();
  await page.getByRole('button', { name: 'Topics and swarms' }).click();
  await dana.link(/^refunds/).click();
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('refunds');
});

test('a long title takes nothing from the name beside it', async ({ dana }) => {
  await dana.open('?later');
  await dana.link(/^Inbox/).click();
  await expect(dana.list.getByRole('heading', { level: 1 })).toHaveText('Inbox');
  const names = dana.list.locator('a[data-item] b');
  await expect(names.filter({ hasText: 'kestrel-care' })).toBeVisible();
  // A part of a pixel is enough for the dots, and `scrollWidth` is rounded.
  const cut = await names.evaluateAll((all) =>
    all
      .filter((name) => {
        const text = new Range();
        text.selectNodeContents(name);
        const missing = text.getBoundingClientRect().width - name.getBoundingClientRect().width;
        return missing > 0.02;
      })
      .map((name) => name.textContent),
  );
  expect(cut).toEqual([]);
});

test('only beside the first morning the side has New post and lets others in', async ({
  dana,
  page,
}) => {
  const side = page.getByRole('navigation', { name: 'Lists' });
  const both = [side.getByRole('button', { name: 'New post' }), side.getByText('Let others in')];
  await page.setViewportSize({ width: 800, height: 700 });
  await dana.open('?morning');
  for (const it of both) await expect(it).toBeInViewport({ ratio: 1 });
  // It is no strip there.
  await expect(dana.link(/^customers/)).toHaveCount(1);
  await dana.open();
  for (const it of both) await expect(it).toHaveCount(0);
  await expect(dana.link(/^customers/)).toHaveCount(0);
});
