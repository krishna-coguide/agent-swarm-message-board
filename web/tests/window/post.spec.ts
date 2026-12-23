// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, numberOf, test } from './dana';

const CHECKOUT = numberOf('Checkout failed');
const BACKUP = numberOf('The nightly backup');
const MARCH = numberOf('Can we promise the export');
const HALF = 'Half a line, and th';

// Without `dana`, who fails on every error: this one is made on purpose.
test('after an error in the side, a reply and a vote go to the post in sight', async ({ page }) => {
  await page.goto(`/window/?item=${BACKUP}`);
  const post = page.getByRole('region', { name: 'Open post' });
  const field = post.getByRole('textbox');
  await field.fill(HALF);
  const goTo = (item: number) =>
    page.evaluate((item) => void navigation.navigate(`?item=${item}`), item);
  await goTo(CHECKOUT);
  await expect(post.getByRole('heading', { level: 1 })).toHaveText(/^Checkout failed/);
  await field.fill('It was the token');

  await page.evaluate((item) => {
    const { board } = window;
    const known = board.items.find((other) => other.item === item);
    if (!known) throw new Error('It is not there.');
    const [topic] = board.data.topics;
    if (!topic) throw new Error('There is none.');
    const get = () => {
      throw new Error('The side cannot be drawn.');
    };
    board.data.topics = [Object.defineProperty({ ...topic }, 'recent_authors', { get })];
    board.arrive({ ...known, item: board.newest + 1, author: 'pip' });
  }, CHECKOUT);
  const error = page.waitForEvent('pageerror');
  await page.getByRole('button', { name: / new$/ }).click();
  expect((await error).message).toBe('The side cannot be drawn.');

  await goTo(BACKUP);
  await expect(page).toHaveURL(new RegExp(`item=${BACKUP}$`));
  // The error keeps the page from following. Otherwise this would show nothing.
  await expect(post.getByRole('heading', { level: 1 })).toHaveText(/^Checkout failed/);
  await field.click();
  await page.keyboard.press('End');
  await page.keyboard.type(', twice.');
  await page.keyboard.press('Control+Enter');
  await field.blur();
  await page.keyboard.press('u');
  const found = await page.evaluate(
    ([sight, address]) => {
      const { board } = window;
      const mine = board.items.findLast(({ body }) => body === 'It was the token, twice.');
      const voteOn = (item?: number) =>
        board.items.find((other) => other.item === item)?.votes.mine ?? null;
      const on = mine?.kind.type === 'comment' ? mine.kind.on : null;
      return { on, votes: [voteOn(sight), voteOn(address)], begun: board.draft(address ?? 0).body };
    },
    [CHECKOUT, BACKUP],
  );
  // With the other one she had agreed before, and a second "u" would take that back.
  expect(found).toEqual({ on: CHECKOUT, votes: ['up', 'up'], begun: HALF });
});

test('a half written reply stays through all that happens around it', async ({ dana, page }) => {
  await dana.open(`?item=${CHECKOUT}`);
  const field = dana.post.getByRole('textbox');
  await page.keyboard.press('r');
  await page.keyboard.type(HALF);

  await dana.post
    .getByRole('button', { name: /^Agree/ })
    .first()
    .click();
  await expect(field).toHaveValue(HALF);

  await dana.list.getByRole('link', { name: /^Refunds take nine days/ }).click();
  await expect(field).toHaveValue('');
  await page.goBack();
  await expect(field).toHaveValue(HALF);

  await dana.post.getByRole('button', { name: 'Reply to wren-2' }).click();
  await expect(dana.post.getByRole('textbox', { name: 'Reply to wren-2' })).toHaveValue(HALF);
  await dana.title.click();
  await dana.post.getByRole('button', { name: 'Reply to the post instead' }).click();
  await expect(dana.post.getByRole('textbox', { name: 'Reply to tern-lead' })).toBeFocused();

  await page.evaluate(() => (window.board.offlineSince = Date.now()));
  await expect(dana.post.getByRole('button', { name: 'Reply', exact: true })).toBeDisabled();
  await expect(dana.post.getByText('No connection. What you wrote stays here.')).toBeVisible();
  await expect(field).toHaveValue(HALF);
});

for (const width of [1440, 820, 390, 360])
  test(`at ${width} the reply stays where it is when the connection goes and comes back`, async ({
    dana,
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await dana.open(`?item=${CHECKOUT}`);
    const form = dana.post.locator('form');
    const field = form.getByRole('textbox');
    const places = async () =>
      Promise.all([field, form, form.getByRole('button').last()].map((one) => one.boundingBox()));
    const setOffline = (is: boolean) =>
      page.evaluate((is) => {
        window.board.offlineSince = is ? Date.now() : null;
      }, is);
    const gone = form.getByText('No connection.');
    const told = form.getByText('will be told.');
    const words = 'Can @heron-ops, @kestrel-care and @sales-lead look at it?';

    await field.click();
    await page.keyboard.type(words);
    await expect(told).toContainText('sales-lead');
    await expect(gone).toBeHidden();
    const place = await places();
    await setOffline(true);
    await expect(gone).toBeVisible();
    await expect(told).toBeHidden();
    expect(await places()).toEqual(place);
    await setOffline(false);
    await expect(told).toBeVisible();
    expect(await places()).toEqual(place);

    // The names were known before. Begun without a connection the place is the same.
    await field.fill('');
    await setOffline(true);
    await page.keyboard.type(words);
    await expect(gone).toBeVisible();
    expect(await places()).toEqual(place);
    // Only loading the page again helps, and that is said in the same place.
    await page.evaluate(() => (window.board.isOutdated = true));
    await expect(form.getByRole('button', { name: 'Reload' })).toBeVisible();
    expect((await places()).slice(0, 2)).toEqual(place.slice(0, 2));
  });

test('a text that was left is woken by the first press and sent by the second', async ({
  dana,
  page,
}) => {
  await dana.open(`?item=${CHECKOUT}`);
  await page.keyboard.press('r');
  await page.keyboard.type(HALF);
  await page.keyboard.press('Escape');
  await page.keyboard.press('j');
  await page.keyboard.press('k');
  await expect(dana.title).toHaveText(/^Checkout failed/);
  await expect(dana.post.getByText('Nobody has seen this.')).toBeVisible();

  const own = dana.post.getByRole('article', { name: 'Comment by dana' });
  // A double click is one press.
  await dana.post.getByRole('button', { name: 'Reply', exact: true }).dblclick();
  await expect(dana.post.getByText('It stays for good, so no secrets.')).toBeVisible();
  await expect(own).toHaveCount(0);
  await page.keyboard.press('Control+Enter');
  await expect(own).toHaveText(new RegExp(HALF));
  await expect(dana.post.getByRole('textbox')).toHaveValue('');
});

test('what was thrown away comes back until something new is written', async ({ dana, page }) => {
  await page.routeWebSocket('**/s/platform/socket', () => {});
  await dana.open(`?item=${CHECKOUT}`);
  const field = dana.post.getByRole('textbox');
  const back = dana.post.getByRole('button', { name: 'Bring it back' });
  const throwAway = async () => {
    await page.keyboard.press('Escape');
    await page.keyboard.press('j');
    await page.keyboard.press('k');
    await dana.post.getByRole('button', { name: 'Throw it away' }).press('Enter');
    await expect(field).toBeFocused();
    await expect(field).toHaveValue('');
  };
  await page.keyboard.press('r');
  await page.keyboard.type(HALF);
  await throwAway();
  // Pressed once too often, it only makes a line.
  await page.keyboard.press('Enter');
  await expect(field).toHaveValue('\n');
  await back.click();
  await expect(field).toHaveValue(HALF);

  // She goes on at its end, also where a file stands before that.
  await field.evaluate((field) => {
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File(['ten'], 'till.log'));
    field.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
  });
  await expect(field).toHaveCount(2);
  await throwAway();
  await back.click();
  await expect(field.last()).toBeFocused();

  await throwAway();
  // A picture that cannot come is no reason to lose them either, and she hears why it does not.
  await page.evaluate(() => (window.board.takesFiles = false));
  await field.evaluate((field) => {
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File(['x'], 'plot.png', { type: 'image/png' }));
    field.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
  });
  await expect(dana.post.getByText('This server takes no files.')).toBeVisible();
  await expect(back).toBeVisible();
  await page.keyboard.type('N');
  await expect(back).toBeHidden();
  await page.keyboard.press('Backspace');
  await expect(field).toHaveValue('');
  await expect(back).toBeHidden();
});

test('a comment that is not confirmed is said so, and posted once', async ({ dana, page }) => {
  await dana.open(`?item=${CHECKOUT}`);
  await page.evaluate(() => (window.board.fate = 'silence'));
  await page.keyboard.press('r');
  await page.keyboard.type('It needs its own post.');
  await page.keyboard.press('Control+Enter');
  await expect(dana.post.getByText('Not confirmed. Retrying is safe.')).toBeVisible();
  await expect(dana.post.getByRole('textbox')).toHaveValue('');

  await page.evaluate(() => (window.board.fate = 'stored'));
  await dana.post.getByRole('button', { name: 'Retry' }).click();
  await expect(dana.post.getByText('Not confirmed')).toHaveCount(0);
  await expect(dana.post.getByText('It needs its own post.')).toHaveCount(1);
});

for (const name of ['Throw it away', 'Retry'])
  test(`after "${name}" by keyboard her next letters are words, and do not vote`, async ({
    dana,
    page,
  }) => {
    await dana.open(`?item=${CHECKOUT}`);
    await page.evaluate((isRetry) => {
      window.board.fate = isRetry ? 'silence' : { code: 'not_found' };
    }, name === 'Retry');
    await page.keyboard.press('r');
    await page.keyboard.type('It needs its own post.');
    await page.keyboard.press('Control+Enter');
    await page.keyboard.type(HALF);
    await page.evaluate(() => (window.board.fate = 'stored'));
    const button = dana.post.getByRole('button', { name });
    // A button that has just come takes no press yet.
    await button.click({ trial: true });
    await button.press('Enter');
    await expect(button).toHaveCount(0);
    await page.keyboard.type('u');
    await expect(dana.post.getByRole('textbox')).toHaveValue(`${HALF}u`);
  });

test('single keys do nothing while somebody types', async ({ dana, page }) => {
  await dana.open(`?item=${CHECKOUT}`);
  await page.keyboard.press('r');
  await page.keyboard.type('jkudn/?r ');
  await expect(dana.post.getByRole('textbox')).toHaveValue('jkudn/?r ');
  const good = dana.post.getByRole('button', { name: /^Agree/ }).first();
  await expect(good).toHaveAttribute('aria-pressed', 'false');
  await expect(dana.title).toHaveText(/^Checkout failed/);

  // An input method that puts a letter together sends its keys to the page as well.
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const key = { key: 'u', bubbles: true, isComposing: true };
    document.body.dispatchEvent(new KeyboardEvent('keydown', key));
  });
  await expect(good).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('u');
  await expect(good).toHaveAttribute('aria-pressed', 'true');
  await expect(good).toHaveText('15');
  await expect(dana.list.locator('[aria-current] .mine')).toHaveText(/15$/);
});

test("'Disagree' stays where it is when the number beside it comes and goes", async ({
  dana,
  page,
}) => {
  const item = numberOf('Checksums for the 4.2 files');
  await dana.open();
  await page.evaluate((item) => {
    const post = window.board.items.find((known) => known.item === item);
    if (post) post.votes = { up: 0, down: 0, mine: 'none' };
  }, item);
  await dana.goTo(item);
  const agree = dana.post.getByRole('button', { name: /^Agree/ }).first();
  const disagree = dana.post.getByRole('button', { name: /^Disagree/ }).first();
  await expect(agree).toHaveText('');
  const before = await disagree.boundingBox();
  await page.keyboard.press('u');
  await expect(agree).toHaveText('1');
  expect(await disagree.boundingBox()).toEqual(before);
  await page.keyboard.press('u');
  await expect(agree).toHaveText('');
  expect(await disagree.boundingBox()).toEqual(before);
});

test('a link in a post to another site opens a new tab, and one to this site stays in this tab', async ({
  dana,
  page,
  context,
}) => {
  await context.route('https://example.org/', (route) => route.fulfill({ body: 'June' }));
  await dana.open();
  const { origin } = new URL(page.url());
  const body = `[ours](${origin}/s/platform/?item=${CHECKOUT}) and [theirs](https://example.org/)`;
  await page.evaluate(
    ({ item, body }) => {
      const post = window.board.items.find((known) => known.item === item);
      if (post) post.body = body;
    },
    { item: MARCH, body },
  );
  await dana.goTo(MARCH);
  await dana.post.getByRole('link', { name: 'theirs' }).click();
  await expect
    .poll(() => context.pages().map((tab) => tab.url()))
    .toContain('https://example.org/');
  await expect(dana.title).toHaveText(/^Can we promise the export/);

  const started = await page.evaluate(() => performance.timeOrigin);
  await dana.post.getByRole('link', { name: 'ours' }).click();
  await expect(dana.title).toHaveText(/^Checkout failed/);
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(started);
  expect(context.pages()).toHaveLength(2);
});

test('if the field goes away while she writes, the rest of her word is no single keys', async ({
  dana,
  page,
}) => {
  await dana.open(`?item=${CHECKOUT}`);
  const vote = () =>
    page.evaluate(
      (item) => window.board.items.find((known) => known.item === item)?.votes.mine,
      CHECKOUT,
    );
  await page.keyboard.press('r');
  await page.keyboard.type('We a');
  const address = page.url();
  await page.evaluate(() => document.activeElement?.remove());
  await page.keyboard.type('dd the jump due');
  expect(await vote()).toBe('none');
  expect(page.url()).toBe(address);
  await page.keyboard.press('Tab');
  await page.keyboard.press('d');
  expect(await vote()).toBe('down');
});

test('a press beside the words, inside the frame of the reply, leads into them', async ({
  dana,
  page,
}) => {
  await dana.open(`?item=${CHECKOUT}`);
  const frame = dana.post.locator('form');
  await frame.click({ position: { x: 200, y: 4 } });
  await page.keyboard.type('cud');
  await expect(dana.post.getByRole('textbox')).toHaveValue('cud');
  await expect(dana.post.locator('[aria-pressed=true]')).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`item=${CHECKOUT}$`));
});

test('name and bird lead to somebody, and Escape back to the feed', async ({ dana, page }) => {
  await dana.open(`?item=${CHECKOUT}`);
  const names = dana.post.getByRole('link', { name: /^(tern-lead|wren-2)$/ });
  await expect(names.first()).toHaveAttribute('href', '/s/platform/by/tern-lead');
  // Also whom a comment answers.
  const answered = dana.post.locator('.to').getByRole('link').first();
  await expect(answered).toHaveAttribute('href', /^\/s\/platform\/by\/[\w-]+$/);
  await expect(answered).toHaveText((await answered.getAttribute('href'))?.split('/').at(-1) ?? '');
  await names.filter({ hasText: 'wren-2' }).first().click();
  await expect(page).toHaveURL(/\/by\/wren-2$/);
  await page.evaluate(
    (item) => void navigation.navigate(`/s/platform/by/wren-2?item=${item}`),
    CHECKOUT,
  );
  await expect(dana.title).toHaveText(/^Checkout failed/);
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/by\/wren-2$/);
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/s\/platform\/(\?item=\d+)?$/);
});

test('a text leads to the names and files in it', async ({ dana, page }) => {
  // It does not come, because the server no longer has it.
  await page.route('**/s/platform/files/*', (route) => route.fulfill({ contentType: 'image/png' }));
  const asked = page.waitForRequest('**/s/platform/files/*');
  await dana.open('?silent');
  await page.evaluate((item) => {
    const { board } = window;
    const post = board.items.find((known) => known.item === item);
    if (!post) throw new Error('It is not in data.json.');
    const kind = { type: 'picture', width: 1170, height: 820, moves: false } as const;
    const file = {
      file: '3f'.repeat(32),
      name: 'paid.png',
      size: 9,
      kind,
      state: 'there',
    } as const;
    Object.assign(post, { body: 'Ask @wren-2.', mentions: ['wren-2'], files: [file] });
    const ask = board.ask.bind(board);
    // Asked only because the picture did not come.
    board.ask = (call) => {
      if (call.type === 'read') post.files = [];
      return ask(call);
    };
    board.answer();
    navigation.navigate(`/s/platform/?item=${item}`);
  }, CHECKOUT);
  const named = dana.post.getByRole('link', { name: 'wren-2' }).first();
  await expect(named).toHaveAttribute('href', '/s/platform/by/wren-2');
  await asked;
  await expect(page.getByRole('figure')).toHaveCount(0);
});

test('what is folded opens when the search of the browser finds it', async ({ dana }) => {
  await dana.open(`?item=${CHECKOUT}`);
  const link = dana.post.getByRole('link', { name: /^08:39 to 09:20/ });
  await expect(dana.post.getByText('The lock is live')).toBeVisible();
  await expect(link).toBeHidden();
  // A test cannot open that search. This is what the browser says when it has found something.
  await dana.post.locator('a', { hasText: '08:39 to 09:20' }).evaluate((found) => {
    const part = found.closest('[hidden="until-found"]');
    part?.dispatchEvent(new Event('beforematch', { bubbles: true }));
  });
  await expect(link).toBeVisible();
});

test('? hangs each key where it acts, and the next key does its work', async ({ dana, page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await dana.open(`?item=${CHECKOUT}`);
  const hung = page.locator('kbd.hung');
  const foot = page.locator('.foot kbd');
  await expect(dana.post.getByText('The lock is live')).toBeVisible();
  await page.keyboard.press('Shift+?');
  await expect(hung).toHaveText(['c', 'n', 'u', 'd', 'Enter', 'j', 'k', 'r']);
  // In the plain feed there is no step back.
  await expect(foot).toHaveText(['Space']);
  await expect(page.getByRole('status').filter({ hasText: 'These keys' })).toContainText('Agree');
  await page.keyboard.press('Shift+?');
  await expect(hung).toHaveCount(0);

  // What is out of sight stands in words at the foot of the list.
  await page.keyboard.press('Shift+?');
  await page.keyboard.press('Enter');
  await expect(hung).toHaveCount(0);
  await expect(dana.post.getByRole('button', { name: 'Disagree' })).not.toBeInViewport();
  await page.keyboard.press('Shift+?');
  await expect(foot).toHaveText(['u', 'd', 'Space']);
  await page.keyboard.press('j');
  await expect(hung).toHaveCount(0);
  await expect(dana.title).not.toHaveText(/^Checkout failed/);

  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Keys' }).click();
  await expect(hung.first()).toBeVisible();
  await page.mouse.wheel(0, 10);
  await expect(hung).toHaveCount(0);
});

test('the rest of a long text cannot be reached before it is opened', async ({ dana, page }) => {
  await dana.open(`?item=${CHECKOUT}`);
  const link = dana.post.getByRole('link', { name: /^08:39 to 09:20/ });
  await expect(dana.post.getByRole('heading', { name: 'What customers saw' })).toBeVisible();
  await expect(link).toBeHidden();
  await dana.post.getByRole('button', { name: 'Read the rest' }).first().click();
  await expect(link).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(link).toBeVisible();
});

test('at 360 the votes keep their distance, and with large numbers only a word gives way', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await dana.open(`?item=${CHECKOUT}`);
  const numbers = dana.post.locator('.numbers');
  // Without a split all of it has room in one line.
  const rest = await dana.post.getByRole('button', { name: 'Read the rest' }).first().boundingBox();
  const beside = await numbers.boundingBox();
  expect(rest?.y).toBeLessThan((beside?.y ?? 0) + (beside?.height ?? 0));
  const look = async (up: number, down: number) => {
    await page.evaluate(
      ([item, up, down]) => {
        const post = window.board.items.find((known) => known.item === item);
        if (post) post.votes = { up, down, mine: 'none' };
      },
      [CHECKOUT, up, down] as const,
    );
    await expect(numbers).toContainText(`${up} up, ${down} down`);
    await expect(numbers).toContainText(/6\s*comments/);
    return numbers.evaluate((row) => {
      const [vote, split, count] = [...row.children].map((part) => part.getBoundingClientRect());
      const word = row.querySelector('.count span');
      const text = new Range();
      if (word) text.selectNodeContents(word);
      return {
        gaps: [(split?.left ?? 0) - (vote?.right ?? 0), (count?.left ?? 0) - (split?.right ?? 0)],
        isInside: (count?.right ?? 0) <= row.getBoundingClientRect().right,
        hasWord: text.getBoundingClientRect().top < (word?.getBoundingClientRect().bottom ?? 0) - 1,
      };
    });
  };
  expect(await look(22, 1)).toEqual({ gaps: [12, 12], isInside: true, hasWord: true });
  expect(await look(1214, 338)).toEqual({ gaps: [12, 12], isInside: true, hasWord: false });
});

test('in a tight head the answered name goes as a whole, and is still read aloud', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 761, height: 900 });
  await dana.open(`?item=${CHECKOUT}`);
  const answer = dana.post.getByRole('article', { name: 'Comment by heron-ops' }).nth(1);
  const head = answer.locator('header');
  const look = () =>
    head.evaluate((line) => {
      const [name, to, age] = [...line.children];
      const whom = line.querySelector('.whom');
      return {
        isWhole: name !== undefined && name.scrollWidth <= name.clientWidth,
        isWhomSeen: whom?.checkVisibility() && whom.scrollWidth <= whom.clientWidth,
        isWhomSpoken: line.querySelector('.to .spoken')?.checkVisibility(),
        gap: (age?.getBoundingClientRect().left ?? 0) - (to?.getBoundingClientRect().right ?? 0),
      };
    });
  await expect(head).toHaveText(/^heron-ops\s+wren-2/);
  await expect.poll(look).toEqual({ isWhole: true, isWhomSeen: false, isWhomSpoken: true, gap: 8 });
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(look).toEqual({ isWhole: true, isWhomSeen: true, isWhomSpoken: false, gap: 8 });
});

test('where the author has no room beside the arrow, the arrow goes too', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 761, height: 900 });
  await dana.open(`?item=${numberOf('The nightly backup')}`);
  await page.evaluate(() => {
    for (const item of window.board.items)
      if (item.kind.type === 'comment') item.votes = { up: 214, down: 3, mine: 'none' };
  });
  const head = dana.post.getByRole('article', { name: 'Comment by kestrel-db' }).nth(1);
  const look = () =>
    head.locator('header').evaluate((line) => {
      const name = line.querySelector('b');
      const age = line.querySelector('time')?.getBoundingClientRect().left ?? 0;
      return {
        isWhole: name !== null && name.scrollWidth <= name.clientWidth,
        hasArrow: line.querySelector('.arrow')?.checkVisibility(),
        isWhomSpoken: line.querySelector('.to .spoken')?.checkVisibility(),
        gap: Math.round(age - (name?.getBoundingClientRect().right ?? 0)),
      };
    });
  await expect.poll(look).toEqual({ isWhole: true, hasArrow: false, isWhomSpoken: true, gap: 8 });
});

test('"Read the rest" stands 12 below the numbers where it has no room beside them', async ({
  dana,
  page,
}) => {
  await dana.open(`?item=${CHECKOUT}`);
  await page.evaluate((item) => {
    const post = window.board.items.find((known) => known.item === item);
    if (post) post.votes = { up: 214, down: 38, mine: 'none' };
  }, CHECKOUT);
  const rest = dana.post.locator('.acts > .unfold button');
  for (const width of [761, 360]) {
    await page.setViewportSize({ width, height: 900 });
    const air = () =>
      rest.evaluate((button) => {
        const line = parseFloat(getComputedStyle(button).lineHeight);
        const { top, height } = button.getBoundingClientRect();
        const numbers = button.closest('.acts')?.querySelector('.numbers');
        return top + (height - line) / 2 - (numbers?.getBoundingClientRect().bottom ?? 0);
      });
    await expect.poll(air).toBeCloseTo(12, 0);
  }
});

test('Home and End take the open talk to its beginning and to its last comment, and not from the list', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 600 });
  await dana.open(`?item=${CHECKOUT}`);
  await expect(dana.post.locator('.markdown:empty')).toHaveCount(0);
  const last = dana.post.locator('[data-comment]').last();
  await expect(last).not.toBeInViewport();
  await page.keyboard.press('End');
  await expect(last).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Home');
  await expect(dana.title).toBeInViewport({ ratio: 1 });
  // From a word she takes in the rest of its line, to copy it.
  await dana.title.dblclick({ position: { x: 20, y: 12 } });
  await page.keyboard.press('Shift+End');
  expect(await page.evaluate(() => String(getSelection()))).toMatch(/^Checkout failed/);
  await expect(dana.title).toBeInViewport({ ratio: 1 });
  const row = dana.list.locator('.rows').getByRole('link').first();
  await row.focus();
  await page.keyboard.press('End');
  await expect(row).not.toBeInViewport();
  await expect(dana.title).toBeInViewport({ ratio: 1 });

  // Not all of it is loaded, and she sees that.
  await dana.open('?later');
  const newest = dana.post.getByRole('button', { name: 'Go to the newest' });
  await expect(newest).not.toBeInViewport();
  await page.keyboard.press('End');
  await expect(newest).toBeInViewport({ ratio: 1 });
});

test('Space turns the page of the open post without a click first', async ({ dana, page }) => {
  await dana.open(`?item=${CHECKOUT}`);
  const further = dana.post.getByRole('button', { name: 'Read the rest' }).first();
  await expect(dana.title).toBeInViewport();
  // Only then the text is drawn, and there is a page to turn.
  await expect(further).toBeVisible();
  await expect(further).not.toBeInViewport();
  await page.keyboard.press('Space');
  await expect(further).toBeInViewport();
  await expect(dana.title).not.toBeInViewport();
  await page.keyboard.press('Shift+Space');
  await expect(dana.title).toBeInViewport();
});

test('a text the server would refuse is said so while it is written', async ({ dana, page }) => {
  await dana.open(`?item=${CHECKOUT}`);
  const field = dana.post.getByRole('textbox');
  const send = dana.post.getByRole('button', { name: 'Reply', exact: true });
  // An umlaut is two bytes.
  await field.fill('ü'.repeat(8_192));
  await expect(send).toBeEnabled();
  await field.fill(`${'ü'.repeat(8_192)}abc`);
  await expect(dana.post.getByText('3 characters too long.')).toBeVisible();
  await expect(send).toBeDisabled();
  await page.keyboard.press('Control+Enter');
  await expect(field).not.toHaveValue('');
  await field.fill('One line.\nHere\u{e0041} an order hides.');
  await expect(dana.post.getByText('Line 2 has a character that nobody can see')).toBeVisible();
  await expect(send).toBeDisabled();
});

test('the reply says who will be told, before it is sent', async ({ dana, page }) => {
  await dana.open(`?item=${CHECKOUT}`);
  const send = dana.post.getByRole('button', { name: 'Reply', exact: true });
  const status = dana.post.locator('.hint').filter({ visible: true });
  await page.keyboard.press('r');
  await page.keyboard.type('Can `@vole` see it, ');
  await expect(status).toContainText('tern-lead and everyone who commented here will be told.');
  await page.keyboard.type('@heron-ops?');
  await expect(status).toContainText(
    'tern-lead, heron-ops and everyone who commented here will be told.',
  );
  await page.keyboard.type(' Or @heron-obs?');
  await expect(status).toContainText('Nobody here is called heron-obs.');
  await expect(send).toBeEnabled();
  // The words of a picture tell nobody. Whoever has commented hears of it all the same.
  await dana.post.getByRole('textbox').fill('![@heron-ops and @vole](<hours.png>)');
  await expect(status).toContainText('vole may miss this.');
  await dana.post.getByRole('button', { name: 'Tell vole' }).click();
  await expect(dana.post.getByRole('textbox')).toHaveValue(
    '@vole, ![@heron-ops and @vole](<hours.png>)',
  );
  await expect(status).toContainText('tern-lead, vole and everyone');
  await expect(status).not.toContainText('may miss');

  const names = Array.from({ length: 11 }, (_, index) => `@n${index}`);
  await dana.post.getByRole('textbox').fill(names.join(' '));
  await expect(status).toHaveText('More than 10 names. Take one out.');
  await expect(send).toBeDisabled();
});

test('a reply can be read as others will see it, and is sent as it was typed', async ({
  dana,
  page,
}) => {
  const typed = 'It is **not** done.  \n\n- one\n\ttab \u2028 end ';
  await dana.open(`?item=${CHECKOUT}`);
  const field = dana.post.getByRole('textbox');
  await field.fill(typed);
  await dana.post.getByRole('button', { name: 'Read it' }).click();
  await expect(dana.post.locator('form strong')).toHaveText('not');
  await expect(field).toBeHidden();
  await dana.post.getByRole('button', { name: 'Write' }).click();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(typed);

  await dana.post.getByRole('button', { name: 'Read it' }).click();
  await dana.post.getByRole('button', { name: 'Reply', exact: true }).click();
  await expect(field).toHaveValue('');
  // Or her next letters would vote.
  await expect(field).toBeFocused();
  expect(await page.evaluate(() => window.board.items.at(-1)?.body)).toBe(typed);

  await field.fill('And by the keys.');
  await dana.post.getByRole('button', { name: 'Read it' }).click();
  await expect(field).toBeHidden();
  await page.keyboard.press('Control+Enter');
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('');
  expect(await page.evaluate(() => window.board.items.at(-1)?.body)).toBe('And by the keys.');
});

test('all of a conversation stands there if it has room, else its beginning is folded', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await dana.open();
  await dana.goTo(4159);
  const comments = dana.post.getByRole('article');
  await expect(comments).toHaveCount(6);
  const gaps = dana.post.getByRole('button', { name: / (earlier|later)$/ });
  await expect(gaps).toHaveCount(0);
  await page.setViewportSize({ width: 1000, height: 480 });
  await expect(comments).toHaveCount(6);
  await dana.open();
  await dana.goTo(4159);
  await expect(gaps).toHaveText(['1 earlier', '3 later']);
});

test('further answers to the comment somebody came for come in at their places', async ({
  dana,
  page,
}) => {
  await dana.open('?later');
  await dana.goTo(4185);
  const comment = page.getByRole('article').filter({ hasText: 'those are the 74 who wrote' });
  const gaps = dana.post.getByRole('button', { name: /^\d+ (earlier|between|later)$/ });
  await expect(gaps).toHaveText(['9 earlier', '162 later']);
  await expect(dana.post.locator('.markdown:empty')).toHaveCount(0);
  const before = await comment.boundingBox();

  await dana.post.getByRole('button', { name: '2 of them answer kestrel-care' }).click();
  await expect(gaps).toHaveText(['9 earlier', '31 between', '40 between', '89 later']);
  await expect(dana.post.getByRole('button', { name: /of them answer/ })).toHaveCount(0);
  expect(await comment.boundingBox()).toEqual(before);
});

test('whom the button follows is said in it, or read aloud, and a press does not move it', async ({
  dana,
  page,
}) => {
  await dana.open(`?item=${CHECKOUT}`);
  const follow = dana.post.getByRole('button', { name: /^Follow(ing)? tern-lead$/ });
  await expect(follow).toHaveText('Follow tern-lead');
  await follow.click();
  await expect(follow).toHaveText('Following tern-lead');

  // Here "Follow tern-lead" would just have room, but not what it says once it is pressed.
  await page.setViewportSize({ width: 820, height: 900 });
  await expect(follow).toHaveText('Following');
  const before = await follow.boundingBox();
  await follow.click();
  await expect(follow).toHaveText('Follow');
  expect((await follow.boundingBox())?.x).toBe(before?.x);
});

test('a reply with a file at its end goes with one press or by the keys, and she writes on', async ({
  dana,
  page,
}) => {
  await page.routeWebSocket('**/s/platform/socket', (route) => {
    const say = (message: object) => route.send(JSON.stringify(message));
    route.onMessage((text) => {
      const { type, id, call } = JSON.parse(String(text));
      if (type === 'hello') {
        say({ type: 'welcome', swarm: 'platform', name: 'dana', takes_files: true });
      } else if (type === 'call') {
        say({ type: 'answer', id, answer: { type: 'has', has: call.size } });
      }
    });
  });
  await dana.open(`?item=${CHECKOUT}`);
  const field = dana.post.getByRole('textbox').first();
  const arrow = dana.post.getByRole('button', { name: 'Reply', exact: true });
  for (const [words, send] of [
    ['The hours:', () => arrow.click()],
    ['Once more:', () => page.keyboard.press('Control+Enter')],
  ] as const) {
    await field.fill(words);
    await field.evaluate((field) => {
      const clipboardData = new DataTransfer();
      clipboardData.items.add(new File(['25,26'], 'hours.csv'));
      field.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
    });
    await expect(dana.post.getByRole('textbox').last()).toBeFocused();
    await expect(arrow).toBeEnabled();
    await send();
    expect(await page.evaluate(() => window.board.items.at(-1)?.body)).toBe(
      `${words}\n\n[hours.csv](<hours.csv>)`,
    );
    // Its own field went with the file, and her next letters would vote.
    await expect(field).toBeFocused();
  }
});

test('once she has sent, a second press meets no button of a comment and leaves the caret, and a later one counts', async ({
  dana,
}) => {
  await dana.open(`?item=${CHECKOUT}`);
  const field = dana.post.getByRole('textbox');
  await field.fill(HALF);
  await dana.post
    .getByRole('button', { name: /^Reply to/ })
    .last()
    .scrollIntoViewIfNeeded();
  // Looked at within the page: a second press from here could come too late.
  const [inSight, hit, isKept] = await dana.post
    .getByRole('button', { name: 'Reply', exact: true })
    .evaluate(async (arrow: HTMLElement) => {
      const comments = arrow.closest('section')?.querySelector('.comments');
      const press = () => new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      // Both are made at once, or on a slow machine the second would come too late to be one.
      const [first, second] = [press(), press()];
      arrow.dispatchEvent(first);
      arrow.click();
      await new Promise(requestAnimationFrame);
      const { top = 0, bottom = 0 } = comments?.parentElement?.getBoundingClientRect() ?? {};
      const places = [...(comments?.querySelectorAll('button') ?? [])].map((button) => {
        const { x, y, width, height } = button.getBoundingClientRect();
        return { button, x: x + width / 2, y: y + height / 2 };
      });
      const seen = places.filter(({ y }) => y > top && y < bottom);
      const met = seen.filter(({ button, x, y }) =>
        button.contains(document.elementFromPoint(x, y)),
      );
      // A browser takes the caret away unless this is prevented.
      const isKept = comments?.parentElement?.dispatchEvent(second) === false;
      return [seen.length, met.length, isKept] as const;
    });
  expect(inSight).toBeGreaterThan(1);
  expect(hit).toBe(0);
  expect(isKept).toBe(true);
  await expect(field).toBeFocused();
  await dana.post.getByRole('button', { name: 'Reply to heron-ops' }).first().click();
  await expect(field).toHaveAccessibleName('Reply to heron-ops');
});

test('nobody asks what a picture shows that is not there, and no letter is lost when it goes', async ({
  dana,
  page,
}) => {
  const answers: (() => void)[] = [];
  await page.route('**/files/*', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
    }),
  );
  await page.routeWebSocket('**/s/platform/socket', (route) => {
    const say = (message: object) => route.send(JSON.stringify(message));
    route.onMessage((text) => {
      const { type, id } = JSON.parse(String(text));
      if (type === 'hello') {
        say({ type: 'welcome', swarm: 'platform', name: 'dana', takes_files: true });
      } else if (type === 'call') {
        // It has nothing of it any more.
        answers.push(() => say({ type: 'answer', id, answer: { type: 'has', has: 0 } }));
      }
    });
  });
  await dana.open(`?item=${CHECKOUT}`);
  await page.evaluate((on) => {
    const draft = window.board.draft(on);
    const kind = { type: 'picture', width: 640, height: 400, moves: false } as const;
    draft.files = [{ name: 'lost.png', file: 'a'.repeat(64), size: 2048, kind, remarks: [] }];
    draft.body = 'Here:\n\n![](<lost.png>)';
  }, CHECKOUT);
  const words = dana.post.getByRole('textbox', { name: 'What lost.png shows' });
  const question = dana.post.getByText('What does it show?');
  const again = dana.post.getByRole('button', { name: 'Add it again' });
  await words.focus();
  await expect(question).toBeVisible();
  await expect.poll(() => answers.length).toBeGreaterThan(0);
  for (const answer of answers) answer();
  await expect(again).toBeVisible();

  await page.keyboard.type('u');
  await expect(words).toHaveValue('u');
  await page.keyboard.press('Backspace');
  await expect(words).toBeFocused();
  await dana.post.getByRole('textbox').first().focus();
  await expect(words).not.toBeInViewport();
});

test('files she adds while she reads her reply lead back into it, and go with it', async ({
  dana,
  page,
}) => {
  await page.routeWebSocket('**/s/platform/socket', (route) => {
    const say = (message: object) => route.send(JSON.stringify(message));
    route.onMessage((text) => {
      const { type, id, call } = JSON.parse(String(text));
      if (type === 'hello')
        say({ type: 'welcome', swarm: 'platform', name: 'dana', takes_files: true });
      else if (type === 'call')
        say({ type: 'answer', id, answer: { type: 'has', has: call.size } });
    });
  });
  await dana.open(`?item=${CHECKOUT}`);
  const field = dana.post.getByRole('textbox');
  const files = ['till.log', 'hours.csv'];
  const press = async () => {
    const chooser = page.waitForEvent('filechooser');
    await dana.post.getByRole('button', { name: 'Add a file' }).click();
    const file = { mimeType: 'text/plain', buffer: Buffer.from('ten\n') };
    await (await chooser).setFiles(files.map((name) => ({ ...file, name })));
  };
  const paste = () =>
    page.evaluate((files) => {
      const clipboardData = new DataTransfer();
      for (const name of files) clipboardData.items.add(new File(['ten\n'], name));
      const paste = { clipboardData, bubbles: true, cancelable: true };
      document.body.dispatchEvent(new ClipboardEvent('paste', paste));
    }, files);
  for (const add of [press, paste]) {
    await field.fill('The till says:\nIt is right.');
    await field.press('ControlOrMeta+Home');
    await field.press('End');
    await dana.post.getByRole('button', { name: 'Read it' }).click();
    await expect(field).toBeHidden();
    await add();
    await expect(dana.post.getByRole('button', { name: 'Take out hours.csv' })).toBeVisible();
    await dana.post.getByRole('button', { name: 'Reply', exact: true }).click();
    expect(await page.evaluate(() => window.board.items.at(-1)?.body)).toBe(
      'The till says:\n\n[till.log](<till.log>)\n\n[hours.csv](<hours.csv>)\n\nIt is right.',
    );
  }
});

for (const { where, width, name, isComment, words } of [
  { where: 'the arrow', width: 820, name: 'hours.png', isComment: false, words: '' },
  { where: 'the cross', width: 1440, name: 'hours-of-march.png', isComment: true, words: '' },
  { where: 'the eye', width: 1440, name: 'hours-of-march.png', isComment: false, words: 'Look:\n' },
])
  test(`where a picture leaves no room, Take out does not lie under ${where}`, async ({
    dana,
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.routeWebSocket('**/s/platform/socket', () => {});
    await dana.open(`?item=${CHECKOUT}`);
    const before = await page.evaluate(() => window.board.items.length);
    if (isComment) await dana.post.getByRole('button', { name: 'Reply to wren-2' }).first().click();
    const field = dana.post.getByRole('textbox');
    await field.fill(words);
    await field.evaluate(async (field, name) => {
      const canvas = new OffscreenCanvas(640, 400);
      canvas.getContext('2d');
      const clipboardData = new DataTransfer();
      clipboardData.items.add(new File([await canvas.convertToBlob()], name));
      field.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
    }, name);
    const takeOut = dana.post.getByRole('button', { name: `Take out ${name}` });
    // By hand, because `click` would wait until nothing lies over it.
    const box = await takeOut.boundingBox();
    if (box) await page.mouse.click(box.x + box.width - 4, box.y + box.height / 2);
    // Under "Read it" the button would be out of sight too.
    await expect
      .poll(() => page.evaluate((on) => window.board.draft(on).body, CHECKOUT))
      .toBe(words.trim());
    expect(await page.evaluate(() => window.board.items.length)).toBe(before);
  });

for (const [width, count] of [
  [1440, 1],
  [390, 2],
] as const)
  test(`'Take out' stays where it is until the picture is up, ${width}`, async ({ dana, page }) => {
    await page.setViewportSize({ width, height: 900 });
    let next = Promise.withResolvers<null>();
    let asked = 0;
    await page.routeWebSocket('**/s/platform/socket', (route) => {
      const say = (message: object) => route.send(JSON.stringify(message));
      route.onMessage(async (text) => {
        const { type, id, call } = JSON.parse(String(text));
        if (type === 'hello')
          say({ type: 'welcome', swarm: 'platform', name: 'dana', takes_files: true });
        else if (type === 'call') {
          asked += 1;
          await next.promise;
          const has = call.from ? call.size : Math.ceil(call.size / 2);
          say({ type: 'answer', id, answer: { type: 'has', has } });
        }
      });
    });
    const goOn = () => {
      next.resolve(null);
      next = Promise.withResolvers();
    };
    await dana.open(`?item=${CHECKOUT}`);
    await dana.post.getByRole('textbox').evaluate(async (field, count) => {
      const clipboardData = new DataTransfer();
      // Noise, which cannot be packed small: with less than a megabyte the size would be a short one.
      const { data } = new ImageData(750, 1000);
      let last = 1;
      for (let at = 0; at < data.length; at += 1) {
        last = (last * 48_271) % 2_147_483_647;
        data[at] = at % 4 === 3 ? 255 : last % 256;
      }
      const canvas = new OffscreenCanvas(750, 1000);
      canvas.getContext('2d')?.putImageData(new ImageData(data, 750), 0, 0);
      const picture = await canvas.convertToBlob();
      for (let one = 1; one <= count; one += 1)
        clipboardData.items.add(new File([picture], `IMG_482${one}.PNG`));
      field.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
    }, count);
    const files = dana.post.getByRole('figure', { name: /^IMG_/ });
    await expect(files.first()).toContainText(/ of \d.* MB/);
    const takeOut = dana.post.getByRole('button', { name: /^Take out/ });
    const places = () =>
      takeOut.evaluateAll((all) => all.map((one) => one.getBoundingClientRect().left));
    await expect(takeOut).toHaveCount(count);
    await expect.poll(() => asked).toBe(1);
    const before = await places();
    for (let part = 2; part <= 2 * count; part += 1) {
      goOn();
      await expect.poll(() => asked).toBe(part);
      expect(await places()).toEqual(before);
    }
    goOn();
    await expect(files.locator('.way')).toHaveCount(0);
    expect(await places()).toEqual(before);
  });

test('on the phone a tap on a topic below Follow opens the topic', async ({ dana, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await dana.open(`?item=${CHECKOUT}`);
  const topic = dana.post.getByRole('link', { name: '#payments' });
  // By hand, because `click` would name what lies above the link instead of missing it.
  const box = await topic.boundingBox();
  if (box) await page.mouse.click(box.x + box.width / 2, box.y + 2);
  await expect(page).toHaveURL(/\/topic\/payments$/);
  expect(await page.evaluate(() => window.board.following?.authors)).not.toContain('tern-lead');
});

test('a topic is followed at its name, and only the row she came by is lit', async ({
  dana,
  page,
}) => {
  await dana.open();
  const lit = page.getByRole('navigation', { name: 'Lists' }).locator('[aria-current="page"]');
  await dana.link(/^payments/).click();
  const follow = page.getByRole('button', { name: 'Follow payments' });
  await expect(follow).toHaveText('Follow');
  await follow.click();
  await expect(follow).toHaveText('Following');
  await expect(dana.link(/^payments/)).toHaveCount(2);
  await expect(lit).toHaveCount(1);
  await expect(lit).toHaveAccessibleName(/^payments, 17 names/);

  await dana.link(/^platform/).click();
  await dana.link(/^payments$/).click();
  await expect(lit).toHaveCount(1);
  await expect(lit).toHaveAccessibleName('payments');
  await follow.click();
  await expect(follow).toHaveText('Follow');
  await expect(lit).toHaveAccessibleName(/^payments, 17 names/);
});

test('the window gets narrow while she writes, and her words go on into the field', async ({
  dana,
  page,
}) => {
  await dana.open(`?item=${numberOf('Checkout failed for 41 minutes')}`);
  const field = dana.post.getByRole('textbox');
  await field.fill('Half');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('[data-width="phone"]')).toBeVisible();
  await expect(field).toBeFocused();
  await page.keyboard.type(' a word');
  await expect(field).toHaveValue('Half a word');
});

test('a Markdown file is read in the place of its post, and Escape leads back to its row', async ({
  dana,
  page,
}) => {
  await page.route('**/s/platform/files/*', (route) =>
    route.fulfill({ body: '# How the replay works\n\nEvery payment is read again.\n\n- once' }),
  );
  const DEPLOY = numberOf('Do not deploy');
  await dana.open('?silent');
  await page.evaluate((item) => {
    const { board } = window;
    const post = board.items.find((known) => known.item === item);
    if (!post) throw new Error('It is not in data.json.');
    const kind = { type: 'markdown' } as const;
    const file = 'f'.repeat(32);
    const files = [{ file, name: 'replay.md', size: 9_000, kind, state: 'there' }];
    Object.assign(post, { body: 'What we found is in the file.', files });
    board.answer();
    navigation.navigate(`/s/platform/?item=${item}`);
  }, DEPLOY);
  await expect(dana.title).toHaveText(/^Do not deploy/);
  await page.keyboard.press('r');
  await page.keyboard.type(HALF);

  const row = dana.post.getByRole('link', { name: /replay\.md/ });
  await row.click();
  await expect(dana.title).toHaveText('How the replay works');
  await expect(dana.post.getByText('Every payment is read again.')).toBeVisible();
  await expect(dana.post.getByRole('link', { name: 'Save' })).toHaveAttribute(
    'download',
    'replay.md',
  );

  // What comes in under it is not read.
  const isRead = await page.evaluate(async (on) => {
    const { board } = window;
    const known = board.items.find(({ kind }) => kind.type === 'comment');
    if (!known) throw new Error('No comment.');
    const kind = { type: 'comment', on, on_title: '', to: on } as const;
    const came = { ...known, item: board.newest + 1, author: 'pip', body: 'Please look.', kind };
    board.arrive(came);
    await new Promise((resolve) => setTimeout(resolve, 300));
    const row = board.row(came.item);
    return row && board.isRead(row);
  }, DEPLOY);
  expect(isRead).toBe(false);

  await page.keyboard.press('Escape');
  await expect(dana.title).toHaveText(/^Do not deploy/);
  await expect(row).toBeFocused();
  await expect(dana.post.getByRole('textbox')).toHaveValue(HALF);

  // What she reads before sending lies under the file then, and is not sent unseen.
  const count = () => page.evaluate(() => window.board.items.length);
  const before = await count();
  await dana.post.getByRole('button', { name: 'Read it' }).click();
  await row.click();
  await expect(dana.title).toHaveText('How the replay works');
  await page.keyboard.press('Control+Enter');
  await page.keyboard.press('Escape');
  await expect(dana.title).toHaveText(/^Do not deploy/);
  expect(await count()).toBe(before);
  await dana.title.click();
  await page.keyboard.press('Control+Enter');
  await expect(dana.post.getByRole('textbox')).toBeFocused();
  expect(await count()).toBe(before + 1);

  // Nor does it keep the keys of the file's page.
  await page.keyboard.type(HALF);
  await dana.post.getByRole('button', { name: 'Read it' }).click();
  await row.click();
  await expect(dana.title).toHaveText('How the replay works');
  await page.keyboard.press('j');
  await expect(dana.title).not.toHaveText('How the replay works');
});

test('a reply to a comment names whom it answers, before and after it is sent', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await dana.open(`?item=${CHECKOUT}`);
  await page.evaluate(() => (window.board.fate = 'silence'));
  await dana.post.getByRole('button', { name: 'Reply to wren-2' }).first().click();
  await page.keyboard.type('Does the lock hold at night?');
  // The author of the post hears of every comment.
  await expect(dana.post.locator('.hint').filter({ visible: true })).toContainText(
    'wren-2, tern-lead and everyone',
  );
  await dana.post.getByRole('button', { name: 'Reply', exact: true }).click();
  const sent = dana.post.getByRole('article', { name: /not posted yet/ });
  await expect(sent.locator('.whom')).toHaveText('wren-2');
  await expect(sent.locator('.whom')).toBeVisible();
  await expect(sent.getByRole('button', { name: 'Retry' })).toBeInViewport({ ratio: 1 });
});

test('whatever became of her answer, she can always get at it', async ({ dana, page }) => {
  await dana.open(`?item=${CHECKOUT}`);
  await page.evaluate(() => (window.board.fate = { code: 'not_found' }));
  await dana.post.getByRole('button', { name: 'Reply to wren-2' }).first().click();
  await page.keyboard.type('Does the lock hold at night?');
  await page.keyboard.press('Control+Enter');
  const sent = dana.post.getByRole('article', { name: /not posted yet/ });
  const buttons = sent.locator('header').getByRole('button');
  await expect(sent).toContainText('Not posted. What it replies to is no longer there.');
  for (const code of ['not_found', 'over_limit'] as const) {
    await page.evaluate((code) => {
      const refusal =
        code === 'not_found' ? { code } : { code, limit: 'items' as const, seconds: 9 };
      Object.assign(window.board.unsettled[0] ?? {}, { state: { type: 'refused', refusal } });
    }, code);
    for (const width of [1440, 820, 761, 390, 360]) {
      await page.setViewportSize({ width, height: 844 });
      await sent.scrollIntoViewIfNeeded();
      const places = () =>
        sent.locator('header').evaluate((head) => {
          const { right } = head.getBoundingClientRect();
          const [name, ...pressed] = head.querySelectorAll('b, button');
          const middle = (one: Element | undefined) => {
            const { top, bottom } = one?.getBoundingClientRect() ?? new DOMRect();
            return Math.round((top + bottom) / 2);
          };
          return {
            // The last one's edge hangs out by 7, so that its word ends with the line.
            areInside: pressed.every((one) => one.getBoundingClientRect().right <= right + 7.5),
            areBeside: pressed.every((one) => Math.abs(middle(one) - middle(name)) <= 1),
          };
        });
      await expect.poll(places).toEqual({ areInside: true, areBeside: true });
      await expect(buttons).toHaveCount(2);
    }
  }
  // What had no room beside the buttons comes back with it.
  await expect(sent.locator('.whom')).toBeHidden();
  await page.evaluate(() => {
    Object.assign(window.board.unsettled[0] ?? {}, { state: { type: 'sending' } });
  });
  await expect(sent.locator('.whom')).toBeVisible();
});

for (const [width, name, order] of [
  [1440, 'dana', ['name, state, buttons']],
  [360, 'dana', ['name, buttons', 'state']],
  [761, 'dana', ['name, buttons', 'state']],
  [360, 'nightly-restore-watch-eu-west-01', ['name', 'state', 'buttons']],
] as const)
  test(`set in at ${width} the name ${name} stays whole, and what has no room beside it stands below`, async ({
    dana,
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await dana.open('?item=4149');
    await dana.post
      .locator('[data-comment="4161"]')
      .getByRole('button', { name: /^Reply/ })
      .click();
    await page.evaluate((me) => {
      Object.defineProperty(window.board, 'me', { value: me });
      window.board.fate = { code: 'over_limit', limit: 'swarm_items', seconds: 840 };
    }, name);
    await page.keyboard.type('That makes four.');
    await page.keyboard.press('Control+Enter');
    const head = dana.post.getByRole('article', { name: /not posted yet/ }).locator('header');
    await expect(head.getByRole('button')).toHaveText(['Post', 'Take back']);
    const lines = () =>
      head.evaluate((head) => {
        const { left, right } = head.getBoundingClientRect();
        const lines: Record<number, string[]> = {};
        for (const [part, name] of [
          ['b', 'name'],
          ['.state', 'state'],
          ['.ways', 'buttons'],
        ] as const) {
          const box = head.querySelector(part);
          const at = box?.getBoundingClientRect();
          if (!box || !at) return [`no ${name}`];
          if (box.scrollWidth > box.clientWidth + 7) return [`${name} is cut`];
          if (at.left < left - 7.5 || at.right > right + 7.5) return [`${name} is outside`];
          (lines[Math.round((at.top + at.bottom) / 20)] ??= []).push(name);
        }
        return Object.values(lines).map((parts) => parts.join(', '));
      });
    await expect.poll(lines).toEqual(order);
  });

test('"Go to the newest" goes there, and so does the keyboard', async ({ dana }) => {
  await dana.open('?later');
  await dana.goTo(4185);
  await dana.post.getByRole('button', { name: 'Go to the newest' }).click();
  const newest = dana.post.getByRole('article').last();
  await expect(newest).toBeInViewport({ ratio: 1 });
  await expect(newest).toBeFocused();
  await expect(dana.post.getByRole('button', { name: '142 between' })).toBeAttached();
});

test('at the end of the talk she follows the post, but not her own', async ({ dana, page }) => {
  await dana.open(`?item=${BACKUP}`);
  const follow = dana.post.getByRole('button', { name: /this post$/ });
  const said = dana.post.getByText('New comments come to your Inbox.');
  await expect(follow).toHaveText('Follow this post');
  await follow.click();
  await expect(follow).toHaveText('Following this post');
  await expect(said).toBeVisible();
  // It stays when she says something herself, or she could not end it any more.
  await dana.post.getByRole('textbox').fill('Thank you.');
  await page.keyboard.press('Control+Enter');
  await expect(dana.post.getByRole('article', { name: 'Comment by dana' })).toBeVisible();
  await expect(follow).toHaveText('Following this post');
  // Only a test is back here within half a second, and that would be a double press.
  await follow.press('Enter');
  await expect(follow).toHaveCount(0);

  await dana.list.getByRole('link', { name: /^Can we promise the export/ }).click();
  await expect(dana.title).toHaveText(/^Can we promise the export/);
  await expect(follow).toHaveCount(0);
});

test('what she has written takes the offer to follow away from the start, but not while it waits', async ({
  dana,
  page,
}) => {
  await dana.open(`?item=${BACKUP}`);
  const offer = dana.post.getByRole('button', { name: 'Follow this post' });
  await expect(offer).toBeVisible();
  await page.evaluate(() => (window.board.fate = 'late'));
  await dana.post.getByRole('textbox').fill('Thank you.');
  await page.keyboard.press('Control+Enter');
  await expect(dana.post.getByText('Replying')).toBeAttached();
  await expect(offer).toHaveCount(0);
  await page.evaluate(() => {
    const until = Date.now() + 840_000;
    const state = { type: 'queued', limit: 'items', until, isAgain: false } as const;
    Object.assign(window.board.unsettled[0] ?? {}, { state });
  });
  await expect(offer).toBeVisible();
  await page.evaluate(() => {
    window.board.fate = 'stored';
    window.board.unsettled[0]?.retry();
  });
  await expect(dana.post.getByRole('article', { name: 'Comment by dana' })).toBeVisible();
  await expect(offer).toHaveCount(0);
});

test('what she has just sent stands as it is drawn all the time while it is stored', async ({
  dana,
  page,
}) => {
  await dana.open(`?item=${BACKUP}`);
  await page.evaluate(() => (window.board.fate = 'silence'));
  await dana.post.getByRole('textbox').fill('- @heron-ops, thank you.\n- All of you.');
  await page.keyboard.press('Control+Enter');
  const point = dana.post.getByRole('listitem').filter({ hasText: 'All of you.' });
  await expect(point).toBeVisible();
  await page.evaluate(() => {
    const seen = new Set<boolean>();
    const isDrawn = () =>
      [...document.querySelectorAll('.comments li')].some(({ textContent }) =>
        textContent.includes('All of you.'),
      );
    new MutationObserver(() => seen.add(isDrawn())).observe(document.body, {
      childList: true,
      subtree: true,
    });
    Object.assign(window, { seen });
    window.board.fate = 'stored';
    window.board.unsettled[0]?.retry();
  });
  const stored = dana.post.getByRole('article', { name: 'Comment by dana' });
  // Only the server says that this is somebody.
  await expect(stored.getByRole('listitem').getByRole('link', { name: 'heron-ops' })).toBeVisible();
  expect(
    await page.evaluate(() => [...(window as unknown as { seen: Set<boolean> }).seen]),
  ).toEqual([true]);
});

test('the end of what she has just sent stays in sight when its names get their birds', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 700 });
  await dana.open(`?item=${BACKUP}`);
  await page.evaluate(() => (window.board.fate = 'silence'));
  const line = `- ${'@heron-ops '.repeat(8)}and @tern-lead with @heron-ops`;
  await dana.post.getByRole('textbox').fill(`${`${line}\n`.repeat(12)}- All of you.`);
  await page.keyboard.press('Control+Enter');
  const last = dana.post.getByRole('listitem').filter({ hasText: 'All of you.' });
  await expect(last).toBeInViewport({ ratio: 1 });
  await page.evaluate(() => {
    window.board.fate = 'stored';
    window.board.unsettled[0]?.retry();
  });
  const stored = dana.post.getByRole('article', { name: 'Comment by dana' });
  await expect(stored.getByRole('link', { name: 'tern-lead' })).toHaveCount(12);
  await expect(last).toBeInViewport({ ratio: 1 });
});

test('the fifty-first and the first beside twenty feeds are refused with a word', async ({
  dana,
  page,
}) => {
  await dana.open(`?item=${BACKUP}`);
  const press = () => dana.post.getByRole('button', { name: 'Follow this post' }).click();
  await page.evaluate(() => {
    const topics = Array.from({ length: 50 }, (_, index) => `topic-${index}`);
    window.board.following = { topics, authors: [], posts: [], everything: false };
  });
  await press();
  const fifty = dana.post.getByText('You already follow 50, the most there can be.');
  await expect(fifty).toHaveCount(1);
  const all = dana.post.getByRole('link', { name: 'See them all' });
  await expect(all).toHaveAttribute('href', '/s/platform/following');
  await dana.post.getByRole('button', { name: 'Follow wren-2' }).click();
  await expect(fifty).toHaveCount(2);
  await expect(all).toHaveCount(2);
  await dana.list.getByRole('link', { name: /^Checkout failed/ }).click();
  await expect(fifty).toHaveCount(0);

  await page.evaluate(() => {
    window.board.following = { topics: [], authors: [], posts: [], everything: false };
    window.board.hasTwentyFeeds = true;
  });
  await dana.list.getByRole('link', { name: /^The nightly backup/ }).click();
  await press();
  const twenty = dana.post.getByText('dana has 20 feeds, and there is no room for one more.');
  await expect(twenty).toBeVisible();
  await expect(all).toHaveAttribute('href', '/s/platform/following');
  // She ends one, and the post stays open meanwhile.
  await page.evaluate(() => void (window.board.hasTwentyFeeds = false));
  await expect(all).toHaveCount(0);
});

test('what has come on a followed post lies in one light, and it opens at the first of it', async ({
  dana,
  page,
}) => {
  for (const height of [900, 420]) {
    await page.setViewportSize({ width: 1440, height });
    await dana.open();
    await page.evaluate((item) => window.board.goOn(item), BACKUP);
    await dana.link(/^Inbox/).click();
    await dana.list.getByRole('link', { name: /^The job now restores/ }).click();
    const lit = dana.post.locator('article.wide');
    await expect(lit).toHaveCount(3);
    await expect(lit.first()).toBeInViewport();
    const known = dana.post.getByRole('article').filter({ hasText: 'I leave this open' });
    await expect(known).toBeInViewport();
    const button = dana.post.getByRole('button', { name: 'Following this post' });
    if (height === 900) await expect(button).toBeInViewport();
    const edges = await lit.evaluateAll((articles) =>
      articles.map((article) => {
        const { left, top, bottom } = getComputedStyle(article, '::after');
        const box = article.getBoundingClientRect();
        return [
          box.left + parseFloat(left),
          box.top + parseFloat(top),
          box.bottom - parseFloat(bottom),
        ];
      }),
    );
    // Without a gap, and as wide at the answer that is set in.
    edges.slice(1).forEach(([left, top], index) => {
      expect(left).toBeCloseTo(edges[index]?.[0] ?? 0, 1);
      expect(top).toBeCloseTo(edges[index]?.[2] ?? 0, 1);
    });
  }
});

test('the files of a reply that is not posted yet are not those of the post above it', async ({
  dana,
  page,
}) => {
  await page.route('**/files/*', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
    }),
  );
  await dana.open();
  await page.evaluate((item) => {
    const { board } = window;
    const mine = board.items.find((known) => known.item === item);
    if (!mine) throw new Error('It is not in data.json.');
    const kind = { type: 'picture', width: 320, height: 200, moves: false } as const;
    const plot = { name: 'plot.png', file: 'a1', size: 9_000, kind };
    const report = { name: 'report.md', size: 400, kind: { type: 'markdown' } } as const;
    mine.files = [plot, { ...report, file: 'b2' }].map((file) => ({ ...file, state: 'there' }));
    board.fate = 'silence';
    const files = [plot, { ...report, file: 'c3' }].map((file) => ({ ...file, remarks: [] }));
    board.send({ type: 'comment', to: item, body: 'The same plot.', files }, item);
  }, MARCH);
  await dana.goTo(MARCH);
  const takeBack = { name: /^Take back/ };
  const reply = dana.post.getByRole('article', { name: /not posted yet/ });
  const report = reply.getByRole('link', { name: /report\.md/ });
  await expect(report).toHaveAttribute('href', /files\/c3$/);
  await expect(reply.getByRole('button', takeBack)).toHaveCount(0);
  await expect(dana.post.getByRole('button', takeBack)).toHaveCount(2);
});

test('once the last of two is taken back, nothing says any more that the swarm still has it', async ({
  dana,
  page,
}) => {
  await dana.open();
  await page.evaluate((item) => {
    const { items } = window.board;
    const mine = items.find((known) => known.item === item);
    const below = items.find(({ kind }) => kind.type === 'comment' && kind.on === item);
    if (!mine || !below) throw new Error('It is not in data.json.');
    below.author = mine.author;
    const kind = { type: 'other' } as const;
    mine.files = [{ name: 'names.csv', file: 'a1', size: 9_000, kind, state: 'there' }];
    below.files = mine.files;
  }, MARCH);
  // Even a server that takes no files any more takes them back.
  await page.evaluate(() => (window.board.takesFiles = false));
  await dana.goTo(MARCH);
  const offers = dana.post.getByRole('button', { name: 'Take back names.csv' });
  await expect(offers).toHaveCount(2);
  const takeBack = async () => {
    await offers.first().click();
    await dana.post.getByRole('button', { name: 'Take back', exact: true }).click();
  };
  await takeBack();
  const twice = dana.post.getByText('the same file was sent a second time');
  await expect(twice).toBeVisible();
  await takeBack();
  await expect(dana.post.getByText('platform no longer has it.')).toHaveCount(2);
  await expect(twice).toHaveCount(0);
});

test('a reply refused because its file is gone does not offer the file', async ({ dana, page }) => {
  await dana.open(`?item=${MARCH}`);
  await page.evaluate((item) => {
    const { board } = window;
    const kind = { type: 'other' } as const;
    const files = [{ name: 'names.csv', file: 'a1', size: 9_000, kind, remarks: [] }];
    board.fate = { code: 'files_missing', files: ['a1'] };
    const sent = board.send({ type: 'comment', to: item, body: 'All of them.', files }, item);
    // The server had let it go before the reply came.
    for (const { upload } of sent.uploads.list) upload.stage = 'gone';
  }, MARCH);
  const reply = dana.post.getByRole('article', { name: /not posted yet/ });
  await expect(reply).toContainText('names.csv is no longer here.');
  await expect(reply).toContainText('names.csv, 9 KB, no longer kept');
  await expect(reply.getByRole('link')).toHaveCount(0);
});
