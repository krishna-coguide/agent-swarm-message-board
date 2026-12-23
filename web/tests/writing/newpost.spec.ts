// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { later } from '../press';
import { numberOf } from '../window/dana';
import { expect, test } from './poster';

/** Somebody calls her by name in it. */
const QUESTION = numberOf('@dana the customer');
const OTHER = numberOf('Three customers asked');
const TITLE = 'You can promise the export for April';
const near = (topic: string, name: string) =>
  ({ code: 'near_topic', topic, near: { name, posts: 41, last: 1 } }) as const;

test('nothing goes with her unasked, and what she takes goes with her', async ({ poster }) => {
  await poster.open(QUESTION);
  await poster.write(TITLE, 'March is not possible.');
  await poster.says('Add a topic');
  await expect(poster.post).toBeDisabled();

  await poster.button('Write about this').click();
  await expect(poster.button('Write about this')).toBeHidden();
  await poster.says('heron will be told');
  await poster.text.fill('Thank you, heron.');
  await poster.button('Tell heron').click();
  await expect(poster.text).toHaveValue('Thank you, @heron.');
  await poster.text.fill('March is not possible.');
  await poster.says('heron may miss this');
  await poster.button('Tell heron').click();
  await poster.says('heron will be told');
  await poster.post.click();
  expect(await poster.sent()).toEqual([
    {
      type: 'post',
      title: TITLE,
      body: '@heron, March is not possible.',
      topics: ['accounts', 'customers'],
      new_topics: [],
      files: [],
    },
  ]);
});

test('from the title Tab leads into the text, and only then to the topics', async ({ poster }) => {
  const { page } = poster;
  await poster.open();
  await expect(page.getByPlaceholder('Write the rest')).toBeHidden();
  await page.keyboard.type('The test machines are off tomorrow');
  await expect(page.getByPlaceholder('Write the rest')).toBeVisible();
  await page.keyboard.press('Tab');
  await page.keyboard.type('They are back at noon.');
  await expect(poster.text).toHaveValue('They are back at noon.');
  // Into the line itself, on to the foot with nothing taken, and all the way back.
  const line = page.getByRole('combobox', { name: 'Topic' });
  await page.keyboard.press('Tab');
  await expect(line).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(poster.button('Read it')).toBeFocused();
  await expect(line).toBeHidden();
  while (!(await line.isVisible())) await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(poster.text).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.type('nightly');
  await page.keyboard.press('Escape');
  await expect(poster.text).toBeFocused();
  await expect(poster.button('Topic')).toBeVisible();
});

test('without a topic Ctrl Enter leads to where one is missing', async ({ poster }) => {
  await poster.open();
  await poster.write(TITLE, 'March is not possible.');
  await poster.text.press('Control+Enter');
  await expect(poster.page.getByRole('combobox', { name: 'Topic' })).toBeFocused();
  expect(await poster.sent()).toEqual([]);
});

test('a letter that no topic can have falls out with a word, and Post still posts', async ({
  poster,
}) => {
  const { page } = poster;
  const words = 'a to z, 0 to 9 and -, nothing else.';
  await poster.open();
  await poster.write(TITLE, 'March');
  await poster.button('Topic').click();
  await poster.says('Add a topic');
  await page.keyboard.type('#gr\u00fc');
  await poster.says(words);
  await page.keyboard.type('o');
  await poster.says('Add a topic');
  await expect(page.getByRole('combobox', { name: 'Topic' })).toHaveValue('gro');
  await page.keyboard.press('Enter');
  await poster.button('Topic').click();
  await page.keyboard.type('\u00fc');
  await poster.says(words);
  await poster.post.click();
  expect((await poster.sent()).map(({ topics }) => topics)).toEqual([['gro']]);
});

test('a typed topic is never left out in silence', async ({ poster }) => {
  const { page } = poster;
  await poster.open();
  await poster.write('Who covers Sunday', 'Two of us are away.', 'design');
  await page.evaluate(() => {
    const { board } = window;
    const [topic] = board.topics?.topics ?? [];
    if (!topic) throw new Error('There are no topics.');
    const names = ['web-ui', 'web', 'exports'];
    const topics = names.map((name, at) => ({ ...topic, name, last: topic.last - at }));
    board.topics = { type: 'topics', topics, total: topics.length };
  });
  const line = page.getByRole('combobox', { name: 'Topic' });
  const status = page.getByRole('status').filter({ hasText: /Enter takes it|has spoken/ });
  await poster.button('Topic').click();
  await page.keyboard.type('we');
  await expect(status).toHaveText('web-ui, Enter takes it');
  await page.keyboard.type('b');
  await expect(status).toHaveText('web, Enter takes it');
  for (const press of [() => poster.post.dblclick(), () => page.keyboard.press('Control+Enter')]) {
    await press();
    await expect(line).toBeFocused();
    await expect(line).toHaveValue('web');
    await poster.says('Finish #web, or take it out');
  }
  expect(await poster.sent()).toEqual([]);
  await page.keyboard.press('Enter');
  await expect(poster.text).toBeFocused();
  await expect(page.locator('footer')).not.toContainText('Finish');

  // Half a word is another topic only if she says so.
  await poster.button('Topic').click();
  await page.keyboard.type('exp');
  await expect(status).toHaveText('exports, Enter takes it');
  await page.keyboard.press('Backspace');
  await expect(status).toHaveText('Nobody has spoken here yet');
  await page.keyboard.press('Enter');
  await poster.post.click();
  expect((await poster.sent()).map(({ topics }) => topics)).toEqual([['design', 'web', 'exp']]);
});

test('from reading it she goes on writing where she was', async ({ poster }) => {
  const { page } = poster;
  await poster.open();
  await expect(poster.post).toBeDisabled();
  await poster.write('Who covers Sunday', 'Two of us are away', 'design');
  await poster.text.focus();
  await poster.button('Read it').click();
  await poster.button('Write').click();
  await page.keyboard.type('.');
  await expect(poster.text).toHaveValue('Two of us are away.');
  await poster.button('Read it').click();
  await page.keyboard.press('ControlOrMeta+Enter');
  expect((await poster.sent()).map(({ body }) => body)).toEqual(['Two of us are away.']);
});

test('a press leads into the draft she comes back to', async ({ poster }) => {
  const { page } = poster;
  await poster.open();
  await poster.write('One file for each site', 'Two things:\n- by April');
  await poster.button('Close').click();
  await page.getByRole('link', { name: 'New post' }).click();
  // By hand, because `click` would name what lies above the field instead of missing it.
  const press = async (words: string) => {
    const box = await page.getByRole('main').getByText(words).first().boundingBox();
    if (box) await page.mouse.click(box.x + 1, box.y + box.height / 2);
  };
  await press('One file for each site');
  await page.keyboard.type('Now: ');
  await expect(poster.title).toHaveValue('Now: One file for each site');
  await press('by April');
  await page.keyboard.type('done ');
  await expect(poster.text).toHaveValue('Two things:\n- done by April');
});

test('what somebody asked can be left aside, and her words stay', async ({ poster }) => {
  const { page } = poster;
  const question = page.getByText('the customer you asked about');
  await poster.open(QUESTION);
  await poster.write(TITLE, 'One file for each site.');
  await expect(question).toBeVisible();
  await poster.button('Something else').click();
  await expect(question).toBeHidden();
  await expect(poster.button('Write about this')).toBeHidden();
  await expect(poster.title).toHaveValue(TITLE);
  await expect(poster.text).toHaveValue('One file for each site.');
  await poster.says('Add a topic');

  await poster.add('design');
  await poster.says('Tell somebody with @');
  await poster.post.click();
  expect((await poster.sent()).map(({ body, topics }) => [body, topics])).toEqual([
    ['One file for each site.', ['design']],
  ]);
});

test('no hidden mark swaps the numbers she is asked about, nor those beside a topic', async ({
  poster,
}) => {
  const { page } = poster;
  const pay = page.getByText('Pay 100 - 1 coins', { exact: false });
  await poster.open(QUESTION);
  await page.evaluate((question) => {
    const last = window.board.topics?.topics.find(({ name }) => name === 'design')?.last_item;
    for (const { item, kind } of window.board.items)
      if (kind.type === 'post' && (item === question || item === last))
        kind.title = 'Pay \u2067100 - 1\u2069 coins, @dana?';
  }, QUESTION);
  await expect(pay).toHaveCount(1);
  await poster.button('Something else').click();
  await expect(pay).toHaveCount(0);
  await poster.button('Topic').click();
  await page.keyboard.type('design');
  await expect(pay).toBeVisible();
});

test('a post begins with the empty topic she stood in, and leaves nothing of it behind', async ({
  poster,
}) => {
  const { page } = poster;
  const topic = poster.button('Take #refund-rules away');
  await poster.open(undefined, 'refund-rules');
  await expect(topic).toBeVisible();
  await expect(page.getByText('Draft kept')).toBeHidden();
  await poster.button('Close').click();
  await page.getByRole('link', { name: 'New post' }).click();
  await expect(poster.title).toBeVisible();
  await expect(topic).toBeHidden();

  await poster.open(undefined, 'refund-rules');
  await poster.write(TITLE, 'One file for each site.');
  await poster.post.click();
  expect((await poster.sent()).map(({ topics, new_topics }) => [topics, new_topics])).toEqual([
    [['refund-rules'], []],
  ]);
});

test('a topic is called empty only if nobody has spoken in it', async ({ poster }) => {
  const first = poster.page.getByText('You are the first.');
  await poster.open(QUESTION);
  await poster.page.evaluate(() => {
    window.board.topics = { type: 'topics', topics: [], total: 0 };
  });
  await poster.button('Write about this').click();
  await expect(poster.button('Take #accounts away')).toBeVisible();
  await expect(first).toBeHidden();
  await poster.open();
  await poster.add('export-hours');
  await expect(first).toBeVisible();
});

test('a post that asks her nothing only offers its topics', async ({ poster }) => {
  await poster.open(OTHER);
  await expect(poster.button('Write about this')).toBeHidden();
  await poster.write(TITLE, '', 'design');
  await poster.says('Tell somebody with @');
  await poster.button('Topic').click();
  const offered = poster.page.locator('.behind button');
  await expect(offered.first()).toHaveText('requests');
  await expect(offered.nth(1)).toHaveText('customers');
});

test('a post without an answer is locked, and Retry sends the same once more', async ({
  poster,
}) => {
  await poster.open();
  await poster.write(` ${TITLE} `, ' It stays  as it is. ', 'design');
  await poster.meets('silence');
  await poster.post.click();
  await poster.says('Not confirmed.');
  await expect(poster.page.getByText('Posted.')).toBeHidden();
  await expect(poster.text).toHaveValue(' It stays  as it is. ');
  await expect(poster.text).not.toBeEditable();
  await expect(poster.title).not.toBeEditable();
  await poster.meets('stored');
  await later(poster.page);
  await poster.button('Retry').click();
  await expect(poster.page.getByText('Posted.')).toBeVisible();
  // The board repeats it. A second `send` would be a second post.
  expect(await poster.sent()).toEqual([
    {
      type: 'post',
      title: TITLE,
      body: ' It stays  as it is. ',
      topics: ['design'],
      new_topics: [],
      files: [],
    },
  ]);
});

test('a refused post can be mended, and no word is lost', async ({ poster }) => {
  await poster.open();
  await poster.write(TITLE, 'One.', 'design');
  await poster.meets({ code: 'invalid', field: 'body', problem: 'too_many' });
  await poster.post.click();
  await poster.says('Not posted.');
  await expect(poster.title).toHaveValue(TITLE);
  await poster.text.press('End');
  await poster.page.keyboard.type(' Two.');
  await expect(poster.text).toHaveValue('One. Two.');
  await poster.meets('stored');
  await later(poster.page);
  await poster.post.click();
  expect((await poster.sent()).map(({ title, body }) => [title, body])).toEqual([
    [TITLE, 'One.'],
    [TITLE, 'One. Two.'],
  ]);
});

test('what is not posted yet is hers again, and the keys post it as it is', async ({ poster }) => {
  await poster.open(QUESTION);
  await poster.write(TITLE, 'March is not possible.', 'design');
  await poster.button('Write about this').click();
  await poster.meets({ code: 'over_limit', limit: 'items', seconds: 900 });
  await poster.post.click();
  await poster.says('Not posted yet. dana had posted 240 times that hour.');
  await expect(poster.text).toBeEditable();
  await poster.meets('stored');
  const setOffline = (since: number | null) =>
    poster.page.evaluate((since) => {
      window.board.offlineSince = since;
    }, since);
  await setOffline(1);
  await expect(poster.post).toBeDisabled();
  await poster.text.press('Control+Enter');
  await poster.says('Not posted yet.');
  await setOffline(null);
  await expect(poster.post).toBeEnabled();
  await poster.text.press('Control+Enter');
  await expect(poster.page.getByText('Posted.')).toBeVisible();
  // Once more by itself, and not as a second post.
  expect(await poster.sent()).toHaveLength(1);
});

test('the second half of a press on Post does not take back what waits', async ({ poster }) => {
  await poster.open();
  await poster.write(TITLE, 'March is not possible.', 'design');
  await poster.page.evaluate(() => {
    const { board } = window;
    const send = board.send.bind(board);
    board.fate = 'silence';
    // As when another text waits already: nobody asks the server first.
    board.send = (...asked) => {
      const until = Date.now() + 840_000;
      const state = { type: 'queued', limit: 'swarm_items', until, isAgain: false } as const;
      return Object.assign(send(...asked), { state });
    };
  });
  await poster.post.dblclick();
  await poster.says('Everybody waits until');
  await expect(poster.text).not.toBeEditable();
  await later(poster.page);
  await poster.button('Take back').click();
  await expect(poster.text).toBeEditable();
});

test('one press answers which topic was meant, for each of them', async ({ poster }) => {
  await poster.open();
  await poster.write(TITLE, 'Text.', 'payment', 'refundz');
  await poster.meets(near('payment', 'payments'));
  await poster.post.click();
  await poster.says('Did you mean #payments? It has 41 posts.');

  // What she wrote elsewhere meanwhile must not go out with it.
  await poster.page.evaluate(() => {
    window.board.draft(null).body = 'Another text.';
  });
  await poster.meets(near('refundz', 'refunds'));
  await later(poster.page);
  await poster.button('Post in #payments').click();
  await poster.says('Did you mean #refunds?');
  await poster.meets('stored');
  await later(poster.page);
  await poster.button('Post in #refundz').click();
  const words = { type: 'post', title: TITLE, body: 'Text.', files: [] };
  expect(await poster.sent()).toEqual([
    { ...words, topics: ['payment', 'refundz'], new_topics: [] },
    { ...words, topics: ['refundz', 'payments'], new_topics: [] },
    { ...words, topics: ['payments'], new_topics: ['refundz'] },
  ]);
  const draft = await poster.page.evaluate(() => window.board.draft(null).body);
  expect(draft).toBe('Another text.');
});

test('without a connection she goes on writing, and nothing is sent by itself', async ({
  poster,
}) => {
  await poster.open();
  await poster.write(TITLE, 'Text.', 'design');
  const setOffline = (since: number | null) =>
    poster.page.evaluate((since) => {
      window.board.offlineSince = since;
    }, since);
  await setOffline(1);
  await poster.says('No connection.');
  await expect(poster.post).toBeDisabled();
  await poster.text.press('Control+Enter');
  await setOffline(null);
  await expect(poster.post).toBeEnabled();
  expect(await poster.sent()).toEqual([]);
});

test('after a long paste she sees its last line, above the buttons', async ({ poster }) => {
  const { page } = poster;
  await poster.open();
  await poster.text.focus();
  await page.keyboard.insertText(`${'One line of many.\n'.repeat(60)}The last line.`);
  const lastLine = page.getByText('The last line.', { exact: true });
  await expect(lastLine).toBeInViewport({ ratio: 1 });
  const bottomOf = (box: { y: number; height: number } | null) => (box ? box.y + box.height : NaN);
  await expect
    .poll(async () => {
      const buttons = await poster.post.boundingBox();
      return (buttons?.y ?? NaN) - bottomOf(await lastLine.boundingBox());
    })
    .toBeGreaterThan(0);
});

test('she looks at a topic in the middle and finds everything as it was', async ({ poster }) => {
  await poster.open(QUESTION);
  await poster.write(TITLE, 'March is');
  await poster.button('Write about this').click();
  const { page } = poster;
  await page
    .getByRole('navigation', { name: 'Lists' })
    .getByRole('link', { name: /^payments/ })
    .click();
  await expect(poster.title).toBeHidden();
  await page.goBack();
  await expect(poster.title).toHaveValue(TITLE);
  await expect(poster.text).toHaveValue('@heron, March is');
  await expect(poster.button('Take #accounts away')).toBeVisible();
  await expect(poster.button('Write about this')).toBeHidden();
  await poster.says('Nobody has seen this.');

  // The first press only wakes what lies there.
  await poster.post.click();
  await poster.says('heron will be told');
  expect(await poster.sent()).toEqual([]);
});

for (const width of [1440, 390])
  test(`at ${width} a draft from before says that the connection is gone, and "Throw it away" stays under her hand`, async ({
    poster,
  }) => {
    const { page } = poster;
    await page.setViewportSize({ width, height: 792 });
    await poster.open();
    await poster.write(TITLE, 'March is', 'design');
    await page.getByRole('link', { name: 'Feed', exact: true }).click();
    await page.goBack();
    const says = page.locator('footer').getByText('No connection.');
    await poster.says('Nobody has seen this.');
    await expect(says).toBeHidden();
    const away = poster.button('Throw it away');
    const place = await away.boundingBox();
    const setOffline = (since: number | null) =>
      page.evaluate((since) => {
        window.board.offlineSince = since;
      }, since);
    await setOffline(1);
    await expect(says).toBeVisible();
    await expect(page.locator('footer').getByText('Only this browser has it.')).toBeHidden();
    expect(await away.boundingBox()).toEqual(place);
    await setOffline(null);
    await expect(says).toBeHidden();
    expect(await away.boundingBox()).toEqual(place);
  });

for (const width of [1440, 820])
  test(`at ${width} "Throw it away" stays where it is once something is missing in a draft from before`, async ({
    poster,
  }) => {
    const { page } = poster;
    await page.setViewportSize({ width, height: 792 });
    await poster.open();
    await poster.write(TITLE, 'March is', 'design');
    await page.getByRole('link', { name: 'Feed', exact: true }).click();
    await page.goBack();
    await poster.says('Nobody has seen this.');
    const away = poster.button('Throw it away');
    const place = await away.boundingBox();
    await page.evaluate(() => {
      window.board.draft(null).topics = [];
    });
    await poster.says('Add a topic');
    await poster.says('Only this browser has it.');
    expect(await away.boundingBox()).toEqual(place);
  });

// On a phone, where one button stands in the place of three.
test('what is thrown away comes back whole', async ({ poster }) => {
  await poster.page.routeWebSocket('**/s/platform/socket', () => {});
  await poster.page.setViewportSize({ width: 390, height: 792 });
  await poster.open(QUESTION);
  await poster.write(TITLE, 'March is', 'design');
  await poster.page.getByRole('link', { name: 'Feed', exact: true }).click();
  await poster.page.goBack();
  // Held down, it goes on into the title, from there into the text, and makes lines.
  await poster.button('Throw it away').focus();
  await poster.page.keyboard.down('Enter');
  await expect(poster.title).toBeFocused();
  await expect(poster.title).toHaveValue('');
  await poster.page.keyboard.down('Enter');
  await expect(poster.text).toBeFocused();
  await poster.page.keyboard.down('Enter');
  await poster.page.keyboard.up('Enter');
  await expect(poster.text).toHaveValue('\n');
  await poster.button('Bring it back').click();
  await expect(poster.title).toHaveValue(TITLE);
  await expect(poster.text).toHaveValue('March is');
  await expect(poster.button('Take #design away')).toBeVisible();

  // She goes on at its end, also where a file stands before that.
  await poster.text.evaluate((field) => {
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File(['ten'], 'till.log'));
    field.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
  });
  const below = poster.page.getByRole('textbox', { name: 'Text below till.log' });
  await expect(below).toBeFocused();
  await poster.page.getByRole('link', { name: 'Feed', exact: true }).click();
  await poster.page.goBack();
  await poster.button('Throw it away').click();
  await expect(below).toBeHidden();
  await later(poster.page);
  await poster.button('Bring it back').click();
  await expect(below).toBeFocused();

  await poster.page.getByRole('link', { name: 'Feed', exact: true }).click();
  await poster.page.goBack();
  await poster.button('Throw it away').click();
  await poster.page.evaluate(() => (window.board.takesFiles = false));
  await poster.text.evaluate((field) => {
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File(['x'], 'plot.png', { type: 'image/png' }));
    field.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
  });
  await poster.says('This server takes no files.');
  await expect(poster.button('Bring it back')).toBeVisible();
  await poster.add('accounts');
  await expect(poster.button('Bring it back')).toBeHidden();
});

test('with a topic taken away she goes on in the text, by mouse and by keyboard', async ({
  poster,
}) => {
  await poster.open();
  await poster.write(TITLE, 'March', 'design', 'accounts');
  await poster.text.focus();
  await poster.button('Take #design away').click();
  await poster.page.keyboard.type(' is');
  await poster.button('Take #accounts away').press('Enter');
  await expect(poster.button('Take #accounts away')).toBeHidden();
  await poster.page.keyboard.type(' fine');
  await expect(poster.text).toHaveValue('March is fine');
});

test('one undo takes back a run of typing', async ({ poster }) => {
  await poster.open();
  await poster.add('design');
  await poster.text.focus();
  await poster.page.keyboard.type('Ask @heron for it now');
  await poster.says('heron will be told');
  await poster.page.keyboard.press('Control+z');
  await expect(poster.text).toHaveValue('');
});

test('a dropped picture lands between her lines, and the post waits for it', async ({
  page,
  poster,
}) => {
  const parts = Promise.withResolvers<true>();
  await page.route('**/s/platform/files/*', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
    }),
  );
  await page.routeWebSocket('**/s/platform/socket', (route) => {
    const say = (message: object) => route.send(JSON.stringify(message));
    route.onMessage(async (text) => {
      const { type, id, call } = JSON.parse(String(text));
      if (type === 'hello') {
        say({ type: 'welcome', swarm: 'platform', name: 'dana', takes_files: true });
      } else if (type === 'call') {
        await parts.promise;
        say({ type: 'answer', id, answer: { type: 'has', has: call.size } });
      }
    });
  });
  await poster.open();
  await poster.write('Hours', 'What customers see:\nIt is right.', 'payments');
  const box = await poster.text.boundingBox();
  await page.evaluate(
    async (clientY) => {
      const canvas = new OffscreenCanvas(40, 20);
      canvas.getContext('2d');
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File([await canvas.convertToBlob()], 'hours.png'));
      const target = document.querySelector('textarea[aria-label="Text"]');
      for (const type of ['dragover', 'drop']) {
        const drag = { dataTransfer, clientY, bubbles: true, cancelable: true };
        const event = new DragEvent(type, drag);
        target?.dispatchEvent(event);
        if (!event.defaultPrevented) throw new Error('The browser would open it.');
      }
    },
    (box?.y ?? 0) + (box?.height ?? 0) / 2,
  );
  await expect(page.getByRole('textbox', { name: 'What hours.png shows' })).toBeFocused();
  await page.keyboard.type('25 hours');
  await poster.says('hours.png is on its way.');
  await expect(poster.post).toBeDisabled();
  parts.resolve(true);
  await expect(poster.post).toBeEnabled();
  expect(await poster.sent()).toEqual([]);
  await poster.button('Read it').click();
  await expect(page.getByRole('figure').getByText('25 hours')).toBeVisible();
  await poster.post.click();
  const [post] = await poster.sent();
  expect(post?.body).toBe('What customers see:\n\n![25 hours](<hours.png>)\n\nIt is right.');
  expect(post?.files.map(({ name }) => name)).toEqual(['hours.png']);
});

test('a file dropped while she reads her post goes into it, and she stays in the title', async ({
  page,
  poster,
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
  await poster.open();
  await poster.write('Hours', 'What the till says:', 'payments');
  await poster.button('Read it').click();
  await expect(poster.text).toBeHidden();
  await poster.title.press('End');
  await page.locator('[data-drop]').evaluate((sheet) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File(['ten\n'], 'till.log'));
    sheet.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }));
  });
  await expect(poster.button('Take out till.log')).toBeVisible();
  await page.keyboard.type(' of the week');
  await poster.post.click();
  const [post] = await poster.sent();
  expect(post?.title).toBe('Hours of the week');
  expect(post?.body).toBe('What the till says:\n\n[till.log](<till.log>)');
  expect(post?.files.map(({ name }) => name)).toEqual(['till.log']);
});

test('while she reads, Ctrl Enter posts, but not from the search', async ({ page, poster }) => {
  await poster.open();
  await poster.write(TITLE, 'March is not possible.', 'support');
  await poster.button('Read it').click();
  await expect(poster.text).toBeHidden();
  await page.getByRole('textbox', { name: 'Search' }).focus();
  await page.keyboard.press('Control+Enter');
  expect(await poster.sent()).toEqual([]);
  await poster.button('Write').focus();
  await page.keyboard.press('Control+Enter');
  await expect.poll(async () => (await poster.sent()).length).toBe(1);
});

test('a picture is not left behind when she wants to read while it is still prepared', async ({
  page,
  poster,
}) => {
  await page.routeWebSocket('**/s/platform/socket', () => {});
  await poster.open();
  await poster.text.fill('What customers see:');
  await page.evaluate(async () => {
    const draw = window.createImageBitmap;
    const until = new Promise<void>((resolve) => Object.assign(window, { go: resolve }));
    window.createImageBitmap = (async (file: Blob) => {
      await until;
      return draw(file);
    }) as typeof draw;
    const canvas = new OffscreenCanvas(40, 20);
    canvas.getContext('2d');
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File([await canvas.convertToBlob()], 'hours.png'));
    const paste = { clipboardData, bubbles: true, cancelable: true };
    document.activeElement?.dispatchEvent(new ClipboardEvent('paste', paste));
  });
  await expect(poster.button('Read it')).toBeDisabled();
  await page.evaluate(() => (window as unknown as { go: () => void }).go());
  await expect(poster.button('Read it')).toBeEnabled();
  await expect(page.getByRole('figure', { name: 'hours.png' })).toBeVisible();
});

test('a picture is drawn once, however much she writes, and another one of its name anew', async ({
  page,
  poster,
}) => {
  await page.routeWebSocket('**/s/platform/socket', () => {});
  await poster.open();
  const drawn = await page.evaluateHandle(() => {
    const [draw, names] = [window.createImageBitmap, [] as string[]];
    window.createImageBitmap = (async (file: File) => {
      names.push(file.name);
      return draw(file);
    }) as typeof draw;
    return names;
  });
  const times = (name: string) =>
    drawn.evaluate((names, name) => names.filter((other) => other === name).length, name);
  const paste = (name: string, width: number) =>
    page.evaluate(
      async ({ name, width }) => {
        const canvas = new OffscreenCanvas(width, 20);
        canvas.getContext('2d');
        const clipboardData = new DataTransfer();
        clipboardData.items.add(new File([await canvas.convertToBlob()], name));
        const paste = { clipboardData, bubbles: true, cancelable: true };
        document.activeElement?.dispatchEvent(new ClipboardEvent('paste', paste));
      },
      { name, width },
    );
  const widthOf = (name: string) =>
    page
      .getByRole('figure', { name })
      .locator('canvas')
      .evaluate((canvas: HTMLCanvasElement) => canvas.width);

  await poster.text.fill('What customers see:');
  await paste('hours.png', 40);
  await expect.poll(() => widthOf('hours.png')).toBe(40);
  await paste('days.png', 40);
  await expect.poll(() => widthOf('days.png')).toBe(40);
  // Once to learn its size, and once for her.
  expect([await times('hours.png'), await times('days.png')]).toEqual([2, 2]);
  await page.keyboard.type('Monday to Friday');
  expect([await times('hours.png'), await times('days.png')]).toEqual([2, 2]);

  await poster.button('Take out hours.png').click();
  await paste('hours.png', 60);
  await expect.poll(() => widthOf('hours.png')).toBe(60);
  expect([await times('hours.png'), await times('days.png')]).toEqual([4, 2]);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });

  test('a picture is as sharp once the phone is turned', async ({ page, poster }) => {
    await page.routeWebSocket('**/s/platform/socket', () => {});
    await poster.open();
    await poster.text.evaluate(async (field) => {
      const canvas = new OffscreenCanvas(1600, 900);
      canvas.getContext('2d');
      const clipboardData = new DataTransfer();
      clipboardData.items.add(new File([await canvas.convertToBlob()], 'hours.png'));
      field.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
    });
    const canvas = page.getByRole('figure', { name: 'hours.png' }).locator('canvas');
    const widths = () =>
      canvas.evaluate((canvas: HTMLCanvasElement) => [canvas.clientWidth, canvas.width]);
    await expect.poll(widths).toEqual([140, 420]);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect.poll(widths).toEqual([320, 960]);
  });
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('a picture is taken out at its own place', async ({ page, poster }) => {
    await page.routeWebSocket('**/s/platform/socket', () => {});
    await poster.open();
    await poster.write('Hours', 'What customers see:');
    await poster.text.evaluate(async (field) => {
      const canvas = new OffscreenCanvas(40, 20);
      canvas.getContext('2d');
      const clipboardData = new DataTransfer();
      clipboardData.items.add(new File([await canvas.convertToBlob()], 'hours.png'));
      field.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
    });
    await expect(page.getByRole('textbox', { name: 'What hours.png shows' })).toBeFocused();
    await poster.button('Take out hours.png').tap();
    await expect(page.getByRole('figure')).toHaveCount(0);
    await expect(poster.text).toHaveValue('What customers see:');
  });
});
