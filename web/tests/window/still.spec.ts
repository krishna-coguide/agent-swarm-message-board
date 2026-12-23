// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Locator, Page } from '@playwright/test';
import { atOnce, later } from '../press';
import { expect, numberOf, test } from './dana';

const CHECKOUT = numberOf('Checkout failed');

// In all three browsers: in WebKit the history has the state of the new entry later.
test('on the phone Back takes away what lies on top, and the page under it stays', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await dana.open();
  await page.getByRole('link', { name: /^Inbox/ }).click();
  const heading = dana.list.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText('Inbox');
  await page.getByRole('button', { name: /^dana, yours/ }).click();
  await page.getByRole('button', { name: 'Let others into platform' }).click();
  await expect(page.getByText('qualm join NAME')).toBeVisible();

  await page.goBack();
  await expect(page.getByText('qualm join NAME')).toBeHidden();
  const hers = page.getByRole('region', { name: 'Yours' });
  await expect(hers).toBeVisible();
  await hers.getByRole('link', { name: /^releases/ }).click();
  await expect(heading).toHaveText('releases');
  await expect(hers).toHaveCount(0);

  await page.goBack();
  await expect(hers).toBeVisible();
  await page.goBack();
  await expect(hers).toHaveCount(0);
  await expect(heading).toHaveText('Inbox');
  await expect(page).toHaveURL(/\/inbox$/);

  await page.goForward();
  await expect(hers).toBeVisible();
  await page.goForward();
  await expect(heading).toHaveText('releases');
  await expect(hers).toHaveCount(0);
});

// In all three browsers: Firefox leaves what it can see a part of where it is.
test('without a connection no row that Tab reaches stays behind the line, and a press moves none', async ({
  dana,
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 1024, height: 400 });
  await dana.open();
  await page.evaluate(() => (window.board.offlineSince = Date.now()));
  const line = dana.list.getByText(/^No connection since/).locator('..');
  const top = (await line.boundingBox())?.y ?? 0;
  const rows = dana.list.locator('a[data-item]');
  const lowest = (row: Locator) =>
    row.evaluate((element) => element.getBoundingClientRect().bottom);

  // By hand: the row under the line shows above it, and stays there.
  const bottoms = await Promise.all((await rows.all()).map(lowest));
  const half = bottoms.findIndex((bottom) => bottom > top + 4);
  const { x = 0, y = 0 } = (await rows.nth(half).boundingBox()) ?? {};
  expect(y).toBeLessThan(top);
  await page.mouse.click(x + 40, Math.min(y + 10, top - 2));
  await expect(rows.nth(half)).toHaveAttribute('aria-current');
  expect(await lowest(rows.nth(half))).toBe(bottoms[half]);

  await rows.first().focus();
  // Safari goes to links only with this key.
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  for (let step = 1; step <= 12; step += 1) {
    await page.keyboard.press(tab);
    await expect.poll(() => lowest(dana.list.locator(':focus'))).toBeLessThanOrEqual(top);
  }
  await expect(rows.first()).not.toBeInViewport();
});

// In all three browsers: what holds the page still differs in them.
test('new posts wait until they are let in, and what is being read does not move', async ({
  dana,
  page,
}) => {
  await dana.open(`?item=${CHECKOUT}`);
  const text = dana.post.getByText('Both workers read the old token');
  await expect(text).toBeVisible();
  // The place of a text is empty while it is read.
  await expect(dana.post.locator('.markdown:empty')).toHaveCount(0);
  const [before, rows] = [await text.boundingBox(), await dana.authors()];

  await page.evaluate((likeness) => {
    const { newest } = window.board;
    const { post } = window.board.thread(likeness);
    if (!post || post === 'gone') throw new Error('It is not loaded.');
    window.board.arrive({ ...post, item: newest + 1, author: 'pip', votes: { ...post.votes } });
  }, CHECKOUT);
  await expect(dana.list.getByRole('button', { name: '4 new' })).toBeVisible();
  expect(await dana.authors()).toEqual(rows);

  await page.keyboard.press('n');
  await expect(dana.list.getByRole('button', { name: /new$/ })).toHaveCount(0);
  expect(await dana.authors()).toContain('pip');
  expect(await text.boundingBox()).toEqual(before);
});

for (const [width, height] of [
  [1440, 900],
  [390, 844],
  // Too low for the whole conversation.
  [1000, 420],
] as const) {
  test(`the comment somebody came for stands there before its text, and stays there, ${width} wide`, async ({
    dana,
    page,
  }) => {
    await holdTexts(page);
    await page.addInitScript(() => (window.isLate = true));
    // Else the focus would still be scrolling.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height });
    await dana.open('?later&item=4185');
    const comment = page.getByRole('article').filter({ hasText: 'those are the 74 who wrote' });
    await expect.poll(() => shareInSight(comment)).toBeGreaterThanOrEqual(0.9);
    const shown = dana.post.getByRole('article');
    await expect(shown).toHaveCount(1);
    const later = dana.post.getByRole('button', { name: '162 later' });
    await expect(later).toBeHidden();
    expect(await isRead(page, 4185)).toBe(false);
    const top = async () => (await comment.boundingBox())?.y;
    const before = await top();

    await letTextsCome(page);
    await expect(later).toBeVisible();
    await expect(shown).toHaveCount(2);
    expect(await top()).toBe(before);

    await dana.post.getByRole('button', { name: '12 earlier' }).press('Enter');
    await expect(shown).toHaveCount(14);
    await expect(dana.post.locator('.markdown:empty')).toHaveCount(0);
    await expect.poll(top).toBe(before);
  });
}

test('the comment somebody came for is in sight below a post with a long beginning', async ({
  dana,
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 700 });
  await dana.open('?silent');
  await page.evaluate((item) => {
    const { board } = window;
    const post = board.items.find((known) => known.item === 4101);
    if (!post) throw new Error('It is not in data.json.');
    post.body = `${'The file is there, and nobody can read it. '.repeat(12)}\n\nAnd more.`;
    board.answer();
    navigation.navigate(`/s/platform/?item=${item}`);
  }, 4110);
  const comment = page.getByRole('article').filter({ hasText: "Tonight's run is the first" });
  await expect(comment).toBeInViewport({ ratio: 1 });
  const before = await comment.boundingBox();
  const earlier = dana.post.getByRole('button', { name: /earlier$/ });
  await earlier.press('Enter');
  await expect(earlier).toHaveCount(0);
  await expect(dana.post.locator('.markdown:empty')).toHaveCount(0);
  await expect.poll(() => comment.boundingBox()).toEqual(before);
});

for (const [item, width, what] of [
  [4182, 390, 'one that answers the post'],
  [4185, 390, 'one that answers another'],
  [4102, 390, 'the first of all'],
  [4153, 820, 'where the head gets another line'],
  [4155, 820, 'where the head loses a line'],
] as const) {
  test(`on a slow line the comment she came for stands there before the conversation, and stays there, ${what}`, async ({
    dana,
    page,
  }) => {
    await page.addInitScript(() => (window.isLate = true));
    await page.setViewportSize({ width, height: 844 });
    await dana.open(`?later&silent&item=${item}`);
    const comment = dana.post.locator(`[data-comment="${item}"]`);
    await expect(comment).toBeVisible();
    await expect(comment.locator('.first')).not.toBeEmpty();
    await expect(comment.getByRole('button', { name: /^Reply/ })).toBeDisabled();
    expect(await isRead(page, item)).toBe(false);
    const before = await comment.boundingBox();

    await page.evaluate(() => window.board.answer());
    await expect(comment.getByRole('button', { name: /^Reply/ })).toBeEnabled();
    await expect(dana.post.locator('.first, .markdown:empty')).toHaveCount(0);
    expect(await comment.boundingBox()).toEqual(before);
    await expect.poll(() => isRead(page, item)).toBe(true);
  });
}

test('the comment she came for stays there also if the browser tells the widths in the head after the last text', async ({
  dana,
  page,
}) => {
  await page.addInitScript(() => {
    window.isLate = true;
    const { ResizeObserver } = window;
    const measured: (() => void)[] = [];
    window.measure = () => {
      for (const tell of measured.splice(0)) tell();
    };
    window.ResizeObserver = class extends ResizeObserver {
      constructor(tell: ResizeObserverCallback) {
        super((entries, observer) => {
          const isHead = entries.some(({ target }) => target.closest('.by'));
          if (isHead && window.isMeasuredLate) measured.push(() => tell(entries, observer));
          else tell(entries, observer);
        });
      }
    };
  });
  await page.setViewportSize({ width: 820, height: 844 });
  await dana.open('?later&silent&item=4155');
  const comment = dana.post.locator('[data-comment="4155"]');
  await expect(comment.locator('.first')).not.toBeEmpty();
  const before = await comment.boundingBox();

  await page.evaluate(() => {
    window.isMeasuredLate = true;
    window.board.answer();
  });
  await expect(comment.getByRole('button', { name: /^Reply/ })).toBeEnabled();
  await expect(dana.post.locator('.first, .markdown:empty')).toHaveCount(0);
  await expect(dana.post.locator('.comments.coming')).toHaveCount(0);
  await page.evaluate(() => window.measure());
  expect(await comment.boundingBox()).toEqual(before);
});

test('letters after "r" are no keys while the conversation is on its way, and then the caret is in the field', async ({
  dana,
  page,
}) => {
  await page.addInitScript(() => (window.isLate = true));
  await dana.open('?later&silent&item=4185');
  await expect(dana.post.locator('[data-comment="4185"]')).toBeVisible();
  const votes = () => page.evaluate(() => window.board.items.map(({ votes }) => votes.mine));
  const [before, address] = [await votes(), page.url()];
  await page.keyboard.type('rdcu');

  await page.evaluate(() => window.board.answer());
  const field = dana.post.getByRole('textbox');
  await expect(field).toBeFocused();
  await page.keyboard.type('The build is mine.');
  await expect(field).toHaveValue('The build is mine.');
  expect(await votes()).toEqual(before);
  expect(page.url()).toBe(address);
});

test('the caret stays where she writes by the time the conversation comes', async ({
  dana,
  page,
}) => {
  await dana.open('?later&silent&item=4185');
  await page.keyboard.type('r');
  const search = page.getByRole('combobox', { name: 'Search' });
  await search.click();
  await page.keyboard.type('pay');
  await page.evaluate(() => window.board.answer());
  await expect(dana.post.getByRole('textbox')).toBeVisible();
  await page.keyboard.type('ments');
  await expect(search).toHaveValue('payments');
});

test('late the head of the post stays above a comment that answers it, and opens where it stands', async ({
  dana,
  page,
}) => {
  await holdTexts(page);
  await page.addInitScript(() => (window.isLate = true));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await dana.open('?later&item=4182');
  await expect(dana.title).toBeVisible();
  const head = await dana.title.boundingBox();
  const comment = dana.post.locator('[data-comment="4182"]');
  await expect(comment).toBeVisible();
  expect(await dana.title.boundingBox()).toEqual(head);

  await dana.post.getByRole('button', { name: 'Read the post' }).click();
  await expect(dana.post.locator('.text .bars')).toBeVisible();
  await expect(comment).toBeVisible();
  expect(await isRead(page, CHECKOUT)).toBe(false);
  await letTextsCome(page);
  await expect(dana.post.getByRole('button', { name: 'Read the rest' })).toBeVisible();
  await expect.poll(() => isRead(page, CHECKOUT)).toBe(true);
  expect(await dana.title.boundingBox()).toEqual(head);

  await expect(dana.post.locator('.markdown:empty, .bars')).toHaveCount(0);
  const top = async () => (await comment.boundingBox())?.y;
  const before = await top();
  await dana.post.getByRole('button', { name: '9 earlier' }).press('Enter');
  await expect(dana.post.getByRole('button', { name: /earlier$/ })).toHaveCount(0);
  await expect(dana.post.locator('.markdown:empty, .bars')).toHaveCount(0);
  await expect.poll(top).toBe(before);
});

test('a text of the post that comes late moves nothing if she has scrolled past its place, and is not read', async ({
  dana,
  page,
}) => {
  await holdTexts(page);
  await page.addInitScript(() => (window.isLate = true));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 600 });
  await dana.open('?later&item=4182');
  await dana.post.getByRole('button', { name: 'Read the post' }).click();
  const bars = dana.post.locator('.text .bars');
  await expect(bars).toBeVisible();
  await dana.post.locator('.scroll').evaluate((box) => box.scrollTo(0, 250));
  await expect(bars).not.toBeInViewport();
  const comment = dana.post.locator('[data-comment="4182"]');
  const top = async () => (await comment.boundingBox())?.y;
  const before = await top();
  await letTextsCome(page);
  await expect(dana.post.getByRole('button', { name: 'Read the rest' })).toBeAttached();
  await expect(dana.post.locator('.markdown:empty, .bars')).toHaveCount(0);
  await expect.poll(top).toBe(before);
  // By then the browser has said what is in sight.
  await page.evaluate(
    () => new Promise((done) => new IntersectionObserver(done).observe(document.body)),
  );
  expect(await isRead(page, CHECKOUT)).toBe(false);
  await dana.post.locator('.scroll').evaluate((box) => box.scrollTo(0, 0));
  await expect.poll(() => isRead(page, CHECKOUT)).toBe(true);
});

test('late, at the end of the page, nothing moves when the texts below come', async ({
  dana,
  page,
}) => {
  await holdTexts(page);
  await page.addInitScript(() => (window.isLate = true));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 420 });
  await dana.open('?later&item=4182');
  const comment = dana.post.locator('[data-comment="4182"]');
  await expect(comment).toBeVisible();
  await comment.hover();
  await page.mouse.wheel(0, 3000);
  const left = () =>
    dana.post
      .locator('.scroll')
      .evaluate((box) => box.scrollHeight - box.clientHeight - box.scrollTop);
  await expect.poll(left).toBeLessThan(1);
  const top = async () => (await comment.boundingBox())?.y;
  const before = await top();
  await letTextsCome(page);
  await expect(dana.post.locator('.first, .markdown:empty')).toHaveCount(0);
  expect(await top()).toBe(before);
});

test('late the post is a line where its head leaves no room for the comment somebody came for', async ({
  dana,
  page,
}) => {
  await holdTexts(page);
  await page.addInitScript(() => (window.isLate = true));
  await page.setViewportSize({ width: 1000, height: 420 });
  await dana.open('?later&item=4182');
  const comment = page.getByRole('article').filter({ hasText: '312 orders failed' });
  await expect(comment).toBeInViewport({ ratio: 1 });
  await expect(dana.title).toHaveCount(0);
  await expect(dana.post.getByRole('button', { name: 'Read the post' })).toBeInViewport();
});

test('where only the head of the post has room, no comment stands there without its text', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 680 });
  await dana.open('?silent');
  await page.evaluate(() => {
    const { board } = window;
    const post = board.items.find((known) => known.item === 4101);
    if (!post) throw new Error('It is not in data.json.');
    post.body = 'The file is there, and nobody can read it. '.repeat(12);
    board.answer();
    navigation.navigate('/s/platform/?item=4110');
  });
  // In the first look at which she is there.
  const undrawn = await dana.post.locator('[data-comment="4110"]').evaluate(
    (hers) =>
      new Promise<number>((done) => {
        const look = () => {
          if (hers.checkVisibility({ visibilityProperty: true }))
            done(document.querySelectorAll('.comments .markdown:empty').length);
          else setTimeout(look);
        };
        look();
      }),
  );
  expect(undrawn).toBe(0);
  await expect(dana.post.getByRole('article')).not.toHaveCount(1);
  await expect(dana.post.getByRole('button', { name: 'Read the post' })).toBeVisible();
});

test('the comment somebody came for stays where it is, also if all others have room', async ({
  dana,
  page,
}) => {
  await holdTexts(page);
  await page.addInitScript(() => (window.isLate = true));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 1200 });
  await dana.open('?item=4159');
  const comment = dana.post.locator('[data-comment="4159"]');
  const top = async () => (await comment.boundingBox())?.y;
  await expect(comment).toBeVisible();
  await letTextsCome(page);
  await expect(dana.post.getByRole('button', { name: /later$/ })).toBeVisible();
  const before = await top();
  const earlier = dana.post.getByRole('button', { name: /earlier$/ });
  await earlier.press('Enter');
  await expect(earlier).toHaveCount(0);
  await expect(dana.post.locator('.markdown:empty')).toHaveCount(0);
  await expect.poll(top).toBe(before);
});

test('what was folded away counts as read only once its text is there again', async ({
  dana,
  page,
}) => {
  await holdTexts(page);
  // The later ones have room only as long as they are empty.
  await page.setViewportSize({ width: 390, height: 700 });
  await dana.open();
  await letTextsCome(page);
  await dana.goTo(4159);
  const more = dana.post.getByRole('button', { name: '3 later' });
  await expect(more).toBeVisible();
  await page.evaluate(() => (window.holdsTexts = true));
  await more.click();
  await expect(dana.post.locator('.markdown:empty')).toHaveCount(3);
  // By then the browser has said what is in sight.
  await page.evaluate(
    () => new Promise((done) => new IntersectionObserver(done).observe(document.body)),
  );
  expect(await isRead(page, 4162)).toBe(false);
  await letTextsCome(page);
  await expect.poll(() => isRead(page, 4162)).toBe(true);
});

test('a comment taller than the window shows its beginning, and what answers it is in sight', async ({
  dana,
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 700 });
  await dana.open('?silent');
  await page.evaluate(() => {
    const { board } = window;
    const hers = board.items.find((known) => known.item === 4110);
    if (!hers) throw new Error('It is not in data.json.');
    hers.body = 'It stops at the same table again. '.repeat(40);
    board.answer();
    navigation.navigate('/s/platform/?item=4110');
  });
  const comment = dana.post.locator('[data-comment="4110"]');
  await expect(comment).toBeVisible();
  const box = dana.post.locator('.scroll');
  const under = async () =>
    ((await comment.boundingBox())?.y ?? 0) - ((await box.boundingBox())?.y ?? 0);
  await expect.poll(under).toBeCloseTo(10, 0);
  await comment.getByRole('button', { name: /^Reply/ }).click();
  await expect(dana.post.getByRole('textbox')).toBeFocused();
  expect(await under()).toBeCloseTo(10, 0);

  // Others after it are not shown, and what she sends stands before them.
  await page.evaluate(() => (window.board.fate = 'silence'));
  await dana.post.getByRole('textbox').fill('Then I look at that table. '.repeat(8));
  await dana.post.getByRole('textbox').press('Control+Enter');
  const sent = page.getByRole('article').filter({ hasText: 'Then I look at that table.' });
  await expect(dana.post.getByRole('button', { name: /later$/ })).toBeAttached();
  await expect(sent).toBeInViewport({ ratio: 1 });
  // The answer comes without a press.
  await page.evaluate(() => {
    window.board.fate = 'stored';
    window.board.unsettled[0]?.retry();
  });
  await expect(sent).toBeInViewport({ ratio: 1 });
});

test('what she answers stands from the first moment where it will stand once stored', async ({
  dana,
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 900 });
  await dana.open('?item=4170');
  await page.evaluate(() => (window.board.fate = 'late'));
  const answered = dana.post.locator('[data-comment="4170"]');
  await answered.getByRole('button', { name: /^Reply/ }).click();
  const text = 'Then I look at that table. '.repeat(12);
  await dana.post.getByRole('textbox').fill(`${text}\n\n${text}`);
  await dana.post.getByRole('textbox').press('Control+Enter');
  const sent = dana.post.getByRole('article').filter({ hasText: 'Then I look at that table.' });
  await expect(sent.locator('.markdown > *')).toHaveCount(2);
  await expect(sent).toBeInViewport({ ratio: 1 });
  const place = async () => {
    const box = await sent.boundingBox();
    return [box?.x, box?.y, box?.width, box?.height].map((edge) => Math.round(edge ?? 0));
  };
  const before = await place();
  expect(before[0]).toBeGreaterThan((await answered.boundingBox())?.x ?? 0);
  // Directly above the field, although the page is shorter until its text is drawn.
  const [, top = 0, , height = 0] = before;
  const box = await dana.post.locator('.scroll').boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0) - top - height).toBeLessThan(40);

  await page.evaluate(() => {
    window.board.fate = 'stored';
    window.board.unsettled[0]?.retry();
  });
  await expect(sent.getByRole('button', { name: 'Reply to dana' })).toBeVisible();
  await expect(sent.locator('.markdown > *')).toHaveCount(2);
  expect(await place()).toEqual(before);
});

for (const [width, height] of [
  [390, 700],
  [1440, 480],
] as const)
  test(`what waits below a comment taller than the window stays in sight until it is posted, ${width}`, async ({
    dana,
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height });
    await dana.open('?silent');
    await page.evaluate(() => {
      const { board } = window;
      const hers = board.items.find((known) => known.item === 4110);
      if (!hers) throw new Error('It is not in data.json.');
      hers.body = 'It stops at the same table again. '.repeat(90);
      board.answer();
      navigation.navigate('/s/platform/?item=4110');
    });
    const comment = dana.post.locator('[data-comment="4110"]');
    await comment.getByRole('button', { name: /^Reply/ }).click();
    const field = dana.post.getByRole('textbox');
    await expect(field).toBeFocused();
    await page.evaluate(() => (window.board.fate = 'silence'));
    await field.fill('Then I look at that table. '.repeat(6));
    await field.press('Control+Enter');
    const sent = page.getByRole('article').filter({ hasText: 'Then I look at that table.' });
    await expect(dana.post.getByRole('button', { name: /later$/ })).toBeAttached();
    await expect(sent).toBeInViewport({ ratio: 1 });
    const turn = (type: 'queued' | 'refused') =>
      page.evaluate((type) => {
        const limit = 'swarm_items';
        const state =
          type === 'queued'
            ? { type, limit, until: Date.now() + 840_000, isAgain: false }
            : { type, refusal: { code: 'over_limit', limit, seconds: 840 } };
        Object.assign(window.board.unsettled[0] ?? {}, { state });
      }, type);
    // Above the field there are two lines more now.
    await turn('queued');
    await expect(sent.getByRole('button', { name: 'Take back' })).toBeInViewport({ ratio: 1 });
    await expect(sent).toBeInViewport({ ratio: 1 });
    await turn('refused');
    await expect(sent.getByText('Not posted yet')).toBeVisible();
    await expect(sent).toBeInViewport({ ratio: 1 });
    await page.evaluate(() => (window.board.fate = 'stored'));
    await sent.getByRole('button', { name: 'Post', exact: true }).click();
    await expect(dana.post.getByRole('button', { name: /later$/ })).toBeAttached();
    await expect(sent).toBeInViewport({ ratio: 1 });
  });

test('what is sent beside the comment somebody came for is in sight', async ({ dana, page }) => {
  await page.setViewportSize({ width: 1000, height: 480 });
  await dana.open();
  await dana.goTo(4159);
  // Until every text is drawn the page moves under the pointer.
  await expect(dana.post.getByRole('article').first()).toBeVisible();
  await expect(dana.post.locator('.markdown:empty')).toHaveCount(0);
  await dana.post.getByRole('button', { name: '3 later' }).click();
  await dana.post.getByRole('button', { name: '1 earlier' }).click();
  await expect(dana.post.getByRole('article')).toHaveCount(6);
  await dana.post.getByRole('textbox').fill('Then I wait for tonight.');
  await dana.post.getByRole('button', { name: 'Reply', exact: true }).click();
  const sent = page.getByRole('article').filter({ hasText: 'Then I wait for tonight.' });
  await expect(sent).toBeInViewport({ ratio: 1 });
  // Nothing but the usual margin below it, once the post is read from its beginning.
  await dana.post.getByRole('textbox').press('Escape');
  await page.keyboard.press('Enter');
  const rest = await dana.post.locator('.comments').evaluate((comments: HTMLElement) => {
    const box = comments.parentElement as HTMLElement;
    return box.scrollHeight - comments.offsetTop - comments.offsetHeight + box.offsetTop;
  });
  expect(rest).toBeLessThan(60);
});

test('the keyboard of a phone covers neither the reply nor what stood above it', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await dana.open(`?item=${CHECKOUT}`);
  const field = dana.post.getByRole('textbox');
  await expect(dana.post.getByText('The lock is live')).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
  const lowest = dana.post.getByText('No double refresh');
  await lowest.evaluate((element) => element.scrollIntoView({ block: 'end' }));
  await expect(lowest).toBeInViewport({ ratio: 1 });
  const gap = async () => {
    const [text, box] = [await lowest.boundingBox(), await field.boundingBox()];
    return Math.round((box?.y ?? 0) - (text?.y ?? 0));
  };
  const before = await gap();
  // As iOS does it: the page keeps its size, and is pushed up besides.
  const press = (height: number, offsetTop: number) =>
    page.evaluate(
      (seen) => {
        for (const [name, value] of Object.entries(seen))
          Object.defineProperty(visualViewport, name, { value, configurable: true });
        visualViewport?.dispatchEvent(new Event('resize'));
      },
      { height, offsetTop },
    );
  await press(508, 120);
  await expect.poll(async () => (await field.boundingBox())?.y).toBeLessThan(120 + 508 - 20);
  expect((await field.boundingBox())?.y).toBeGreaterThan(120 + 508 - 80);
  expect(await gap()).toBe(before);
  await press(844, 0);
  await expect.poll(async () => (await field.boundingBox())?.y).toBeGreaterThan(700);
  expect(await gap()).toBe(before);
});

test('on the phone only her words grow, and what she answers stays whole above them', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 508 });
  await dana.open(`?item=${CHECKOUT}`);
  // Below the last one there is less room than the gap that any other gets.
  const comment = dana.post.locator('[data-comment]').last();
  await comment.evaluate((element) => element.scrollIntoView({ block: 'end' }));
  await comment.getByRole('button', { name: /^Reply/ }).click();
  const field = dana.post.getByRole('textbox');
  const signs = async () => {
    const found = ['Reply to the post instead', 'Add a file', 'Reply'].map((name) =>
      dana.post.locator('form').getByRole('button', { name, exact: true }).boundingBox(),
    );
    return Promise.all(found);
  };
  const isWhole = async () => {
    const [above, below] = [await comment.boundingBox(), await field.boundingBox()];
    return above && below ? above.y + above.height <= below.y : false;
  };
  await expect(field).toBeFocused();
  await expect.poll(isWhole).toBe(true);
  const before = await signs();
  await page.keyboard.type('I can try it on Thursday. '.repeat(6));
  await expect.poll(isWhole).toBe(true);
  expect(await signs()).toEqual(before);
});

/** pip writes a comment on the post that names dana. */
const arrive = (page: Page, body: string) =>
  page.evaluate((body) => {
    const { board } = window;
    const like = board.items.findLast(({ kind }) => kind.type === 'comment');
    const post = board.items.find(({ mentions }) => mentions.includes(board.me));
    if (like?.kind.type !== 'comment' || !post) return;
    const kind = { ...like.kind, on: post.item, to: post.item };
    board.arrive({ ...like, item: board.newest + 1, author: 'pip', kind, body, mentions: [] });
  }, body);

test('a new comment simply comes if it has room below, and else waits', async ({ dana, page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await dana.open(`?item=${numberOf('@dana the customer')}`);
  const comments = dana.post.getByRole('article');
  await expect(comments).not.toHaveCount(0);
  await expect(dana.post.locator('.markdown:empty')).toHaveCount(0);
  const before = await comments.count();
  const first = comments.first();
  const place = await first.boundingBox();
  await arrive(page, 'I have it too.');
  await expect(comments).toHaveCount(before + 1);
  await expect(dana.post.getByText('I have it too.')).toBeVisible();
  const pill = dana.post.getByRole('button', { name: / new$/ });
  await expect(pill).toHaveCount(0);

  await arrive(page, 'Yes.\n\n'.repeat(50));
  await expect(pill).toHaveText('1 new');
  // The next one has room, but the order stays.
  await arrive(page, 'Short.');
  await expect(pill).toHaveText('2 new');
  await expect(comments).toHaveCount(before + 1);
  expect(await first.boundingBox()).toEqual(place);
  await pill.click();
  await expect(comments).toHaveCount(before + 3);
});

// While the talk still moves, a press meets what comes under it: a vote on another comment, or nothing.
test('what she has just sent is at its place in the first frame that shows it', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await holdTexts(page);
  await dana.open(`?item=${CHECKOUT}`);
  await letTextsCome(page);
  await expect(dana.post.locator('.markdown:empty')).toHaveCount(0);
  await page.evaluate(() => {
    window.board.fate = 'silence';
    window.holdsTexts = true;
  });
  await dana.post.getByRole('textbox').fill('I am calling them.');
  const eye = await dana.post.locator('.scroll').evaluateHandle((talk) => ({
    // What a frame shows it is told as that is drawn.
    share: new Promise<number | undefined>((resolve) => {
      const inSight = new IntersectionObserver(([hers]) =>
        resolve(
          hers?.target.textContent.includes('I am calling them.') ? hers.intersectionRatio : -1,
        ),
      );
      new MutationObserver((_, watcher) => {
        const hers = talk.querySelector('[aria-label$="not posted yet"]');
        if (!hers) return;
        watcher.disconnect();
        inSight.observe(hers);
      }).observe(talk, { childList: true, subtree: true });
    }),
  }));
  await page.keyboard.press('Control+Enter');
  expect(await eye.evaluate(({ share }) => share)).toBe(1);
});

test('the source of a reply is not shown before the reply, but if it is never drawn it is', async ({
  dana,
  page,
}) => {
  await dana.open(`?item=${CHECKOUT}`);
  await expect(dana.post.locator('.markdown:empty, .first:not([hidden])')).toHaveCount(0);
  await dana.post.getByRole('textbox').fill('Two things:\n\n- the export\n- the lock');
  const eye = await page.evaluateHandle(() => {
    window.board.fate = 'silence';
    Worker.prototype.postMessage = () => {};
    const first = new Promise<string>((resolve) => {
      new MutationObserver((_, watcher) => {
        const hers = document.querySelector('.comments [aria-label*="not posted yet"]');
        if (!hers) return;
        resolve(getComputedStyle(hers).visibility);
        watcher.disconnect();
      }).observe(document.body, { childList: true, subtree: true });
    });
    return { first };
  });
  await page.keyboard.press('Control+Enter');
  expect(await eye.evaluate(({ first }) => first)).toBe('hidden');
  await expect(dana.post.getByRole('article', { name: /not posted yet/ })).toContainText(
    '- the lock',
  );
  await expect(dana.post.getByText('- the lock')).toBeVisible();
});

// Of 16 KB of signs WebKit would need seconds to make the lines end evenly.
test('while it is not drawn yet, what she has just sent breaks its lines as it will once it is', async ({
  dana,
  page,
}) => {
  await holdTexts(page);
  await dana.open(`?item=${CHECKOUT}`);
  await letTextsCome(page);
  await expect(dana.post.locator('.markdown:empty')).toHaveCount(0);
  await page.evaluate(() => {
    window.board.fate = 'silence';
    window.holdsTexts = true;
  });
  await dana.post.getByRole('textbox').fill('`a` '.repeat(200));
  await page.keyboard.press('Control+Enter');
  const hers = dana.post.getByRole('article', { name: /not posted yet/ }).locator('.markdown > p');
  const styleOf = () =>
    hers.evaluate((text) => getComputedStyle(text).getPropertyValue('text-wrap-style'));
  await expect(hers).toHaveClass(/first/);
  const before = await styleOf();
  await letTextsCome(page);
  await expect(hers).not.toHaveClass(/first/);
  expect(before).toBe(await styleOf());
});

test('new comments she has pressed for are in sight, or the first of them from its beginning', async ({
  dana,
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 800 });
  await dana.open(`?item=${numberOf('@dana the customer')}`);
  await expect(dana.post.locator('.markdown:empty')).toHaveCount(0);
  const box = dana.post.locator('.scroll');
  const pill = dana.post.getByRole('button', { name: / new$/ });
  const field = dana.post.getByRole('textbox');
  await field.fill('Half a reply');
  /** From the end of the page, where the button stands right above the field. */
  const press = async (count: number) => {
    await expect(pill).toHaveText(`${count} new`);
    await box.evaluate((box) => box.scrollTo(0, box.scrollHeight));
    await pill.click();
    await expect(pill).toHaveCount(0);
    await expect(dana.post.locator('.markdown:empty')).toHaveCount(0);
  };
  await arrive(page, 'I have it too. '.repeat(12));
  // Long enough to be folded, and its button comes after its text.
  await arrive(
    page,
    `${'And since this morning again. '.repeat(12)}\n\n${'More of it. '.repeat(12)}`,
  );
  await press(2);
  await expect(dana.post.getByText('I have it too.')).toBeInViewport({ ratio: 1 });
  await expect(dana.post.getByText('And since this morning')).toBeInViewport({ ratio: 1 });
  await expect(dana.post.getByRole('article').last()).toBeInViewport({ ratio: 1 });

  await arrive(page, `It begins here.\n\n${'Yes.\n\n'.repeat(50)}`);
  await later(page);
  await press(1);
  const last = dana.post.getByRole('article').last();
  const under = async () =>
    ((await last.boundingBox())?.y ?? 0) - ((await box.boundingBox())?.y ?? 0);
  await expect.poll(under).toBeCloseTo(10, 0);
  await expect(field).toHaveValue('Half a reply');
  await expect(field).toBeFocused();
});

test('whoever presses what is new or a button of the list while she writes goes on writing, and votes for nothing', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await dana.open(`?item=${numberOf('@dana the customer')}`);
  await expect(dana.post.locator('.markdown:empty')).toHaveCount(0);
  await arrive(page, 'Yes.\n\n'.repeat(50));
  const votes = () => page.evaluate(() => window.board.items.map(({ votes }) => votes.mine));
  const before = await votes();
  const field = dana.post.getByRole('textbox');
  await field.click();
  await page.keyboard.type('Half a ');
  // The second press finds something else there.
  await dana.post.getByRole('button', { name: '1 new' }).dblclick();
  await page.keyboard.type('du');
  await dana.list.getByRole('button', { name: 'Best' }).click();
  await expect(dana.list.getByRole('button', { name: 'Best' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.type('ck');
  await expect(field).toHaveValue('Half a duck');
  expect(await votes()).toEqual(before);
});

test('letters rest while she reads her own reply: they neither vote nor get into it unseen', async ({
  dana,
  page,
}) => {
  // WebKit leaves the caret in the hidden field there.
  await page.setViewportSize({ width: 390, height: 844 });
  await dana.open(`?item=${numberOf('@dana the customer')}`);
  const votes = () => page.evaluate(() => window.board.items.map(({ votes }) => votes.mine));
  const before = await votes();
  const field = dana.post.getByRole('textbox');
  await field.fill('Half a ');
  await dana.post.getByRole('button', { name: 'Read it' }).click();
  await expect(field).toBeHidden();
  const address = page.url();
  await page.keyboard.type('duck');
  await dana.post.getByRole('button', { name: 'Write' }).click();
  await expect(field).toHaveValue('Half a ');
  expect(page.url()).toBe(address);
  expect(await votes()).toEqual(before);
});

test('a new comment waits if it would push down what is not confirmed', async ({ dana, page }) => {
  await page.setViewportSize({ width: 1440, height: 1200 });
  await dana.open(`?item=${numberOf('@dana the customer')}`);
  await page.evaluate(() => (window.board.fate = 'silence'));
  await page.keyboard.press('r');
  await page.keyboard.type('I am calling them.');
  await page.keyboard.press('Control+Enter');
  const retry = dana.post.getByRole('button', { name: 'Retry' });
  await expect.poll(() => shareInSight(retry)).toBeGreaterThan(0);
  await arrive(page, 'I have it too.');
  await expect(dana.post.getByRole('button', { name: '1 new' })).toBeVisible();
});

test('what is new waits below hers and the offer to follow, moves neither, and comes in above hers', async ({
  dana,
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 360, height: 740 });
  await dana.open(`?item=${numberOf('@dana the customer')}`);
  await page.evaluate(() => (window.board.fate = 'silence'));
  await dana.post.getByRole('textbox').fill('I am calling them.');
  await page.keyboard.press('Control+Enter');
  const wait = (isAgain: boolean) =>
    page.evaluate((isAgain) => {
      const until = Date.now() + 840_000;
      const state = { type: 'queued', limit: 'items', until, isAgain } as const;
      Object.assign(window.board.unsettled[0] ?? {}, { state });
    }, isAgain);
  await wait(false);
  const hers = dana.post.getByRole('article', { name: /not posted yet/ });
  const offer = dana.post.getByRole('button', { name: 'Follow this post' });
  const pill = dana.post.getByRole('button', { name: / new$/ });
  await expect(hers.getByRole('button', { name: 'Take back' })).toBeInViewport({ ratio: 1 });
  await expect(offer).toBeInViewport({ ratio: 1 });
  const places = async () => [await hers.boundingBox(), await offer.boundingBox()];
  const before = await places();

  await arrive(page, 'I have it too.');
  await expect(pill).toHaveText('1 new');
  await expect(pill).not.toBeInViewport();
  expect(await places()).toEqual(before);
  await arrive(page, 'So do I.');
  await expect(pill).toHaveText('2 new');
  // The page follows hers, and not what is new.
  await wait(true);
  await expect(hers).toBeVisible();
  expect(await places()).toEqual(before);

  await pill.click();
  await expect(pill).toHaveCount(0);
  await expect(dana.post.getByText('I have it too.')).toBeInViewport({ ratio: 1 });
  await expect(dana.post.getByText('So do I.')).toBeInViewport({ ratio: 1 });
  await expect(hers).toBeInViewport({ ratio: 1 });
  await expect(dana.post.getByRole('article').last()).toHaveAccessibleName(/not posted yet/);

  // With nothing of hers there what is new comes at the end of the talk again, above the offer.
  // The comments take no press right after she has sent, and Playwright would scroll to try again.
  await expect(dana.post.locator('.comments')).toHaveCSS('pointer-events', 'auto');
  await hers.getByRole('button', { name: 'Take back' }).click();
  await expect(hers).toHaveCount(0);
  await arrive(page, 'Yes.\n\n'.repeat(50));
  await expect(pill).toHaveText('1 new');
  const [above, below] = [await pill.boundingBox(), await offer.boundingBox()];
  expect(above?.y).toBeLessThan(below?.y ?? 0);
});

/**
 * The texts come only when the test lets them. And as WebKit does whenever nothing else moves, the
 * browser says nothing of the size of what cannot be seen, but for the first time. Nor does the page
 * ever get a frame.
 */
const holdTexts = (page: Page) =>
  page.addInitScript(() => {
    const held: (() => void)[] = [];
    const { postMessage } = Worker.prototype;
    Worker.prototype.postMessage = function (this: Worker, question: unknown) {
      const ask = () => postMessage.call(this, question);
      if (window.holdsTexts) held.push(ask);
      else ask();
    };
    window.holdsTexts = true;
    window.requestAnimationFrame = () => 0;
    window.letTextsCome = () => {
      window.holdsTexts = false;
      for (const ask of held.splice(0)) ask();
    };
    window.ResizeObserver = class extends ResizeObserver {
      constructor(then: ResizeObserverCallback) {
        const known = new WeakSet<Element>();
        super((entries, observer) => {
          const told = entries.filter(({ target }) => {
            const isFirst = !known.has(target);
            known.add(target);
            return isFirst || target.checkVisibility({ visibilityProperty: true });
          });
          if (told.length > 0) then(told, observer);
        });
      }
    };
  });

/** How much of it has its place in what she sees, 0 if it is hidden. `toBeInViewport` says it only
 * once the browser has painted, and for that WebKit needs seconds on a machine that has just started. */
const shareInSight = (comment: Locator) =>
  comment.evaluateAll((found) => {
    const [only] = found;
    const box = only?.closest('.scroll')?.getBoundingClientRect();
    if (!only || !box || found.length > 1) return 0;
    const { top, bottom, left, right, width, height } = only.getBoundingClientRect();
    const high = Math.min(bottom, box.bottom, innerHeight) - Math.max(top, box.top, 0);
    const wide = Math.min(right, box.right, innerWidth) - Math.max(left, box.left, 0);
    return (Math.max(high, 0) * Math.max(wide, 0)) / (width * height);
  });

const letTextsCome = (page: Page) => page.evaluate(() => window.letTextsCome());

const isRead = (page: Page, item: number) =>
  page.evaluate((item) => {
    const row = window.board.row(item);
    return row && window.board.isRead(row);
  }, item);

test('a post counts as read only with its text, and a new comment whose text comes late is shown', async ({
  dana,
  page,
}) => {
  await holdTexts(page);
  await page.setViewportSize({ width: 1440, height: 1200 });
  const undrawn = dana.post.locator('.markdown:empty');
  const post = numberOf('@dana the customer');
  await dana.open(`?item=${post}`);
  await expect(dana.title).toBeVisible();
  expect(await isRead(page, post)).toBe(false);
  await letTextsCome(page);
  await expect(dana.post.getByRole('article')).not.toHaveCount(0);
  await expect.poll(() => isRead(page, post)).toBe(true);
  await expect(undrawn).toHaveCount(0);
  await page.evaluate(() => (window.holdsTexts = true));
  await arrive(page, 'I have it too.');
  await expect(undrawn).toHaveCount(1);
  await letTextsCome(page);
  await expect(dana.post.getByText('I have it too.')).toBeVisible();
});

test('once she scrolls up, nothing takes her to the end of what she has sent', async ({
  dana,
  page,
}) => {
  await holdTexts(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 480 });
  await dana.open(`?item=${numberOf('@dana the customer')}`);
  await letTextsCome(page);
  await expect(dana.post.getByRole('article')).not.toHaveCount(0);
  const undrawn = dana.post.locator('.first, .markdown:empty');
  await expect(undrawn).toHaveCount(0);
  await page.evaluate(() => {
    window.holdsTexts = true;
    window.board.fate = 'silence';
  });
  await dana.post.getByRole('textbox').fill('I ask him.\n\nThen I write to her.');
  await dana.post.getByRole('button', { name: 'Reply', exact: true }).click();
  await expect(undrawn).toBeVisible();
  const place = () => dana.post.locator('.scroll').evaluate((box) => box.scrollTop);
  await expect.poll(place).toBeGreaterThan(60);
  const end = await place();
  const { x, y } = (await dana.post.locator('.scroll').boundingBox()) as { x: number; y: number };
  // Unlike `hover`, which scrolls by itself if it does not get there at once.
  await page.mouse.move(x + 80, y + 80);
  await page.mouse.wheel(0, -60);
  await expect.poll(place).toBe(end - 60);
  await letTextsCome(page);
  await expect(undrawn).toHaveCount(0);
  expect(await place()).toBe(end - 60);
});

test('nothing below a post falls when its text is drawn', async ({ dana, page }) => {
  await dana.open(`?item=${numberOf('@dana the customer')}`);
  await expect(dana.post.locator('.acts').first()).toBeVisible();
  const tops = await page.evaluate(async (item) => {
    const seen = new Set<number>();
    const look = () => {
      const acts = document.querySelector('.post .text .acts');
      if (acts?.checkVisibility({ visibilityProperty: true }))
        seen.add(Math.round(acts.getBoundingClientRect().top));
    };
    await navigation.navigate(`/s/platform/?item=${item}`).finished;
    for (let frame = 0; frame < 60; frame += 1) {
      look();
      await new Promise(requestAnimationFrame);
    }
    return [...seen];
  }, CHECKOUT);
  expect(tops).toHaveLength(1);
});

test('under a post without a text its votes and comments are seen', async ({ dana, page }) => {
  await dana.open('?silent');
  const answer = await page.evaluate((item) => {
    const { board } = window;
    const post = board.items.find((known) => known.item === item);
    if (post) post.body = '';
    board.answer();
    navigation.navigate(`/s/platform/?item=${item}`);
    return board.items.find(({ kind }) => kind.type === 'comment' && kind.to === item)?.item;
  }, CHECKOUT);
  const comment = dana.post.getByRole('article').first();
  await expect(comment).toBeVisible();
  await expect(dana.post.getByRole('button', { name: /^Agree/ }).first()).toBeVisible();
  // Also for whoever comes for one of them.
  await page.evaluate((item) => {
    navigation.navigate(`/s/platform/?item=${item}`);
  }, answer);
  await expect(page).toHaveURL(new RegExp(`item=${answer}$`));
  await expect(comment).toBeVisible();
});

test.describe('by finger and by mouse', () => {
  test.use({ hasTouch: true });

  test('on the phone the field folds with the reply that is sent by finger, not after it', async ({
    dana,
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await dana.open(`?item=${CHECKOUT}`);
    await dana.post.getByRole('textbox').tap();
    await page.keyboard.type('I look at it now.');
    const form = dana.post.locator('form');
    const opened = (await form.boundingBox())?.height;
    // The arrow is off once it has sent, and the browser takes the focus from it. If the field folded
    // only then, the reply would have been painted above it and would slide.
    const before = form.evaluate(
      (form) =>
        new Promise((see) => {
          const look = ({ target }: Event) => {
            if (target instanceof HTMLButtonElement) see(form.getBoundingClientRect().height);
          };
          form.addEventListener('focusout', look, { capture: true });
        }),
    );
    await dana.post.getByRole('button', { name: 'Reply', exact: true }).tap();
    await expect(dana.post.getByRole('article').getByText('I look at it now.')).toBeVisible();
    await expect.poll(async () => (await form.boundingBox())?.height).toBeLessThan(opened ?? 0);
    expect(await before).toBe((await form.boundingBox())?.height);
  });

  for (const hand of ['finger', 'mouse'])
    for (const [name, texts] of [
      ['Throw it away', ['The first one.', 'The last one.']],
      ['Change it', ['The first one.', 'The last one.']],
      ['Take back', ['The first one.', 'The last one.']],
      // What she tries again can be refused at once, and then the button comes in the place of Retry.
      ['Retry', ['The last one.']],
    ] as const)
      test(`a double press on "${name}" by ${hand} does nothing to the text that comes under it, and the next one does`, async ({
        dana,
        page,
      }) => {
        await page.clock.install();
        // All of it has room, so what comes next stands where the first one stood.
        await page.setViewportSize({ width: 1440, height: 2400 });
        await dana.open(`?item=${CHECKOUT}`);
        await page.evaluate((isRetry) => {
          window.board.fate = isRetry ? 'silence' : { code: 'not_found' };
        }, name === 'Retry');
        const sent = dana.post.getByRole('article', { name: /not posted yet/ });
        for (const [index, words] of texts.entries()) {
          await dana.post.getByRole('textbox').fill(words);
          await dana.post.getByRole('textbox').press('Control+Enter');
          await expect(sent).toHaveCount(index + 1);
        }
        await expect(sent.locator('.first, .markdown:empty')).toHaveCount(0);
        await page.evaluate((isWaiting) => {
          window.board.fate = { code: 'not_found' };
          const until = Date.now() + 840_000;
          const state = { type: 'queued', limit: 'items', until, isAgain: false } as const;
          if (isWaiting) for (const sent of window.board.unsettled) Object.assign(sent, { state });
        }, name === 'Take back');
        const placeOf = async (name: string) => {
          const box = await sent.first().getByRole('button', { name, exact: true }).boundingBox();
          if (!box) throw new Error(`${name} is not there.`);
          return box;
        };
        const { x, y, width, height } = await placeOf(name);
        const at = [x + width / 2, y + height / 2] as const;
        const press = () =>
          hand === 'mouse' ? page.mouse.click(...at) : page.touchscreen.tap(...at);
        // A button that has just come takes no press yet.
        const take = (name: string) =>
          sent.first().getByRole('button', { name, exact: true }).click({ trial: true });
        await take(name);
        // However slow the machine is, no time passes between the two.
        await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
        await press();
        await press();
        await expect(sent).toHaveCount(1);
        await expect(sent).toContainText('The last one.');
        const isHers = name === 'Change it' || name === 'Take back';
        await expect(dana.post.getByRole('textbox')).toHaveValue(isHers ? 'The first one.' : '');
        const under = await placeOf(isHers ? name : 'Throw it away');
        expect(at[0]).toBeGreaterThan(under.x);
        expect(at[0]).toBeLessThan(under.x + under.width);
        expect(at[1]).toBeGreaterThan(under.y);
        expect(at[1]).toBeLessThan(under.y + under.height);

        await take(isHers ? name : 'Throw it away');
        await later(page);
        await press();
        await expect(sent).toHaveCount(0);
      });
});

for (const key of ['Enter', 'Space'])
  test(`by ${key} a question takes no press as soon as it comes, nor a key held down, and then the next one`, async ({
    dana,
    page,
  }) => {
    await page.clock.install();
    await dana.open();
    await page.getByRole('button', { name: 'Settings' }).click();
    const row = page.getByRole('button', { name: /^Sign out/ });
    const stay = page.getByRole('button', { name: 'Stay' });
    await row.focus();
    await atOnce(page);
    await page.keyboard.press(key);
    await expect(stay).toBeFocused();
    await page.keyboard.press(key);
    await expect(stay).toBeFocused();

    await page.keyboard.down(key);
    await later(page);
    await page.keyboard.down(key);
    await page.keyboard.up(key);
    await expect(stay).toBeFocused();
    await page.keyboard.press(key);
    await expect(row).toBeFocused();
  });
