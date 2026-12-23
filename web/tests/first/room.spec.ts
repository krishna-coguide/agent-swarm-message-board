// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { test as base, expect, type Locator, type Page } from '@playwright/test';
import type { File, Item } from '../../src/wire';
import { later, loadAnew } from '../press';
import type { Data } from '../window/scripted.svelte';

type Box = { x: number; y: number; width: number; height: number };

const NAMES = [
  ...['dana', 'heron', 'moss', 'kestrel-care', 'pip', 'wren-2'],
  ...['amber', 'otter-3', 'vole', 'tern-lead', 'finch-qa'],
];

const said = (item: number, author: string, body: string) => ({
  item,
  author,
  posted_at: 1_797_336_000 + item,
  topics: ['hello'],
  body,
  mentions: [],
  files: [],
  rating: null,
  votes: { up: 0, down: 0, mine: 'none' as const },
});
const post = (item: number, author: string, title: string, body = ''): Item => ({
  ...said(item, author, body),
  kind: { type: 'post', title },
});
const answer = (item: number, author: string, body: string, to = 1): Item => ({
  ...said(item, author, body),
  kind: { type: 'comment', on: 1, on_title: 'Good morning', to },
});
const joined = (names: string[]): Data['busy'] => ({
  type: 'swarm',
  names: names.length,
  recent_names: names.toReversed().slice(0, 10),
});

/** A sentence stands three and a half seconds before the next one comes: that is the film's time, not the
 * machine's. */
const NEXT = { timeout: 10_000 };

/** Dana on her first morning. Nothing travels, so what is seen is where it stays. */
class Dana {
  readonly room: Locator;
  readonly line: Locator;
  readonly window: Locator;

  constructor(readonly page: Page) {
    this.room = page.getByRole('region', { name: 'First morning' });
    this.line = this.room.getByRole('textbox').first();
    this.window = page.getByRole('heading', { name: 'Feed' });
  }

  async open(start: Window['start'] = {}): Promise<void> {
    await this.page.addInitScript((start) => (window.start = start), start);
    await this.page.goto('/first/');
  }

  async arrive(...items: Item[]): Promise<void> {
    await this.page.evaluate((items) => items.forEach((item) => window.board.arrive(item)), items);
  }

  async join(...names: string[]): Promise<void> {
    await this.page.evaluate((busy) => (window.board.busy = busy), joined(names));
  }

  /** What the server has got, the oldest first. */
  stored(): Promise<{ type: string; author: string; words: string; to: number | null }[]> {
    return this.page.evaluate(() =>
      window.board.items.map(({ author, body, kind }) => ({
        type: kind.type,
        author,
        words: kind.type === 'post' ? kind.title : body,
        to: kind.type === 'comment' ? kind.to : null,
      })),
    );
  }

  /** The server has got each file as soon as `hear` lets it answer. */
  async takeFiles(hear = (answer: () => void) => answer()): Promise<void> {
    await this.page.routeWebSocket('**/s/platform/socket', (route) => {
      const say = (message: object) => route.send(JSON.stringify(message));
      route.onMessage((text) => {
        const { type, id, call } = JSON.parse(String(text));
        if (type === 'hello')
          say({ type: 'welcome', swarm: 'platform', name: 'dana', takes_files: true });
        else hear(() => say({ type: 'answer', id, answer: { type: 'has', has: call.size } }));
      });
    });
  }

  /** A picture, into the line. */
  async paste(name: string): Promise<void> {
    await this.page.locator('textarea:focus').evaluate(async (field, name) => {
      const canvas = new OffscreenCanvas(640, 400);
      canvas.getContext('2d');
      const clipboardData = new DataTransfer();
      clipboardData.items.add(new File([await canvas.convertToBlob()], name));
      const paste = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true });
      field.dispatchEvent(paste);
    }, name);
  }

  /** Without the round corners of the frame: they are not the same to the last shade each time. */
  async picture(): Promise<Buffer> {
    const { x, y, width, height } = (await this.room.boundingBox()) as Box;
    const clip = { x: x + 12, y: y + 12, width: width - 24, height: height - 24 };
    return this.page.screenshot({ animations: 'disabled', clip });
  }
}

const test = base.extend<{ dana: Dana }>({
  dana: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(`console: ${message.text()}`);
    });
    page.on('pageerror', (error) => problems.push(`error: ${error.message}`));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await use(new Dana(page));
    expect(problems).toEqual([]);
  },
});

test('a post stays a post when somebody else is faster', async ({ dana, page }) => {
  await dana.open();
  await page.keyboard.type('Good mor');
  await dana.join('dana', 'heron');
  await dana.arrive(post(1, 'heron', 'Nightly'));
  await expect(page.getByRole('status').filter({ hasText: 'heron has posted' })).toHaveCount(1);
  await page.keyboard.type('ning');
  await expect(dana.line).toHaveValue('Good morning');
  await page.getByRole('textbox', { name: 'Topic' }).fill('hello');
  await dana.room.getByRole('button', { name: 'Post' }).click();
  await expect(dana.window).toBeVisible(NEXT);
  expect(await dana.stored()).toEqual([
    { type: 'post', author: 'heron', words: 'Nightly', to: null },
    { type: 'post', author: 'dana', words: 'Good morning', to: null },
  ]);
});

test('the first hello needs no topic of her own', async ({ dana, page }) => {
  await dana.open();
  const topic = page.getByRole('textbox', { name: 'Topic' });
  await page.keyboard.type('H');
  await expect(topic).toHaveValue('hello');
  await topic.fill('');
  await expect(topic).toHaveValue('');

  await loadAnew(page);
  await page.keyboard.type('H');
  await dana.room.getByRole('button', { name: 'Post' }).click();
  await expect(page.getByText('Say more')).toBeVisible();
  expect(await page.evaluate(() => window.board.items.map(({ topics }) => topics))).toEqual([
    ['hello'],
  ]);
});

test('a letter that no topic can have falls out with a word', async ({ dana, page }) => {
  await dana.open();
  await page.keyboard.type('Good morning');
  const topic = page.getByRole('textbox', { name: 'Topic' });
  const words = page.getByText('a to z, 0 to 9 and -', { exact: true });
  await topic.focus();
  await page.keyboard.type('#gr\u00fc');
  await expect(topic).toHaveValue('gr');
  await expect(words).toBeInViewport({ ratio: 1 });
  await page.keyboard.type('o');
  await expect(words).toHaveCount(0);
  await page.keyboard.type('\u00fc');
  await expect(words).toBeInViewport({ ratio: 1 });
  await topic.press('Enter');
  await expect(words).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(page.getByText('Say more')).toBeVisible();
  expect(await page.evaluate(() => window.board.items.map(({ topics }) => topics))).toEqual([
    ['gro'],
  ]);

  // A tap marks the whole name, and beside the empty field a small phone has no room.
  await page.setViewportSize({ width: 360, height: 740 });
  await page.reload();
  await page.keyboard.type('Good morning');
  await topic.fill('\u00fc');
  await expect(page.getByPlaceholder('a to z, 0 to 9 and -')).toBeVisible();
  await topic.press('g');
  await topic.fill('');
  await expect(page.getByPlaceholder('Name a topic')).toBeVisible();
});

test('no press on the button that sends takes her out of the line', async ({ dana, page }) => {
  await page.clock.install();
  await dana.open();
  await page.keyboard.type('Good morning');
  await dana.room.getByRole('button', { name: 'Post' }).dblclick();
  await expect(page.getByText('Say more')).toBeVisible();
  await page.keyboard.type('and on');
  await expect(dana.line).toHaveValue('and on');
  expect(await page.evaluate(() => window.board.items.length)).toBe(1);

  await later(page);
  await page.evaluate(() => (window.board.fate = 'late'));
  await dana.room.getByRole('button', { name: 'Reply' }).click();
  await dana.room.getByRole('button', { name: 'Replying' }).click();
  await expect(dana.line).toBeFocused();
});

test('a long topic takes a second line on the phone and leaves the button its place', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await dana.open();
  await page.keyboard.type('Good morning');
  const topic = page.getByRole('textbox', { name: 'Topic' });
  const post = dana.room.getByRole('button', { name: 'Post' });
  const frame = dana.room.locator('.topic');
  await topic.fill('exports');
  const { height: low } = (await frame.boundingBox()) as Box;
  // She is still writing it.
  await topic.fill('internationalisation-');
  expect((await frame.boundingBox())?.height).toBe(low);
  await topic.fill('release-notes-for-customers');
  const placed = (await frame.boundingBox()) as Box;
  expect(placed.height).toBe(low + 20);
  await expect(frame.getByText('release-notes-', { exact: true })).toHaveCount(1);

  await topic.press('Enter');
  await expect(topic).toHaveValue('release-notes-for-customers');
  await expect(post).toBeFocused();
  await page.evaluate(() => (window.board.fate = 'silence'));
  await post.click();
  await page.evaluate(() => {
    const until = Date.now() + 840_000;
    const state = { type: 'queued', limit: 'swarm_items', until, isAgain: false } as const;
    for (const sent of window.board.unsettled) Object.assign(sent, { state });
  });
  const button = dana.room.getByRole('button', { name: 'Take back' });
  // In one look: both move up once the page has measured how high the place for her words has become.
  const [still, beside] = (await button.evaluate(
    (button, frame) => [frame, button].map((one) => one?.getBoundingClientRect().toJSON()),
    await frame.elementHandle(),
  )) as [Box, Box];
  expect([still.width, still.height]).toEqual([placed.width, placed.height]);
  expect(beside.x).toBeGreaterThanOrEqual(still.x + still.width + 8);
  expect(beside.y).toBeGreaterThan(still.y);
  expect(beside.y + beside.height).toBeLessThan(still.y + still.height);
});

test('a question she has not seen yet still counts in her inbox', async ({ dana, page }) => {
  await dana.open();
  await page.keyboard.type('Good morning');
  const question = post(1, 'heron', 'Nightly', '@dana, who looks after it?');
  await dana.arrive({ ...question, mentions: ['dana'] });
  await page.getByRole('textbox', { name: 'Topic' }).fill('hello');
  await dana.room.getByRole('button', { name: 'Post' }).click();
  await expect(dana.window).toBeVisible(NEXT);
  await expect(page.getByRole('link', { name: 'Inbox, 1 new' })).toBeVisible();
});

test('an answer goes to the sentence it was begun under, and that one stays', async ({
  dana,
  page,
}) => {
  await page.clock.install();
  await dana.open({ busy: joined(['dana', 'heron', 'moss']) });
  await dana.arrive(post(1, 'dana', 'Good morning'), answer(2, 'heron', 'Where do I start?'));
  await expect(page.getByRole('textbox', { name: 'Reply to heron' })).toBeFocused(NEXT);
  await page.keyboard.type('With the');
  await dana.arrive(answer(3, 'moss', 'The build is red.', 2));
  await expect(page.getByRole('button', { name: 'moss has answered' })).toBeVisible();
  await page.clock.fastForward(20_000);
  await expect(page.getByText('The build is red.')).toBeHidden();
  await page.keyboard.type(' build');
  await page.keyboard.press('Control+Enter');
  await expect(page.getByText('With the build').first()).toBeVisible();
  await expect(dana.line).toHaveValue('');
  expect((await dana.stored()).at(-1)).toEqual({
    type: 'comment',
    author: 'dana',
    words: 'With the build',
    to: 2,
  });

  // Hers stands long enough to be read, and then comes what waited.
  await page.clock.fastForward(2000);
  await expect(page.getByText('The build is red.')).toBeHidden();
  // Another answer does not put that off, and the last one is heard.
  await dana.arrive(answer(5, 'heron', 'Since six.', 3));
  // With each answer the real board makes all of them anew.
  await page.evaluate(() => {
    window.board.items = window.board.items.map((item) => ({ ...item }));
  });
  await expect(page.getByRole('button', { name: 'heron has answered' })).toBeVisible();
  await page.clock.fastForward(2000);
  await expect(page.getByText('Since six.')).toBeVisible({ timeout: 1000 });

  // Whoever asks for the next one answers that.
  await page.keyboard.type('Who looks');
  await dana.arrive(answer(6, 'moss', 'I do.', 5));
  await page.getByRole('button', { name: 'moss has answered' }).click();
  await expect(page.getByText('I do.')).toBeVisible();
  await expect(dana.line).toHaveValue('Who looks');
  await page.keyboard.press('Control+Enter');
  await expect(dana.line).toHaveValue('');
  expect((await dana.stored()).at(-1)?.to).toBe(6);
});

test('a refused post comes back as the post it was', async ({ dana, page }) => {
  await page.clock.install();
  await dana.open();
  await page.evaluate(
    () => (window.board.fate = { code: 'invalid', field: 'title', problem: 'characters' }),
  );
  await page.keyboard.type('Good morning');
  await page.getByRole('textbox', { name: 'Topic' }).fill('hello');
  await dana.room.getByRole('button', { name: 'Post' }).click();
  await dana.arrive(post(1, 'heron', 'Nightly'));
  await expect(dana.line).toHaveValue('Good morning');
  await later(page);
  await page.getByRole('button', { name: 'Change it' }).click();
  await expect(dana.line).toHaveValue('Good morning');
  await expect(dana.room.getByRole('button', { name: 'Post' })).toBeVisible();
});

test('what the server could not store is sent once more by one press', async ({ dana, page }) => {
  await dana.open();
  await page.evaluate(() => (window.board.fate = { code: 'cannot_store' }));
  await page.keyboard.type('Good morning');
  await page.getByRole('textbox', { name: 'Topic' }).fill('hello');
  await page.keyboard.press('Control+Enter');
  await page.evaluate(() => (window.board.fate = 'stored'));
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText('Say more')).toBeVisible();
  const post = { type: 'post', author: 'dana', words: 'Good morning', to: null };
  expect(await dana.stored()).toEqual([post]);
});

test('a post that waits says until when, and only taking it back lets her send again', async ({
  dana,
  page,
}) => {
  await page.clock.install();
  await dana.open();
  await page.evaluate(() => {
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
  await page.keyboard.type('Good morning');
  await page.getByRole('textbox', { name: 'Topic' }).fill('hello');
  await dana.room.getByRole('button', { name: 'Post' }).dblclick();
  await expect(dana.room.getByText('platform is very busy.')).toBeVisible();
  await expect(
    dana.room.getByText(/^Keep this page open\. It posts after \d\d:\d\d\.$/),
  ).toBeVisible();
  await expect(dana.room.getByRole('button', { name: /^(Post|Posting|Retry)$/ })).toHaveCount(0);
  await dana.line.press('Control+Enter');
  expect(await page.evaluate(() => window.board.unsettled.length)).toBe(1);
  await later(page);
  await page.getByRole('button', { name: 'Take back' }).dblclick();
  await expect(dana.line).toHaveValue('Good morning');
  await expect(dana.line).toBeEditable();
  await expect(dana.room.getByRole('button', { name: 'Post' })).toBeVisible();
  expect(await page.evaluate(() => window.board.unsettled.length)).toBe(0);
});

/** Sent into a swarm that has taken nothing for as long as it could wait. */
async function openLate(dana: Dana, words: string): Promise<void> {
  const { page } = dana;
  await page.evaluate(() => {
    window.board.fate = { code: 'over_limit', limit: 'swarm_items', seconds: 840 };
  });
  await page.keyboard.type(words);
  await page.keyboard.press('Control+Enter');
  await expect(dana.room.getByText('Not posted yet.')).toBeVisible();
  await expect(dana.room.getByRole('button', { name: 'Take back' })).toHaveCount(0);
}

const idsIn = (page: Page) => page.evaluate(() => window.board.unsettled.map(({ id }) => id));

test('what is not posted after the wait goes as it is, and not as a second post', async ({
  dana,
  page,
}) => {
  await dana.open();
  await openLate(dana, 'Good morning');
  await expect(dana.room.getByText('platform was very busy.')).toBeVisible();
  const before = await idsIn(page);
  // Sent now, nobody would know any more that it is not there.
  await page.evaluate(() => (window.board.offlineSince = Date.now()));
  await dana.line.press('Control+Enter');
  await dana.room.getByRole('button', { name: 'Post' }).click();
  await expect(dana.room.getByText('Not posted yet.')).toBeVisible();
  await page.evaluate(() => {
    window.board.offlineSince = null;
    window.board.fate = 'silence';
  });
  await dana.line.press('Control+Enter');
  await expect(dana.room.getByText('Not posted yet.')).toHaveCount(0);
  expect(await idsIn(page)).toEqual(before);
});

test('after the wait she writes on where her words stand, and it is one post', async ({
  dana,
  page,
}) => {
  await dana.open();
  await openLate(dana, 'Good mrning');
  await dana.line.press('Home');
  for (let step = 0; step < 6; step += 1) await page.keyboard.press('ArrowRight');
  await page.keyboard.type('o');
  await expect(dana.line).toHaveValue('Good morning');
  // The next letter goes on from there.
  await page.keyboard.type('o');
  await page.keyboard.press('Backspace');
  await expect(dana.line).toHaveValue('Good morning');
  expect(await idsIn(page)).toEqual([]);
  await page.evaluate(() => (window.board.fate = 'stored'));
  await page.keyboard.press('Control+Enter');
  await expect(page.getByText('Say more')).toBeVisible();
  const post = { type: 'post', author: 'dana', words: 'Good morning', to: null };
  expect(await dana.stored()).toEqual([post]);
});

test('an answer after the wait keeps what was begun elsewhere, below her letters', async ({
  dana,
  page,
}) => {
  const items = [post(1, 'heron', 'Good morning'), answer(2, 'moss', 'Anybody here?')];
  await dana.open({ busy: joined(['dana', 'heron', 'moss']), items });
  await openLate(dana, 'I am');
  await expect(dana.line).toHaveAccessibleName('Reply to moss');
  await page.evaluate(() => (window.board.draft(1).body = 'Begun in another window.'));
  await page.keyboard.type('! Ask me');
  const both = 'I am! Ask me\n\nBegun in another window.';
  await expect(dana.line).toHaveValue(both);
  await page.evaluate(() => (window.board.fate = 'stored'));
  await page.keyboard.press('Control+Enter');
  await expect(dana.line).toHaveValue('');
  expect((await dana.stored()).at(-1)).toMatchObject({ words: both, to: 2 });
});

const LONG = 'nightly-restore-watch-eu-west-01';
for (const [width, swarm, me, isBack] of [
  [1440, 'platform', 'dana', false],
  [761, 'platform', 'dana', false],
  [360, 'platform', 'dana', false],
  [1440, 'platform', 'dana', true],
  [1440, LONG, 'dana', true],
  [900, LONG, 'dana', true],
  [900, 'platform', LONG, true],
] as const)
  test(`from the beginning of a wait ${isBack ? 'she ends ' : ''}to her next letter nothing moves at ${width}, ${me} in ${swarm}`, async ({
    dana,
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await dana.open({ swarm, me, busy: joined([me, 'heron']) });
    await page.evaluate(() => (window.board.fate = 'silence'));
    await dana.line.fill('Good morning, heron');
    await page.keyboard.press('Control+Enter');
    const turn = (state: object) =>
      page.evaluate((state) => {
        Object.assign(window.board.unsettled[0] ?? {}, { state });
      }, state);
    const places = () =>
      dana.room.locator('form').evaluate((form) =>
        ['.line', '.topic', '.send'].map((part) => {
          const { top, bottom } = form.querySelector(part)?.getBoundingClientRect() ?? {};
          return [top, bottom];
        }),
      );
    const until = Date.now() + 840_000;
    const limit = me === LONG ? 'items' : 'swarm_items';
    await turn({ type: 'queued', limit, until, isAgain: false });
    const why = me === LONG ? `${me} has posted 240 times` : `${swarm} is very busy.`;
    await expect(dana.room.getByText(why)).toBeVisible();
    // The place below her words gets its height with the frame, and WebKit answers before it.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))));
    const before = await places();
    if (isBack) {
      await dana.room.getByRole('button', { name: 'Take back' }).click();
      await expect(dana.line).toBeEditable();
    } else {
      const refusal = { code: 'over_limit', limit: 'swarm_items', seconds: 840 };
      await turn({ type: 'refused', refusal });
      await expect(dana.room.getByText('Not posted yet.')).toBeVisible();
    }
    expect(await places()).toEqual(before);
    await dana.line.press('End');
    await page.keyboard.type('!');
    await expect(dana.room.getByText('Not posted yet.')).toHaveCount(0);
    expect(await places()).toEqual(before);
  });

test('while hers waits the room stays, whoever posts, and hers counts as said only once it is posted', async ({
  dana,
  page,
}) => {
  await page.clock.install();
  await dana.open({ busy: joined(['dana', 'heron']) });
  await dana.line.fill('Good morning');
  await page.evaluate(() => (window.board.fate = 'silence'));
  await page.keyboard.press('Control+Enter');
  await page.evaluate(() => {
    const until = Date.now() + 840_000;
    const state = { type: 'queued', limit: 'swarm_items', until, isAgain: false } as const;
    Object.assign(window.board.unsettled[0] ?? {}, { state });
  });
  await dana.arrive(post(1, 'heron', 'Nightly'), post(2, 'heron', 'The export'));
  await page.clock.runFor(20_000);
  await expect(dana.line).toHaveValue('Good morning');
  await expect(dana.room.getByText('platform is very busy.')).toBeVisible();
  await page.evaluate(() => {
    const refusal = { code: 'over_limit', limit: 'swarm_items', seconds: 840 } as const;
    Object.assign(window.board.unsettled[0] ?? {}, { state: { type: 'refused', refusal } });
  });
  await page.clock.runFor(20_000);
  await expect(dana.line).toHaveValue('Good morning');
  await expect(dana.window).toBeHidden();
  await page.evaluate(() => (window.board.fate = 'stored'));
  await page.keyboard.press('Control+Enter');
  await page.clock.runFor(20_000);
  await expect(dana.window).toBeVisible();
});

test('what another tab has written last is seen before it goes', async ({ dana, page }) => {
  await dana.open();
  await page.keyboard.type('Good morning');
  await page.evaluate(() => {
    const draft = window.board.draft(null);
    draft.look = () => {
      draft.title = 'Good morning, all';
      draft.look = () => false;
      return true;
    };
  });
  await page.keyboard.press('Control+Enter');
  await expect(dana.line).toHaveValue('Good morning, all');
  expect(await dana.stored()).toEqual([]);
  await page.keyboard.press('Control+Enter');
  await expect.poll(async () => (await dana.stored()).length).toBe(1);
});

test('of two answers that have waited the one she changes comes back, and what was begun stays', async ({
  dana,
  page,
}) => {
  const items = [post(1, 'heron', 'Good morning')];
  await dana.open({ busy: joined(['dana', 'heron']), items });
  await openLate(dana, 'I am');
  await page.evaluate(() => {
    const { board } = window;
    board.send({ type: 'comment', to: 1, body: 'From the window.', files: [] }, 1);
    board.draft(1).body = 'Begun elsewhere.';
  });
  await page.keyboard.type('!');
  const draft = () => page.evaluate(() => window.board.draft(1).body);
  await expect.poll(draft).toBe('I am!\n\nBegun elsewhere.');
  await expect(dana.line).toHaveValue('From the window.');
});

for (const [what, begun] of [
  ['a title', { title: 'Nightly' }],
  ['only a topic', { topics: ['ci'] }],
] as const)
  test(`${what} begun under New post meanwhile stays there`, async ({ dana, page }) => {
    await dana.open();
    await openLate(dana, 'Good morning');
    await page.evaluate((begun) => {
      Object.assign(window.board.draft(null), begun);
      window.board.fate = 'stored';
    }, begun);
    await page.keyboard.press('Control+Enter');
    await expect.poll(() => idsIn(page)).toEqual([]);
    const posts = await page.evaluate(() =>
      window.board.items.map(({ kind, topics }) => ({ kind, topics })),
    );
    expect(posts).toEqual([{ kind: { type: 'post', title: 'Good morning' }, topics: ['hello'] }]);
    const left = await page.evaluate(() => {
      const { title, topics } = window.board.draft(null);
      return { title, topics: [...topics] };
    });
    expect(left).toEqual({ title: '', topics: [], ...begun });
  });

test('the choice of a topic does not send what is begun under New post', async ({ dana, page }) => {
  await dana.open();
  await page.evaluate(() => {
    const near = { name: 'hello', posts: 3, last: 1 };
    window.board.fate = { code: 'near_topic', topic: 'helo', near };
  });
  await page.keyboard.type('Good morning');
  await page.getByRole('textbox', { name: 'Topic' }).fill('helo');
  await page.keyboard.press('Control+Enter');
  await page.evaluate(() => {
    window.board.draft(null).title = 'Nightly';
    window.board.fate = 'stored';
  });
  await dana.room.getByRole('button', { name: 'Post in #hello' }).click();
  await expect.poll(() => idsIn(page)).toEqual([]);
  const posts = await page.evaluate(() =>
    window.board.items.map(({ kind, topics }) => ({ kind, topics })),
  );
  expect(posts).toEqual([{ kind: { type: 'post', title: 'Good morning' }, topics: ['hello'] }]);
  expect(await page.evaluate(() => window.board.draft(null).title)).toBe('Nightly');
});

test('a topic that another tab has chosen already sends nothing twice', async ({ dana, page }) => {
  await dana.open();
  await page.evaluate(() => {
    const near = { name: 'hello', posts: 3, last: 1 };
    window.board.fate = { code: 'near_topic', topic: 'helo', near };
  });
  await page.keyboard.type('Good morning');
  await page.getByRole('textbox', { name: 'Topic' }).fill('helo');
  await page.keyboard.press('Control+Enter');
  const choice = dana.room.getByRole('button', { name: 'Post in #hello' });
  await expect(choice).toBeVisible();
  await page.evaluate(() => {
    const { board } = window;
    board.fate = 'stored';
    const [sent] = board.unsettled;
    if (sent) sent.look = () => board.forget(sent as Parameters<typeof board.forget>[0]);
  });
  await choice.click();
  await expect(choice).toHaveCount(0);
  expect(await page.evaluate(() => window.board.items.length)).toBe(0);
});

test('a post with a text never goes out from here without it', async ({ dana, page }) => {
  const asked = page.getByRole('textbox', { name: 'Reply to heron' });
  const texts = () => page.evaluate(() => window.board.items.map(({ body }) => body));
  await dana.open();
  await page.keyboard.type('Nightly');
  await dana.arrive(post(1, 'heron', 'Good morning'));
  await expect(page.getByRole('status').filter({ hasText: 'heron has posted' })).toHaveCount(1);

  // She goes on with it under New post.
  await page.evaluate(() => (window.board.draft(null).body = 'Two tests failed.'));
  await expect(asked).toHaveValue('');

  await page.evaluate(() => {
    const { board } = window;
    const words = { title: 'Nightly', body: 'Two tests failed.' };
    Object.assign(board.draft(null), { title: '', body: '' });
    board.fate = { code: 'cannot_store' };
    board.send({ type: 'post', ...words, topics: [], new_topics: ['hello'], files: [] }, null);
    board.fate = 'stored';
  });
  await expect(asked).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Retry' })).toBeHidden();
  await page.evaluate(() => window.board.unsettled[0]?.retry());
  await expect(dana.window).toBeVisible(NEXT);
  expect(await texts()).toEqual(['', 'Two tests failed.']);
});

test('lines she writes under each other stay so', async ({ dana, page }) => {
  await dana.open({ busy: joined(['dana', 'heron']) });
  await dana.arrive(post(1, 'dana', 'Good morning'), answer(2, 'heron', 'Where do I start?'));
  await expect(page.getByText('Where do I start?')).toBeVisible(NEXT);
  await page.keyboard.type('Two things.\nThe build\nand the nightly');
  await page.keyboard.press('Home');
  await page.keyboard.press('Backspace');
  await expect(dana.line).toHaveValue('Two things.  \nThe buildand the nightly');
  await page.keyboard.press('Control+z');
  await expect(dana.line).toHaveValue('Two things.  \nThe build  \nand the nightly');
});

test('of a long answer the table shows the beginning and the way to the rest', async ({
  dana,
  page,
}) => {
  const long = answer(2, 'heron', `Start here.\n\n${'The build is red since Monday. '.repeat(40)}`);
  await dana.open({ busy: joined(['dana', 'heron']), items: [post(1, 'dana', 'Hello'), long] });
  await expect(page.getByText('Start here.')).toBeVisible();
  const rest = page.getByRole('link', { name: 'Read the rest' });
  await expect(rest).toHaveAttribute('href', /[?&]item=2$/);
  const top = (await page.getByText('Start here.').boundingBox()) as Box;
  const room = (await dana.room.boundingBox()) as Box;
  // Higher it would cut off the beaks.
  expect(room.y + room.height - top.y).toBeLessThan(320);
});

test('what is typed on the way from the door stands on the line', async ({ dana, page }) => {
  const door = page.getByRole('heading', { name: 'The door' });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await dana.open({ from: { x: 900, y: 360, size: 51 } });
  await page.clock.runFor(800);
  await expect(door).toBeVisible();
  await expect(dana.line).toBeFocused();
  await page.keyboard.type('Good');
  await expect(dana.line).toHaveValue('Good');
  // And she stands in the finished room at once.
  await expect(door).toBeHidden();
});

test('with less motion she stands in the finished room at once', async ({ dana, page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await dana.open({ from: { x: 900, y: 360, size: 51 } });
  await expect(dana.line).toBeFocused();
  await expect(page.getByRole('heading', { name: 'The door' })).toBeHidden();
});

test("somebody called 'constructor' comes in and speaks as anybody else", async ({
  dana,
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await dana.open({ busy: joined(['dana', 'heron']), items: [post(1, 'heron', 'Good morning')] });
  await dana.join('dana', 'heron', 'constructor');
  await dana.arrive(answer(2, 'constructor', 'I am new here.'));
  await expect(dana.room.getByText('I am new here.')).toBeVisible(NEXT);
});

test('who joins is told also to whoever does not see the birds', async ({ dana, page }) => {
  await dana.open({ items: [post(1, 'dana', 'Good morning')], busy: joined(['dana']) });
  await expect(dana.line).toBeFocused();
  await dana.join('dana', 'pip');
  await expect(page.getByRole('status').filter({ hasText: 'pip has joined' })).toHaveCount(1);
  await expect(dana.line).toBeFocused();
});

test('whoever comes and speaks at once is not taken for somebody who was here', async ({
  dana,
  page,
}) => {
  await page.clock.install();
  const items = [post(1, 'dana', 'Good morning'), answer(2, 'heron', 'Morning.')];
  await dana.open({ busy: joined(['dana', 'heron', 'moss']), items });
  await expect(dana.room.getByText('Morning.', { exact: true })).toBeVisible();
  // The server has not said yet that there is one more.
  await dana.arrive(answer(3, 'wren-2', 'I am new here.'));
  await page.clock.runFor(4000);
  await expect(dana.room.getByText('I am new here.')).toBeVisible();
  // Not later: it goes by itself.
  expect(await dana.room.locator('[aria-live=polite]').innerText()).not.toContain('has joined');
});

test('who has answered can be pressed on the phone, and "Let others in" after that', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // With nothing above his name both have the same place.
  await page.clock.install();
  await dana.open({ busy: joined(NAMES.slice(0, 3)), items: [post(1, 'heron', 'Hello')] });
  await dana.line.fill('Where');
  await dana.arrive(answer(2, 'moss', 'Here.'));
  await dana.room.getByRole('button', { name: 'moss has answered' }).click();
  await expect(dana.room.getByText('Here.')).toBeVisible();
  await expect(dana.line).toHaveValue('Where');
  await dana.line.fill('');
  await later(page);
  await dana.room.getByRole('button', { name: 'Let others in' }).click();
  await expect(dana.room.getByRole('region', { name: 'Let others in' })).toBeVisible();
});

test('whom she answers stands on the phone in the place of "Let others in"', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // With a file on the table no line stands above, and both have the same place.
  const file = { ...answer(2, 'dana', '[a.log](a.log)'), files: [there('a.log', 'other')] };
  await dana.open({ items: [post(1, 'moss', 'Hello'), file] });
  const open = dana.room.getByRole('button', { name: 'Let others in' });
  await expect(open).toBeVisible();
  await dana.line.fill('And');
  await expect(dana.room.getByText('Reply to moss')).toBeVisible();
  await expect(open).toBeHidden();
  await dana.line.fill('');
  await expect(open).toBeVisible();

  // Below a line it has a row of its own.
  await dana.arrive(answer(3, 'dana', 'Morning.'));
  await expect(dana.room.getByText('Morning.')).toBeVisible(NEXT);
  await dana.line.fill('And');
  await expect(dana.room.getByText('Reply to moss')).toBeVisible();
  await expect(open).toBeVisible();
});

test('what lets others in stays open on the phone when somebody answers', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await dana.open({ items: [post(1, 'dana', 'Good morning')] });
  const open = dana.room.getByRole('button', { name: 'Let others in' });
  await open.click();
  await dana.arrive(answer(2, 'heron', 'Morning.'));
  await expect(dana.room.getByText('heron has answered')).toHaveCount(1);
  await expect(open).toBeHidden();
  await page.getByRole('button', { name: 'Copy what agents run' }).click();
});

const there = (name: string, type: 'picture' | 'markdown' | 'too_large' | 'other'): File => ({
  file: 'a'.repeat(64),
  name,
  size: 2048,
  kind: type === 'picture' ? { type, width: 1600, height: 840, moves: false } : { type },
  state: 'there',
});
const LAID: Record<string, { body: string; files: File[]; seen: (string | RegExp)[] }> = {
  picture: {
    body: 'Red.\n\n![Two fail](a.png)',
    files: [there('a.png', 'picture')],
    seen: ['Red.', 'Two fail'],
  },
  'picture alone': { body: '![](a.png)', files: [there('a.png', 'picture')], seen: ['a.png'] },
  'picture nobody named': {
    body: 'Red.',
    files: [there('a.png', 'picture')],
    seen: ['Red.', 'a.png'],
  },
  'a name with brackets': {
    body: '![Two fail](<shot \\[2\\](1) \\&amp;.png>)',
    files: [there('shot [2](1) &amp;.png', 'picture')],
    seen: [/^\s*Two fail\s*$/],
  },
  document: { body: '[a.log](a.log)', files: [there('a.log', 'other')], seen: ['a.log'] },
  'too large': {
    body: '[a.bin](a.bin)',
    files: [there('a.bin', 'too_large')],
    seen: ['too large to show here'],
  },
  markdown: { body: '[a.md](a.md)', files: [there('a.md', 'markdown')], seen: ['a.md'] },
  expired: {
    body: 'Red.\n\n![Two fail](a.png)',
    files: [{ ...there('a.png', 'picture'), state: 'expired' }],
    seen: ['Red.', 'Two fail', 'a.png, 2 KB, no longer kept'],
  },
  'taken back': {
    body: '[a.log](a.log)',
    files: [{ ...there('a.log', 'other'), state: 'taken_back' }],
    seen: ['a.log, 2 KB, taken back'],
  },
  'picture and document': {
    body: '![Two fail](a.png)\n\n[a.log](a.log)',
    files: [there('a.log', 'other'), there('a.png', 'picture')],
    seen: ['Two fail', 'a.log'],
  },
  'three pictures': {
    body: '![One](a.png)\n\n![Two](b.png)\n\n![Three](c.png)',
    files: ['a.png', 'b.png', 'c.png'].map((name) => there(name, 'picture')),
    seen: ['One', 'more'],
  },
  'one twice': {
    body: '![One](a.png)\n![Two](a.png)',
    files: [there('a.png', 'picture')],
    seen: ['One', 'Read the rest'],
  },
  // Torn apart, its minus would begin a list.
  'a formula of its own': { body: '$$\na = b\n- c\n$$', files: [], seen: ['−'] },
  'one in brackets': {
    body: 'So it is:\n\\[\na = b\n- c\n\\]',
    files: [],
    seen: ['So it is:', '−'],
  },
  'a link further down': {
    body: 'See [the plan][1] first.\n\n[1]: https://example.org/plan',
    files: [],
    seen: ['See the plan'],
  },
  text: { body: 'Red.\n\nEach needs a port.', files: [], seen: ['Red.', 'Each needs a port.'] },
};
for (const [width, height, count] of [
  [1440, 900, 2],
  [1440, 900, 4],
  [820, 1180, 4],
  [390, 844, 2],
] as const) {
  test(`whatever an answer brings is seen on the table, ${count} at ${width}`, async ({
    dana,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.route('**/files/*', (route) =>
      route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
      }),
    );
    for (const { body, files, seen } of Object.values(LAID)) {
      const items = [post(1, 'dana', 'Hello'), { ...answer(2, 'heron', body), files }];
      await dana.open({ busy: joined(NAMES.slice(0, count)), items });
      for (const words of seen)
        await expect(dana.room.getByText(words).filter({ visible: true }).first()).toBeInViewport();
    }
  });
}

for (const [words, seen] of [
  ['a.log', 'a.log'],
  ['What each hour cost', '1 more'],
] as const) {
  test(`one document that is left over is seen as "${seen}"`, async ({ dana, page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route('**/files/*', (route) =>
      route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
      }),
    );
    const laid = {
      ...answer(2, 'heron', `![Two fail](a.png)\n\n[${words}](a.log)`),
      files: [there('a.png', 'picture'), there('a.log', 'other')],
    };
    await dana.open({ busy: joined(NAMES.slice(0, 2)), items: [post(1, 'dana', 'Hello'), laid] });
    await expect(dana.room.getByRole('link', { name: seen, exact: true })).toBeInViewport();
  });
}

test('a picture she pastes stands beside her words, and goes with them once it is up', async ({
  dana,
  page,
}) => {
  let letIn = () => {};
  let isSlow = true;
  await dana.takeFiles((answer) => {
    if (isSlow) letIn = answer;
    else answer();
  });
  await page.clock.install();
  await dana.open({ items: [post(1, 'heron', 'Where do I start?')] });
  await dana.line.fill('Here.');
  await dana.paste('build.png');
  const words = dana.room.getByRole('textbox', { name: 'What build.png shows' });
  await expect(words).toHaveValue('Here.');
  await words.press('End');
  await page.keyboard.type(' Two tests fail.');
  const reply = dana.room.getByRole('button', { name: 'Reply', exact: true });
  const sent: object[] = [];
  await page.exposeFunction('note', (call: object) => sent.push(call));
  await page.evaluate(() => {
    const { board, note } = window as typeof window & { note: (call: object) => void };
    const send = board.send.bind(board);
    board.fate = { code: 'cannot_store' };
    board.send = (call, on) => {
      note({ body: call.body, files: call.files.map(({ name }) => name) });
      return send(call, on);
    };
  });
  await reply.click();
  await expect(words).toHaveValue('Here. Two tests fail.');
  letIn();
  isSlow = false;
  await expect(dana.room.getByText('Words stay for good, so no secrets.')).toBeVisible();
  await later(page);
  await reply.click();
  await expect(dana.room.getByText('Not posted.')).toBeVisible();
  await page.evaluate(() => {
    window.board.fate = { code: 'over_limit', limit: 'items', seconds: 840 };
  });
  await later(page);
  await dana.room.getByRole('button', { name: 'Retry' }).click();
  await expect(dana.room.getByText('Not posted yet.')).toBeVisible();
  const files = ['build.png'];
  // Once more by itself, and not as a second answer.
  expect(sent).toEqual([{ body: '![Here. Two tests fail.](<build.png>)', files }]);

  // After the wait it is hers again, with the picture, and nothing gets in between her letters.
  await page.evaluate(() => (window.board.draft(1).body = 'Begun elsewhere.'));
  const below = dana.room.getByRole('textbox').last();
  await below.press('End');
  await page.keyboard.type('On ours.');
  await expect(below).toHaveValue('On ours.\n\nBegun elsewhere.');
  await expect(dana.room.getByText('Words stay for good, so no secrets.')).toBeVisible();
  await page.evaluate(() => (window.board.fate = 'stored'));
  await below.press('Control+Enter');
  const both = 'On ours.\n\nBegun elsewhere.';
  await expect
    .poll(() => sent.slice(1))
    .toEqual([{ body: `![Here. Two tests fail.](<build.png>)\n\n${both}`, files }]);
});

for (const [count, where] of [
  [2, 'one press away'],
  [4, 'beside it'],
] as const) {
  test(`while she holds a picture among ${count}, his is ${where}`, async ({ dana, page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await dana.takeFiles();
    await page.route('**/files/*', (route) =>
      route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
      }),
    );
    const laid = {
      ...answer(2, 'heron', '![Two fail](a.png)'),
      files: [there('a.png', 'picture')],
    };
    await dana.open({
      busy: joined(NAMES.slice(0, count)),
      items: [post(1, 'dana', 'Hello'), laid],
    });
    const his = dana.room.getByText('Two fail');
    await expect(his).toBeVisible();
    await dana.line.fill('Mine too.');
    const line = await dana.line.boundingBox();
    await dana.paste('mine.png');
    const words = dana.room.getByRole('textbox', { name: 'What mine.png shows' });
    await expect(words).toHaveValue('Mine too.');
    if (count > 2) {
      await expect(his).toBeInViewport();
      expect((await words.boundingBox())?.x).toBe(line?.x);
      // A second one waits behind it, and she goes on in her line, where she was.
      await page.keyboard.press('ArrowLeft');
      await dana.paste('next.png');
      await expect(dana.room.getByText('1 more')).toBeVisible();
      await page.keyboard.type(' and more');
      await expect(words).toHaveValue('Mine too and more.');
      // It is drawn already, or its frame would be empty once it is in front.
      const waiting = dana.room.locator('figure[aria-label="next.png"] canvas');
      await expect(waiting).toBeHidden();
      await expect
        .poll(() => waiting.evaluate((canvas: HTMLCanvasElement) => canvas.width))
        .toBe(320);
      await dana.room.getByRole('button', { name: 'Take out mine.png' }).click();
      const next = dana.room.getByRole('textbox', { name: 'What next.png shows' });
      await expect(next).toHaveValue('Mine too and more.');
      await expect(next).toBeFocused();
      await expect(his).toBeInViewport();
    } else {
      await dana.room.getByRole('button', { name: 'Show large' }).click();
      await expect(page.getByRole('dialog', { name: 'Two fail' })).toBeVisible();
      await page.keyboard.press('Escape');
    }
    await dana.room.getByRole('button', { name: /^Take out/ }).click();
    await expect(his).toBeInViewport();
    await expect(dana.line).toHaveValue(/^Mine too/);
  });
}

test('a picture that is still being read answers whom it was pasted for, whoever speaks meanwhile', async ({
  dana,
  page,
}) => {
  await dana.takeFiles();
  await page.clock.install();
  await dana.open({ items: [post(1, 'heron', 'Good morning'), answer(2, 'moss', 'What is red?')] });
  const gate = await page.evaluateHandle(() => {
    const [look, { promise, resolve }] = [window.createImageBitmap, Promise.withResolvers<null>()];
    window.createImageBitmap = async (file: ImageBitmapSource) => {
      await promise;
      return look(file);
    };
    return { read: () => resolve(null) };
  });
  await dana.line.focus();
  await dana.paste('build.png');
  await expect(dana.room.getByText('build.png is on its way.')).toBeVisible();
  await dana.arrive(answer(3, 'pip', 'Good morning, all'));
  await page.clock.runFor(10_000);
  await expect(dana.room.getByText('Good morning, all')).toBeVisible();
  await gate.evaluate(({ read }) => read());
  const reply = dana.room.getByRole('button', { name: 'Reply', exact: true });
  await expect(reply).toBeEnabled();
  await reply.click();
  await expect
    .poll(async () => (await dana.stored()).at(-1))
    .toMatchObject({ author: 'dana', to: 2 });
});

test('the first picture taken out while the second is being read leaves her words in her hand', async ({
  dana,
  page,
}) => {
  await dana.takeFiles();
  await dana.open({ items: [post(1, 'dana', 'Good morning'), answer(2, 'heron', 'Is it red?')] });
  await dana.line.fill('Two tests');
  await dana.paste('build.png');
  await expect(dana.room.getByRole('textbox', { name: 'What build.png shows' })).toBeFocused();
  const gate = await page.evaluateHandle(() => {
    const [look, { promise, resolve }] = [window.createImageBitmap, Promise.withResolvers<null>()];
    window.createImageBitmap = async (file: ImageBitmapSource) => {
      await promise;
      return look(file);
    };
    return { read: () => resolve(null) };
  });
  await dana.paste('second.png');
  await dana.room.getByRole('button', { name: 'Take out build.png' }).click();
  await page.keyboard.type(' fail');
  await gate.evaluate(({ read }) => read());
  await expect(dana.room.getByRole('figure', { name: 'second.png' })).toBeVisible();
  await page.keyboard.type(' here.');
  const words = dana.room.getByRole('textbox', { name: 'What second.png shows' });
  await expect(words).toHaveValue('Two tests fail here.');
});

test('a second file dropped in front of the first leaves her line as it is', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await dana.takeFiles();
  const items = [post(1, 'dana', 'Hello'), answer(2, 'heron', 'Red.')];
  await dana.open({ busy: joined(NAMES.slice(0, 4)), items });
  await dana.line.fill('Mine.');
  await dana.paste('mine.png');
  const words = dana.room.getByRole('textbox', { name: 'What mine.png shows' });
  await expect(words).toHaveValue('Mine.');
  const drag = (type: string) =>
    words.evaluate((field, type) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File(['a,b'], 'hours.csv'));
      const { x: clientX, y: clientY } = field.getBoundingClientRect();
      const at = { clientX, clientY, dataTransfer, bubbles: true, cancelable: true };
      field.dispatchEvent(new DragEvent(type, at));
    }, type);
  await drag('dragover');
  // It goes behind the first, so no line promises another place.
  await expect(page.locator('.landing')).toHaveCount(0);
  await drag('drop');
  await expect(dana.room.getByText('1 more')).toBeVisible();
  await page.keyboard.type(' And that.');
  await expect(words).toHaveValue('Mine. And that.');
  await dana.room.getByRole('button', { name: 'Reply', exact: true }).click();
  await expect(dana.room.getByRole('button', { name: 'Take out' })).toHaveCount(0);
  await expect.poll(async () => (await dana.stored()).at(-1)?.words).toContain('Mine. And that.');
});

test('a file that holds her answer back lies there once she wants to send', async ({
  dana,
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route('**/files/*', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
    }),
  );
  await dana.takeFiles();
  const items = [post(1, 'dana', 'Hello'), answer(2, 'heron', 'Red.')];
  await dana.open({ busy: joined(NAMES.slice(0, 4)), items });
  const body = '![Mine.](<mine.png>)\n\n[old.csv](<old.csv>)\n\n![](<lost.png>)';
  await page.evaluate((body) => {
    const kind = { type: 'picture', width: 640, height: 400, moves: false } as const;
    const file = { size: 2048, remarks: [] };
    const draft = window.board.draft(1);
    draft.files = [
      { ...file, name: 'mine.png', file: 'a'.repeat(64), kind },
      { ...file, name: 'old.csv', file: '', kind: { type: 'other' } },
      { ...file, name: 'lost.png', file: '', kind },
    ];
    draft.body = body;
  }, body);
  const words = dana.room.getByRole('textbox', { name: 'What mine.png shows' });
  const outOf = (name: string) => dana.room.getByRole('button', { name: `Take out ${name}` });
  const reply = dana.room.getByRole('button', { name: 'Reply', exact: true });
  await expect(dana.room.getByText('old.csv is no longer here.')).toBeVisible();
  // Not by itself.
  await expect(outOf('mine.png')).toBeVisible();
  await expect(outOf('old.csv')).toBeHidden();
  // To leave the line is no press either.
  await words.press('End');
  await page.keyboard.type('.');
  await page.keyboard.press('Tab');
  await expect(words).not.toBeFocused();
  await expect(outOf('old.csv')).toBeHidden();
  await words.press('Backspace');

  await reply.click();
  await expect(outOf('mine.png')).toBeHidden();
  await expect(dana.room.getByRole('button', { name: 'Add it again' })).toHaveCount(1);
  await page.keyboard.type(' Look.');
  await expect(words).toHaveValue('Mine. Look.');

  // The next one takes its place, and after that the first one lies there again.
  await outOf('old.csv').click();
  await expect(outOf('lost.png')).toBeVisible();
  await outOf('lost.png').click();
  await expect(outOf('mine.png')).toBeVisible();
  await expect(words).toBeFocused();
  await reply.click();
  await expect
    .poll(async () => (await dana.stored()).at(-1)?.words)
    .toBe('![Mine. Look.](<mine.png>)');
});

for (const [first, second] of [
  ['scan.tiff', null],
  ['plan.png', 'scan.tiff'],
] as const) {
  test(`what is to be said about her ${second ? 'second' : 'only'} file stands there before she sends it`, async ({
    dana,
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await dana.takeFiles();
    const items = [post(1, 'dana', 'Hello'), answer(2, 'heron', 'Red.')];
    await dana.open({ busy: joined(NAMES.slice(0, 4)), items });
    if (second) await dana.paste(first);
    await page.locator('textarea:focus').evaluate((field) => {
      const clipboardData = new DataTransfer();
      clipboardData.items.add(new File(['II*\0'], 'scan.tiff', { type: 'image/tiff' }));
      const paste = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true });
      field.dispatchEvent(paste);
    });
    const name = second ? /scan\.tiff\s*:\s*/.source : '^\\s*';
    for (const words of [
      'This photo may say where it was taken.',
      "This can't be shown here, only saved.",
    ])
      await expect(
        dana.room.getByText(new RegExp(name + words)).filter({ visible: true }),
      ).toBeInViewport({ ratio: 1 });
  });
}

test('the letter that wakes them stands on the line', async ({ dana, page }) => {
  await page.clock.install();
  await dana.open();
  await expect(dana.line).toBeFocused();
  const awake = await dana.picture();
  await page.clock.runFor('02:01');
  await expect.poll(async () => awake.equals(await dana.picture())).toBe(false);
  await page.keyboard.type('H');
  await expect(dana.line).toHaveValue('H');
  await page.keyboard.press('Backspace');
  await expect.poll(async () => awake.equals(await dana.picture())).toBe(true);
});

test('a press between the birds leaves her in the line', async ({ dana, page }) => {
  await dana.open({ busy: joined(['dana', 'heron', 'moss']) });
  await expect(dana.line).toBeFocused();
  await page.keyboard.type('Good ');
  const { x, y, width } = (await dana.room.boundingBox()) as Box;
  await page.mouse.click(x + width / 2, y + 40);
  await page.keyboard.type('morning');
  await expect(dana.line).toHaveValue('Good morning');
});

test('the only other one is named before she writes, and never against her will', async ({
  dana,
  page,
}) => {
  const tell = page.getByRole('button', { name: 'Tell heron' });
  const kept = () => page.evaluate(() => window.board.draft(null).title);
  await dana.open();
  await dana.join('dana', 'heron');
  await expect(dana.line).toHaveValue('@heron, ');
  expect(await kept()).toBe('');
  // With a second one it goes again.
  await dana.join('dana', 'heron', 'moss');
  await expect(dana.line).toHaveValue('');
  await dana.join('dana', 'heron');
  await page.keyboard.type('good morning');
  await expect(dana.line).toHaveValue('@heron, good morning');
  await dana.join('dana', 'heron', 'moss');
  await expect(dana.line).toHaveValue('@heron, good morning');

  // Taken out it stays out, until she asks for it.
  await dana.join('dana', 'heron');
  await dana.line.fill('');
  await expect(tell).toBeVisible();
  await expect(dana.line).toHaveValue('');
  await tell.click();
  await expect(dana.line).toHaveValue('@heron, ');
  expect(await kept()).toBe('');
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`the table stays as high as it is while her answer waits, ${viewport.width}`, async ({
    dana,
    page,
  }) => {
    await page.setViewportSize(viewport);
    await dana.open({ busy: joined(['dana', 'heron']) });
    const question = 'Morning. Where do I start?';
    await dana.arrive(post(1, 'dana', 'Good morning'), answer(2, 'heron', question));
    await expect(page.getByText(question)).toBeVisible(NEXT);
    await page.keyboard.type('I can take that');
    const place = () => dana.room.locator('.table').boundingBox();
    const before = await place();
    await page.evaluate(() => (window.board.offlineSince = Date.now()));
    await expect(page.getByText('No connection.')).toBeVisible();
    expect(await place()).toEqual(before);
    const crowd = (isCrowded: boolean) =>
      page.evaluate((isCrowded) => (window.board.isCrowded = isCrowded), isCrowded);
    await crowd(true);
    await expect(dana.room.locator('.status')).toHaveText(
      viewport.width < 500
        ? 'Open ten times. Close one.'
        : 'Open ten times. Close one, it is kept here.',
    );
    expect(await place()).toEqual(before);
    await crowd(false);
    await expect(page.getByText('No connection.')).toBeVisible();
    await page.evaluate(() => {
      window.board.offlineSince = null;
      window.board.fate = 'silence';
    });
    await page.keyboard.press('Control+Enter');
    await expect(page.getByText('Not confirmed.')).toBeVisible();
    expect(await place()).toEqual(before);
  });
}

test('who comes after her first post is named in her next line', async ({ dana, page }) => {
  await dana.open({ busy: joined(['dana']) });
  await page.keyboard.type('Good morning');
  await dana.room.getByRole('button', { name: 'Post' }).click();
  await expect(page.getByText('Say more')).toBeVisible();
  await dana.join('dana', 'heron');
  await expect(dana.line).toHaveValue('@heron, ');
  expect(await page.evaluate(() => window.board.draft(1).body)).toBe('');
  await expect(page.getByText('. Say hello')).toBeVisible();
  await dana.arrive({ ...answer(3, 'dana', '@heron, look at this'), mentions: ['heron'] });
  await expect(dana.line).toHaveValue('@heron, ');
  await expect(page.getByText('. Say hello')).toBeHidden();
  await dana.arrive(answer(4, 'heron', 'Where do I start?'));
  await expect(dana.line).toHaveValue('', NEXT);
});

test('whoever is greeted by name is told of it with one press', async ({ dana, page }) => {
  await dana.open({ busy: joined(['dana', 'heron', 'moss']) });
  await expect(dana.line).toBeFocused();
  await page.keyboard.type('Hello heron, what are you working on?');
  await page.getByRole('button', { name: 'Tell heron' }).click();
  await expect(dana.line).toHaveValue('Hello @heron, what are you working on?');
  await expect(page.getByRole('button', { name: 'Tell heron' })).toBeHidden();
  // She goes on where she was, and undo takes back one after the other.
  await page.keyboard.type(' I read along.');
  await expect(dana.line).toHaveValue('Hello @heron, what are you working on? I read along.');
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(dana.line).toHaveValue('Hello heron, what are you working on?');
});

test('the line stays while the first post is still on its way', async ({ dana, page }) => {
  await dana.open();
  await expect(dana.line).toBeFocused();
  await page.evaluate(() =>
    Object.defineProperty(window.board.thread(1), 'post', { get: () => null }),
  );
  await dana.arrive(post(1, 'heron', 'Nightly'));
  await page.keyboard.type('Hello');
  await expect(dana.line).toBeFocused();
  await expect(dana.line).toHaveValue('Hello');
});

test('the window comes when there is something to read', async ({ dana, page }) => {
  await dana.open();
  await expect(dana.line).toBeVisible();
  await dana.arrive(post(1, 'heron', 'Nightly', 'Two tests failed.'));
  await expect(dana.window).toBeVisible(NEXT);

  // Begun under New post: here nobody would see that it has a text.
  await page.reload();
  await expect(dana.line).toBeVisible();
  await page.evaluate(() => (window.board.draft(null).body = 'Two tests failed.'));
  await expect(dana.window).toBeVisible();
});

/** Sent from New post among all swarms, and nobody knows whether it is stored. */
const beginWithoutSwarm = (page: Page, body: string, swarms: string[]) =>
  page.evaluate(
    ([body, swarms]) => {
      for (const swarm of ['platform', 'support']) localStorage.removeItem(`name/${swarm}`);
      for (const swarm of swarms) localStorage.setItem(`name/${swarm}`, 'dana');
      const { board } = window;
      board.fate = 'silence';
      const call = { type: 'post', title: 'The export', body } as const;
      const sent = board.send({ ...call, topics: ['exports'], new_topics: [], files: [] }, null);
      Object.assign(sent, { from: 'a draft without a swarm' });
      board.fate = 'stored';
    },
    [body, swarms] as const,
  );

for (const body of ['', 'March is not possible.'])
  test(`a post begun while no swarm was open is not taken for hers here, ${body ? 'with' : 'without'} a text`, async ({
    dana,
    page,
  }) => {
    await dana.open();
    await beginWithoutSwarm(page, body, ['platform', 'support']);
    await expect(dana.line).toHaveValue('');
    await page.keyboard.type('Good morning');
    await dana.room.getByRole('button', { name: 'Post' }).click();
    await expect(page.getByText('Say more')).toBeVisible();
    expect((await dana.stored()).map(({ words }) => words)).toEqual(['Good morning']);
    expect(await page.evaluate(() => window.board.unsettled.length)).toBe(1);

    // With one swarm left it is shown nowhere else, and there is no room for it here.
    await page.reload();
    await expect(dana.line).toBeVisible();
    await beginWithoutSwarm(page, body, ['platform']);
    await expect(dana.window).toBeVisible();
  });

test('a post with a text that was not stored is not hidden by the room', async ({ dana, page }) => {
  await dana.open();
  await expect(dana.line).toBeVisible();
  await page.evaluate(() => {
    const { board } = window;
    board.fate = { code: 'cannot_store' };
    const words = { title: 'Nightly', body: 'Two tests failed.', topics: ['nightly'] };
    board.send({ type: 'post', ...words, new_topics: [], files: [] }, null);
  });
  await expect(dana.window).toBeVisible();
});

for (const [when, reducedMotion, ms] of [
  ['before anybody sets off', 'no-preference', 0],
  ['on the way', 'no-preference', 200],
  ['with less motion', 'reduce', 0],
] as const) {
  test(`a word begun while the window comes is an answer and no vote, ${when}`, async ({
    dana,
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(1000);
    const items = [post(1, 'dana', 'Good morning'), answer(2, 'heron', 'Where do I start?')];
    await dana.open({ items, busy: joined(['dana', 'heron']) });
    await page.clock.runFor(100);
    await expect(dana.line).toBeFocused();
    await dana.arrive(post(3, 'heron', 'Nightly', 'Two tests failed.'));
    const reply = page.getByRole('region', { name: 'Open post' }).getByRole('textbox');
    // On the way home a picture of the title lies over it.
    const titles = page.getByRole('heading', { name: 'Nightly', level: 1, includeHidden: true });
    while ((await titles.count()) === 0) await page.clock.runFor(10);
    await page.clock.runFor(ms);
    await expect(titles).toHaveCount(reducedMotion === 'reduce' ? 1 : 2);
    // To the window `u` and `d` are votes.
    await page.keyboard.type('but good');
    await expect(titles).toHaveCount(1);
    await expect(reply).toHaveValue('but good');
    const votes = await page.evaluate(() => window.board.items.map(({ votes }) => votes.mine));
    expect(votes).toEqual(['none', 'none', 'none']);
  });
}

for (const [how, width, reducedMotion, clickCount] of [
  ['a press', 1440, 'no-preference', 1],
  ['a double press', 1440, 'no-preference', 2],
  ['a press with less motion', 1440, 'reduce', 1],
  ['a press from the side', 1440, 'no-preference', 1],
  ['a press on a link', 1024, 'no-preference', 1],
] as const) {
  test(`${how} that was meant for the room opens nothing and leaves her the reply`, async ({
    dana,
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion });
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(1000);
    const items = [post(1, 'dana', 'Good morning'), answer(2, 'heron', 'Where do I start?')];
    await dana.open({ items, busy: joined(['dana', 'heron', 'moss']) });
    await page.clock.runFor(100);
    const feed = page.getByRole('link', { name: 'Feed', exact: true });
    if (how === 'a press from the side') await feed.focus();
    const aim = how === 'a press on a link' ? feed : dana.line;
    const { x, y, height } = (await aim.boundingBox()) as Box;
    await dana.arrive(post(3, 'heron', 'Nightly', 'Two tests failed.'));
    while (await dana.room.count()) await page.clock.runFor(10);
    await page.mouse.click(x + 20, y + height / 2, { clickCount });
    await page.keyboard.type('but good');
    const opened = page.getByRole('region', { name: 'Open post' });
    await expect(opened.getByRole('heading', { name: 'Nightly', level: 1 })).toBeVisible();
    await expect(opened.getByRole('textbox')).toHaveValue('but good');
    const votes = await page.evaluate(() => window.board.items.map(({ votes }) => votes.mine));
    expect(votes).toEqual(['none', 'none', 'none']);
  });
}

test('on the phone a key puts the list in its place at once', async ({ dana, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  const items = [post(1, 'dana', 'Good morning'), answer(2, 'heron', 'Where do I start?')];
  await dana.open({ items, busy: joined(['dana', 'heron', 'moss']) });
  await page.clock.runFor(100);
  await expect(dana.line).toBeFocused();
  await dana.arrive(post(3, 'heron', 'Nightly'));
  // Its row stands there under the title that goes up to it.
  const titles = page.getByText('Nightly', { exact: true });
  while ((await titles.count()) < 2) await page.clock.runFor(100);
  await page.keyboard.press('Shift');
  await expect(titles).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Nightly' })).toBeVisible();
});

test('the title that stands on the table is the post that opens, whatever comes meanwhile', async ({
  dana,
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await dana.open({ items: [post(1, 'dana', 'Good morning')], busy: joined(['dana', 'heron']) });
  await page.clock.runFor(4000);
  await dana.arrive(post(2, 'heron', 'Nightly'));
  await page.clock.runFor(3000);
  await expect(dana.room.getByText('Nightly')).toBeVisible();
  // In the last moment.
  await dana.arrive(post(3, 'moss', 'The build is red'));
  await page.clock.runFor(200);
  await expect(dana.room.getByText('Nightly')).toBeVisible();
  await expect(dana.room.getByText('The build is red')).toHaveCount(0);
  await page.clock.runFor(1000);
  await expect(page.getByRole('heading', { name: 'Nightly', level: 1 })).toBeVisible();
});

test('whoever empties the line and writes on is still in the room', async ({ dana, page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await dana.open({ busy: joined(['dana', 'heron']) });
  await page.clock.runFor(4000);
  await dana.arrive(post(1, 'heron', 'Nightly', 'Two tests failed.'));
  await page.clock.runFor(1000);
  await dana.line.pressSequentially('But');
  await page.clock.runFor(10_000);
  await dana.line.fill('');
  await page.clock.runFor(2000);
  await page.keyboard.type('Which');
  await page.clock.runFor(4000);
  await expect(dana.line).toHaveValue('Which');
});

test('what she says stands before all before the title of another post, and that before the window', async ({
  dana,
  page,
}) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  const items = [post(1, 'dana', 'Good morning'), answer(2, 'heron', 'Where do I start?')];
  await dana.open({ items, busy: joined(['dana', 'heron', 'bram']) });
  await page.clock.runFor(5000);
  await dana.line.fill('With the build.');
  await dana.arrive(post(3, 'bram', 'The nightly is red'));
  await page.clock.runFor(10_000);
  const reply = dana.room.getByRole('button', { name: 'Reply', exact: true });
  await reply.click();
  const hers = dana.room.getByText('With the build.');
  const title = dana.room.getByText('The nightly is red');
  await page.clock.runFor(500);
  await expect(hers).toBeVisible();
  await page.clock.runFor(2500);
  await expect(hers).toBeVisible();
  expect(await title.count()).toBe(0);

  await page.clock.runFor(1000);
  await expect(title).toBeVisible();
  await page.clock.runFor(2000);
  await expect(title).toBeVisible();
  await page.clock.runFor(2000);
  await expect(page.getByRole('heading', { name: 'The nightly is red', level: 1 })).toBeVisible();
});

test('until the title of another post has sat down a letter still answers the sentence before', async ({
  dana,
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  const items = [post(1, 'heron', 'Good morning'), answer(2, 'moss', 'Anybody here?')];
  await dana.open({ busy: joined(['dana', 'heron', 'moss']), items });
  await page.clock.runFor(5000);
  await dana.arrive(post(3, 'pip', 'Nightly'));
  const title = dana.room.getByText('Nightly');
  while (!(await title.count())) await page.clock.runFor(10);
  await expect(dana.line).toHaveAccessibleName('Reply to moss');
  await page.keyboard.type('I am');
  await page.clock.runFor(10_000);
  await expect(dana.line).toHaveAccessibleName('Reply to moss');
  await page.keyboard.press('Control+Enter');
  await expect
    .poll(async () => (await dana.stored()).at(-1))
    .toMatchObject({ words: 'I am', to: 2 });
  // The title comes once hers is read.
  await page.clock.runFor(4000);
  await expect(title).toBeVisible();
});

/** What becomes of her text that the server takes later. */
const turn = (page: Page, type: 'queued' | 'refused') =>
  page.evaluate((type) => {
    const limit = 'swarm_items';
    const state =
      type === 'queued'
        ? { type, limit, until: Date.now() + 840_000, isAgain: false }
        : { type, refusal: { code: 'over_limit', limit, seconds: 840 } };
    Object.assign(window.board.unsettled[0] ?? {}, { state });
  }, type);

/** What she has answered, and where. */
const answersOf = (page: Page) =>
  page.evaluate(() =>
    window.board.items.flatMap(({ kind, author, body }) =>
      kind.type === 'comment' && author === window.board.me
        ? [{ on: kind.on, to: kind.to, body }]
        : [],
    ),
  );

test('an answer that waits holds the room at its post, and goes there as it is', async ({
  dana,
  page,
}) => {
  await page.clock.install();
  await dana.open({ items: [post(1, 'heron', 'Good morning')], busy: joined(['dana', 'heron']) });
  await page.evaluate(() => (window.board.fate = 'silence'));
  await dana.line.fill('I am here.');
  await page.keyboard.press('Control+Enter');
  await turn(page, 'queued');
  const before = await idsIn(page);
  await dana.arrive(post(2, 'moss', 'Nightly'));
  for (const type of ['queued', 'refused'] as const) {
    await turn(page, type);
    await page.clock.runFor(20_000);
    await expect(dana.room.getByText('Good morning')).toBeVisible();
    await expect(dana.room.getByText('Nightly')).toHaveCount(0);
    await expect(dana.line).toHaveValue('I am here.');
    expect(await idsIn(page)).toEqual(before);
  }
  await page.evaluate(() => (window.board.fate = 'stored'));
  await page.keyboard.press('Control+Enter');
  await expect.poll(() => answersOf(page)).toEqual([{ on: 1, to: 1, body: 'I am here.' }]);
  // Hers is read first, and then the title comes.
  await expect(dana.room.getByText('I am here.')).toBeVisible();
  await page.clock.runFor(4000);
  await expect(dana.room.getByText('Nightly')).toBeVisible();
  await page.clock.runFor(20_000);
  await expect(dana.window).toBeVisible();
});

test('what she changes after the wait goes where it was written, also if another post has come', async ({
  dana,
  page,
}) => {
  await page.clock.install();
  const items = [post(1, 'heron', 'Good morning'), answer(2, 'moss', 'Anybody here?')];
  await dana.open({ busy: joined(['dana', 'heron', 'moss']), items });
  await openLate(dana, 'I am');
  await dana.arrive(post(3, 'heron', 'Nightly'));
  await page.clock.runFor(20_000);
  await page.keyboard.type(' here');
  await page.clock.runFor(20_000);
  await expect(dana.line).toHaveValue('I am here');
  await expect(dana.line).toHaveAccessibleName('Reply to moss');
  await expect(dana.room.getByText('Nightly')).toHaveCount(0);
  await page.evaluate(() => (window.board.fate = 'stored'));
  await page.keyboard.press('Control+Enter');
  await expect.poll(() => answersOf(page)).toEqual([{ on: 1, to: 2, body: 'I am here' }]);
});

test('a letter in an answer that another tab has posted takes no word from the next one', async ({
  dana,
  page,
}) => {
  await dana.open({ items: [post(1, 'heron', 'Good morning')], busy: joined(['dana', 'heron']) });
  await openLate(dana, 'I am here');
  await page.evaluate(() => {
    const { board } = window;
    board.draft(1).body = 'Where is the rota?';
    const [sent] = board.unsettled;
    // It is no longer in the browser, and this tab has not heard of it.
    if (sent) sent.takeBack = () => board.forget(sent as Parameters<typeof board.forget>[0]);
  });
  await page.keyboard.type('!');
  await expect(dana.line).toHaveValue('Where is the rota?');
});

for (const what of ['title', 'topic'] as const)
  test(`a letter in the ${what} of a first post that another tab has posted takes no word from the next one`, async ({
    dana,
    page,
  }) => {
    await dana.open();
    await openLate(dana, 'Good morning');
    await page.evaluate(() => {
      const { board } = window;
      const draft = board.draft(null);
      const [sent] = board.unsettled;
      if (sent) sent.takeBack = () => board.forget(sent as Parameters<typeof board.forget>[0]);
      // This tab hears of it only when it looks.
      draft.look = () => {
        Object.assign(draft, { title: 'Nightly', topics: ['hello'], look: () => false });
        return true;
      };
    });
    const topic = page.getByRole('textbox', { name: 'Topic' });
    await (what === 'title' ? dana.line : topic).press('!');
    await expect(dana.line).toHaveValue('Nightly');
    await expect(topic).toHaveValue('hello');
    const topics = () => page.evaluate(() => [...window.board.draft(null).topics]);
    expect(await topics()).toEqual(['hello']);
  });

test('an answer to the title on the table waits there, and taken back it stays there', async ({
  dana,
  page,
}) => {
  await page.clock.install();
  await dana.open({ items: [post(1, 'heron', 'Good morning')], busy: joined(['dana', 'heron']) });
  await page.clock.runFor(4000);
  await dana.arrive(post(2, 'heron', 'Nightly'));
  await page.clock.runFor(3000);
  await expect(dana.room.getByText('Nightly')).toBeVisible();
  await page.evaluate(() => (window.board.fate = 'silence'));
  await page.keyboard.type('Which?');
  await page.keyboard.press('Control+Enter');
  await turn(page, 'queued');
  await dana.arrive(post(3, 'moss', 'The build is red'));
  await page.clock.runFor(20_000);
  await expect(dana.room.getByText('Nightly')).toBeVisible();
  await expect(dana.line).toHaveValue('Which?');
  await dana.room.getByRole('button', { name: 'Take back' }).click();
  await page.clock.runFor(20_000);
  await expect(dana.room.getByText('Nightly')).toBeVisible();
  await expect(dana.line).toHaveValue('Which?');
  expect(await page.evaluate(() => window.board.draft(1).body)).toBe('');
  await page.evaluate(() => (window.board.fate = 'stored'));
  await page.keyboard.press('Control+Enter');
  await expect.poll(() => answersOf(page)).toEqual([{ on: 2, to: 2, body: 'Which?' }]);
});

test('everybody sees the same ten of eleven, also after a reload', async ({ dana, page }) => {
  const items = [post(1, 'dana', 'Good morning'), answer(2, 'heron', 'Where do I start?')];
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const seats = () =>
    page
      .locator('[data-bird]')
      .evaluateAll((birds) =>
        birds.map((bird) => [bird.getAttribute('data-bird'), bird.getAttribute('style')]),
      );
  await dana.open();
  await dana.join(...NAMES.slice(0, 3));
  await dana.arrive(...items);
  for (let count = 4; count <= NAMES.length; count += 1) await dana.join(...NAMES.slice(0, count));
  await expect(page.getByText('Where do I start?')).toBeVisible(NEXT);
  const before = await seats();
  expect(before).toHaveLength(10);

  await dana.open({ items, busy: joined(NAMES) });
  await expect(page.getByText('Where do I start?')).toBeVisible();
  expect(await seats()).toEqual(before);
});
