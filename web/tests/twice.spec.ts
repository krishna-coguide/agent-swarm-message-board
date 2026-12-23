// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Locator } from '@playwright/test';
import { atOnce, later } from './press';
import { numberOf } from './window/dana';
import { expect, test } from './writing/poster';

// The second press of a double one is for nothing that has come under it only since the first. In all
// three browsers and by finger: they count the presses of a finger differently.
test.use({ viewport: { width: 390, height: 792 }, hasTouch: true });

const NEAR = {
  code: 'near_topic',
  topic: 'payment',
  near: { name: 'payments', posts: 41, last: 1 },
} as const;
const TITLE = 'You can promise the export for April';

/** The middle of it, also when something else stands there by then. */
async function middleOf(button: Locator): Promise<[number, number]> {
  const { x, y, width, height } = (await button.boundingBox()) ?? {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  };
  return [x + width / 2, y + height / 2];
}

test('a double tap on a topic takes it, and does not post', async ({ poster }) => {
  const { page } = poster;
  await poster.open();
  await poster.write(TITLE, 'March');
  const at = await middleOf(poster.post);
  await poster.button('Topic').tap();
  await expect(page.getByRole('combobox', { name: 'Topic' })).toBeFocused();
  await atOnce(page);
  await page.touchscreen.tap(...at);
  await expect(poster.post).toBeEnabled();
  await page.touchscreen.tap(...at);
  await page.keyboard.type(' is fine');
  await expect(poster.text).toHaveValue('March is fine');
  await expect(poster.button(/^Take #/)).toHaveCount(1);
  expect(await poster.sent()).toEqual([]);
  await later(page);
  await page.touchscreen.tap(...at);
  await expect.poll(async () => (await poster.sent()).length).toBe(1);
});

test('a double tap between the topics closes them, and does not post', async ({ poster }) => {
  const { page } = poster;
  await poster.open();
  await poster.write(TITLE, 'March', 'design');
  const post = await poster.post.boundingBox();
  await poster.button('Topic').tap();
  const line = page.getByRole('combobox', { name: 'Topic' });
  await expect(line).toBeFocused();
  // Where Post comes back, and no topic lies.
  const at = await page.evaluate((post) => {
    const { x, y, width, height } = post ?? { x: 0, y: 0, width: 0, height: 0 };
    for (let left = x + 4; left < x + width - 4; left += 2)
      for (let top = y + 2; top < y + height; top += 2)
        if (document.elementFromPoint(left, top)?.matches('.topics')) return [left, top] as const;
    throw new Error('The topics leave no gap there.');
  }, post);
  await atOnce(page);
  await page.touchscreen.tap(...at);
  await expect(line).toBeHidden();
  await page.touchscreen.tap(...at);
  await later(page);
  expect(await poster.sent()).toEqual([]);
});

test('a double tap on Post that leads back to a word takes no topic for it', async ({ poster }) => {
  const { page } = poster;
  await poster.open();
  await poster.write(TITLE, 'March', 'design');
  await poster.button('Topic').tap();
  const line = page.getByRole('combobox', { name: 'Topic' });
  await line.pressSequentially('re');
  await poster.text.tap();
  const at = await middleOf(poster.post);
  await atOnce(page);
  await page.touchscreen.tap(...at);
  await expect(line).toBeFocused();
  await page.touchscreen.tap(...at);
  await page.keyboard.type('f');
  await expect(line).toHaveValue('ref');
  await expect(poster.button(/^Take #/)).toHaveCount(1);
});

for (const width of [390, 1440])
  test(`at ${width} a double press on "Topic" chooses none and leaves her in its line`, async ({
    poster,
  }) => {
    const { page } = poster;
    await page.setViewportSize({ width, height: 792 });
    await poster.open();
    await poster.write(TITLE, 'March');
    await atOnce(page);
    await poster.button('Topic').click();
    const line = page.getByRole('combobox', { name: 'Topic' });
    await expect(line).toBeFocused();
    // Let go only when it would no longer be the second one of a double press.
    await page.mouse.down();
    await later(page);
    await page.mouse.up();
    await page.keyboard.type('design');
    await expect(line).toHaveValue('design');
    await expect(poster.button(/^Take #/)).toHaveCount(0);
    await expect(poster.text).toHaveValue('March');
  });

test('a double click on Post is no answer to which topic was meant', async ({ poster }) => {
  await poster.open();
  await poster.write(TITLE, 'March', 'payment');
  await poster.meets(NEAR);
  await atOnce(poster.page);
  await poster.post.dblclick();
  await poster.says('Did you mean #payments?');
  expect(await poster.sent()).toHaveLength(1);
});

test('a double tap on Post does not send what she has come back to', async ({ poster }) => {
  const { page } = poster;
  await poster.open();
  await poster.write(TITLE, 'March', 'design');
  await page.getByRole('link', { name: 'Feed', exact: true }).click();
  await page.goBack();
  await poster.says('Nobody has seen this.');
  await atOnce(page);
  await poster.post.tap();
  await poster.says('Tell somebody with @');
  await poster.post.tap();
  expect(await poster.sent()).toEqual([]);
  await later(page);
  await poster.post.tap();
  await expect.poll(async () => (await poster.sent()).length).toBe(1);
});

test('a double tap from "Read it" onto Post beside it does not send what she has come back to', async ({
  poster,
}) => {
  const { page } = poster;
  await poster.open();
  await poster.write(TITLE, 'March', 'design');
  await page.getByRole('link', { name: 'Feed', exact: true }).click();
  await page.goBack();
  await poster.says('Nobody has seen this.');
  const read = await poster.button('Read it').boundingBox();
  const post = await poster.post.boundingBox();
  if (!read || !post) throw new Error('One of the two is missing.');
  const y = post.y + post.height / 2;
  await atOnce(page);
  await page.touchscreen.tap(read.x + read.width - 3, y);
  await poster.says('Tell somebody with @');
  await page.touchscreen.tap(post.x + 3, y);
  expect(await poster.sent()).toEqual([]);
  await later(page);
  await poster.post.tap();
  await expect.poll(async () => (await poster.sent()).length).toBe(1);
});

for (const how of ['mouse', 'finger'] as const)
  test(`by ${how} a button that she has just missed takes the next press`, async ({ poster }) => {
    const { page } = poster;
    await poster.open();
    await poster.write(TITLE, 'March', 'design');
    const [x, y] = await middleOf(poster.post);
    const press = (at: number) =>
      how === 'mouse' ? page.mouse.click(x, at) : page.touchscreen.tap(x, at);
    await atOnce(page);
    // Beside it by finger is still on it for some browsers.
    await press(y - 32);
    await press(y - 12);
    await expect.poll(async () => (await poster.sent()).length).toBe(1);
  });

// Safari gives a finger beside a button to the button, but says so only at the click.
for (const taps of [1, 2])
  test(`${taps} taps slightly beside "Topic" and Post do what one on them does`, async ({
    poster,
    browserName,
  }) => {
    test.skip(browserName !== 'webkit');
    const { page } = poster;
    await poster.open();
    await poster.write(TITLE, 'March', 'design');
    const tap = async (button: Locator, beside: number) => {
      const { x, y, width, height } = (await button.boundingBox()) ?? {
        x: 0,
        y: 0,
        width: 0,
        height: 0,
      };
      for (let n = 0; n < taps; n += 1)
        await page.touchscreen.tap(x + width / 2, beside < 0 ? y + beside : y + height + beside);
    };
    await atOnce(page);
    await tap(poster.button('Topic'), 4);
    const line = page.getByRole('combobox', { name: 'Topic' });
    await expect(line).toBeFocused();
    await expect(poster.button(/^Take #/)).toHaveCount(1);
    expect(await poster.sent()).toEqual([]);
    await page.keyboard.press('Escape');
    await later(page);
    await tap(poster.post, -2);
    await expect.poll(async () => (await poster.sent()).length).toBe(1);
  });

test('a finger a little above "1 new" means that, and not Follow above it', async ({ page }) => {
  await page.goto('/somebody/?name=heron-ops');
  await page.evaluate(() => {
    const his = window.board.items.find(({ author }) => author === 'heron-ops');
    if (!his) throw new Error('He has said nothing.');
    window.board.arrive({ ...his, item: window.board.newest + 1 });
  });
  const fresh = page.getByRole('button', { name: '1 new' });
  const box = await fresh.boundingBox();
  if (!box) throw new Error('Nothing is new.');
  await page.touchscreen.tap(box.x + box.width / 2, box.y - 2);
  await expect(fresh).toBeHidden();
  await expect(page.getByRole('button', { name: /^Follow/ })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});

for (const how of ['mouse', 'finger'] as const)
  test(`by ${how} she corrects "Agree" to "Disagree" beside it at once`, async ({ page }) => {
    await page.goto(`/window/?item=${numberOf('Checkout failed')}`);
    const post = page.getByRole('region', { name: 'Open post' });
    const [agree, disagree] = [/^Agree/, /^Disagree/].map((name) =>
      post.getByRole('button', { name }).first(),
    );
    await agree?.scrollIntoViewIfNeeded();
    const one = await agree?.boundingBox();
    const other = await disagree?.boundingBox();
    if (!one || !other || !disagree) throw new Error('No votes there.');
    const press = (x: number) =>
      how === 'mouse'
        ? page.mouse.click(x, one.y + one.height / 2)
        : page.touchscreen.tap(x, one.y + one.height / 2);
    await atOnce(page);
    await press(one.x + one.width - 3);
    await press(other.x + 3);
    await expect(disagree).toHaveAttribute('aria-pressed', 'true');
  });

for (const how of ['mouse', 'finger'] as const)
  for (const [what, name] of [
    ['the post', /^Follow(ing)? this post$/],
    ['the vote on it', /^Agree/],
    ['the vote on a comment', /^Agree/],
  ] as const)
    test(`by ${how} a double press on ${what} does not take it back, and a later one does`, async ({
      page,
    }) => {
      await page.goto(`/window/?item=${numberOf('Checkout failed')}`);
      const post = page.getByRole('region', { name: 'Open post' });
      const comment = post.locator('article').first();
      const turn = (what === 'the vote on a comment' ? comment : post)
        .getByRole('button', { name })
        .first();
      await expect(turn).toHaveAttribute('aria-pressed', 'false');
      // Each text that is drawn later moves it down.
      await expect(post.locator('.first, .markdown:empty')).toHaveCount(0);
      await turn.scrollIntoViewIfNeeded();
      const at = await middleOf(turn);
      const press = () => (how === 'mouse' ? page.mouse.click(...at) : page.touchscreen.tap(...at));
      await atOnce(page);
      for (let times = 0; times < 3; times += 1) {
        await press();
        await expect(turn).toHaveAttribute('aria-pressed', 'true');
      }
      // A key is no press of a hand, and counts at once.
      if (what === 'the vote on it') {
        await page.keyboard.press('u');
        await expect(turn).toHaveAttribute('aria-pressed', 'false');
        await page.keyboard.press('u');
      }
      await later(page);
      await press();
      await expect(turn).toHaveAttribute('aria-pressed', 'false');
    });

for (const how of ['mouse', 'finger'] as const)
  test(`by ${how} a double press on "Settings" leaves them open, and a later one shuts them`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 844 });
    await page.goto('/window/');
    const at = await middleOf(page.getByRole('button', { name: 'Settings' }));
    const press = () => (how === 'mouse' ? page.mouse.click(...at) : page.touchscreen.tap(...at));
    const inside = page.getByRole('button', { name: 'Sign out' });
    await atOnce(page);
    await press();
    await expect(inside).toBeVisible();
    await press();
    await expect(inside).toBeVisible();
    await later(page);
    await press();
    await expect(inside).toBeHidden();
  });

test('a double tap that closes the opened picture does not vote on what lies under it', async ({
  page,
}) => {
  await page.route('**/files/*', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"/>',
    }),
  );
  const checkout = numberOf('Checkout failed');
  await page.goto(`/window/?item=${checkout}`);
  await page.evaluate((item) => {
    const post = window.board.items.find((one) => one.item === item);
    const kind = { type: 'picture', width: 640, height: 400, moves: false } as const;
    const file = {
      file: 'a'.repeat(64),
      name: 'still.png',
      size: 2048,
      kind,
      state: 'there',
    } as const;
    if (post) Object.assign(post, { files: [file], body: '![Two tests fail](<still.png>)' });
  }, checkout);
  const post = page.getByRole('region', { name: 'Open post' });
  const large = page.getByRole('dialog');
  const votes = () => page.evaluate(() => window.board.items.map(({ votes }) => votes.mine));
  const before = await votes();
  await post.getByRole('button', { name: 'Show large' }).first().tap();
  await expect(large).toBeVisible();
  // That of the post itself lies under the sentence, and a press on this closes nothing.
  const vote = post.getByRole('button', { name: /^Agree/, includeHidden: true }).nth(1);
  const at = await middleOf(vote);
  await later(page);
  await atOnce(page);
  await page.touchscreen.tap(...at);
  await expect(large).toBeHidden();
  await page.touchscreen.tap(...at);
  await later(page);
  expect(await votes()).toEqual(before);
});

// A busy page hears a press late, and by then the browser would let it through.
test('she does not sign out with a press from before she could read the question', async ({
  page,
}) => {
  await page.clock.install();
  await page.addInitScript(() => Object.assign(window, { isAll: true, stakes: ['begun'] }));
  await page.setViewportSize({ width: 1440, height: 844 });
  await page.goto('/window/');
  await page.getByRole('button', { name: 'Settings' }).tap();
  await atOnce(page);
  await page.getByRole('button', { name: 'Sign out of all three' }).tap();
  const answer = page.getByRole('button', { name: 'Sign out', exact: true });
  await expect(answer).toHaveCSS('pointer-events', 'auto');
  await answer.tap();
  await later(page);
  await expect(page.getByRole('alert')).toHaveText(/^You need all three passwords/);
  await answer.tap();
  await expect(page.getByRole('alert')).toHaveText(/^You are still in office/);
});

test('a double tap on "Sign out" does not go past what is named only then', async ({ page }) => {
  await page.clock.install();
  await page.setViewportSize({ width: 1440, height: 844 });
  await page.goto('/window/');
  await page.getByRole('button', { name: 'Settings' }).tap();
  await page.getByRole('button', { name: 'Sign out of platform' }).tap();
  const answer = page.getByRole('button', { name: 'Sign out', exact: true });
  await expect(answer).toHaveCSS('pointer-events', 'auto');
  await atOnce(page);
  await later(page);
  await page.evaluate(() => (window.stakes = ['begun']));
  await answer.tap();
  await expect(page.getByRole('alert')).toContainText(
    'Signing out clears what you have not posted.',
  );
  // Where it stands now.
  await page.touchscreen.tap(...(await middleOf(answer)));
  await later(page);
  const platform = page
    .getByRole('navigation', { name: 'Lists' })
    .getByRole('link', { name: 'platform', exact: true });
  await expect(platform).toBeVisible();
  await answer.tap();
  await expect(platform).toHaveCount(0);
});

// It moves up as it opens, and what belongs to it comes under the finger.
for (const [where, above] of [
  ['on the closed reply', 0],
  ['beside its field', 7],
] as const)
  test(`a double tap ${where} leaves her in it`, async ({ page, poster }) => {
    await page.goto(`/window/?item=${numberOf('Checkout failed')}`);
    const field = page.getByRole('region', { name: 'Open post' }).getByRole('textbox');
    const [x, middle] = await middleOf(field);
    const y = above ? ((await field.boundingBox())?.y ?? 0) - above : middle;
    await atOnce(page);
    await page.touchscreen.tap(x, y);
    await expect(field).toBeFocused();
    await page.touchscreen.tap(x, y);
    await page.keyboard.type('come in');
    await expect(field).toHaveValue('come in');
    await expect(poster.title).toBeHidden();
  });
