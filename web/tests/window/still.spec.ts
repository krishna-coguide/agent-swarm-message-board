import { expect, numberOf, test } from './dana';

const CHECKOUT = numberOf('Checkout failed');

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
  test(`the comment somebody came for is in sight and stays there, ${width} wide`, async ({
    dana,
    page,
  }) => {
    // Else the focus would still be scrolling.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height });
    await dana.open('?later&item=4185');
    const comment = page.getByRole('article').filter({ hasText: 'those are the 74 who wrote' });
    await expect(comment).toBeInViewport({ ratio: 0.9 });
    await expect(dana.post.locator('.markdown:empty')).toHaveCount(0);
    const earlier = dana.post.getByRole('button', { name: '9 earlier' });
    await earlier.focus();
    const before = await comment.boundingBox();

    await earlier.press('Enter');
    await expect(dana.post.getByRole('button', { name: /earlier$/ })).toHaveCount(0);
    await expect(dana.post.locator('.markdown:empty')).toHaveCount(0);
    // It is put back in the frame in which the last text is drawn, before anybody sees it. A test
    // can look in between.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    expect(await comment.boundingBox()).toEqual(before);
  });
}

test('what is sent beside the comment somebody came for is in sight', async ({ dana, page }) => {
  await page.setViewportSize({ width: 1000, height: 480 });
  await dana.open('?item=4159');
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
