// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Locator, type Page } from '@playwright/test';
import type { Refusal } from '../../src/wire';
import { changePassword, Server } from '../board/server';
import { test } from '../board/swarms';

// She has chosen where it goes, and then nobody is let in there any more, or she has another name there.

const text = (page: Page) => page.getByRole('textbox', { name: 'Text' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const place = (page: Page) => page.evaluate(() => window.together.draft.place);

async function write(page: Page, swarm = 'support'): Promise<void> {
  await page.goto('/where/');
  await page.getByRole('textbox', { name: 'Title' }).fill('Two schools');
  await text(page).fill('I call them.');
  await expect.poll(() => page.evaluate(() => window.together.boards.length)).toBeGreaterThan(1);
  await page.evaluate((swarm) => window.together.draft.choose(swarm, ['schools'], []), swarm);
  await expect(page.getByRole('button', { name: /^Post/ })).toBeEnabled();
}

const TEN: Refusal = { code: 'over_limit', limit: 'connections', seconds: 45 };

for (const [refusal, word, says, way] of [
  [{ code: 'key_changed' }, 'new key', 'support has a new key.', 'Go in'],
  [{ code: 'bad_credential' }, 'signed out', 'support needs your password again.', 'Sign in'],
] as [Refusal, string, string, string][])
  test(`${word}: her words stay, and the foot leads to the door`, async ({
    page,
    swarms: { support },
  }) => {
    await write(page);
    support.turnOut(refusal);
    await expect(page.getByText(says)).toBeVisible();
    await expect(page.getByText(word, { exact: true })).toBeVisible();
    await expect(button(page, 'Post to support')).toBeDisabled();
    await expect(button(page, 'Topic')).toHaveCount(0);
    await button(page, way).click();
    await expect(page.getByRole('note')).toHaveText('the door of support');

    // Loaded anew it is no dropped line either, as soon as she goes on.
    await page.reload();
    await text(page).click();
    await expect(page.getByText(says)).toBeVisible();
    await expect(text(page)).toHaveValue('I call them.');
    support.refusal = null;
    await page.evaluate(() => void window.together.session('support').connect());
    await expect(page.getByText(says)).toHaveCount(0);
    await expect(button(page, 'Post to support')).toBeEnabled();
  });

test('closed: she chooses another topic', async ({ page, swarms: { platform, support } }) => {
  platform.store('heron', null, 'releases', ['releases']);
  await write(page);
  support.turnOut({ code: 'swarm_closed' });
  await expect(page.getByText('support is closed.')).toBeVisible();
  await button(page, 'Choose another topic').click();
  await button(page, 'releases in platform').click();
  expect(await place(page)).toBe('platform');
  await expect(text(page)).toHaveValue('I call them.');
  await expect(button(page, 'Post to platform')).toBeEnabled();
});

test('that server is newer than this page: only loading it again helps, and it says so', async ({
  page,
  swarms: { support },
}) => {
  await write(page);
  support.refusal = { code: 'version', server: 4 };
  await page.reload();
  await expect(page.getByText('Qualm was updated.')).toBeVisible();
  await expect(text(page)).toHaveValue('I call them.');
});

async function addPlan(page: Page): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await button(page, 'File').click();
  await (
    await chooser
  ).setFiles({ name: 'plan.txt', mimeType: 'text/plain', buffer: Buffer.from('ten') });
}

test('its file waits too, and still she hears why nothing goes', async ({
  page,
  swarms: { support },
}) => {
  await write(page);
  await addPlan(page);
  await expect(button(page, 'Post to support')).toBeEnabled();
  support.onHello = () => false;
  await support.cut();
  await page.reload();
  await page.clock.runFor(2_000);
  await text(page).first().click();
  await expect(page.getByText('No connection.')).toBeVisible();
  await expect(button(page, 'Post to support')).toBeDisabled();
});

for (const name of ['support', 'the-support-desk-of-the-platform'])
  test(`${name} closes on a phone: everything stays in one row, and the foot where it was`, async ({
    page,
    swarms: { support },
  }) => {
    const server = name === 'support' ? support : new Server(name);
    if (server !== support) await server.open(page);
    await page.addInitScript((name) => localStorage.setItem(`name/${name}`, 'dana'), name);
    await page.setViewportSize({ width: 360, height: 640 });
    await write(page, name);
    const tops = async () => [
      (await page.locator('footer').boundingBox())?.y,
      (await text(page).boundingBox())?.y,
    ];
    const rows = () =>
      page.locator('footer button').evaluateAll((all) => {
        return new Set(all.map((one) => one.getBoundingClientRect().top)).size;
      });
    const before = await tops();
    expect(await rows()).toBe(1);
    const post = button(page, `Post to ${name}`);
    await expect(post).toBeInViewport({ ratio: 1 });
    await expect(button(page, 'Read it')).toBeInViewport({ ratio: 1 });
    server.turnOut({ code: 'swarm_closed' });
    await expect(button(page, 'Choose another topic')).toBeInViewport({ ratio: 1 });
    await expect(post).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('closed', { exact: true })).toBeVisible();
    await expect(page.getByText('You are the first.')).toBeHidden();
    expect(await tops()).toEqual(before);
    expect(await rows()).toBe(1);
  });

const WORDS: [string, Refusal][] = [
  ['new key', { code: 'key_changed' }],
  ['signed out', { code: 'bad_credential' }],
  ['closed', { code: 'swarm_closed' }],
  ['too many open', TEN],
];
for (const width of [360, 390])
  for (const swarm of ['support', 'support-of-platform', 'the-support-desk-of-the-platform'])
    test(`whatever word comes behind ${swarm} at ${width}, her text does not move`, async ({
      page,
    }) => {
      const server = new Server(swarm);
      await server.open(page);
      await page.addInitScript((swarm) => localStorage.setItem(`name/${swarm}`, 'dana'), swarm);
      await page.setViewportSize({ width, height: 640 });
      await write(page, swarm);
      const top = async () => (await text(page).boundingBox())?.y;
      const before = await top();
      const add = button(page, 'Topic');
      for (const [word, refusal] of WORDS) {
        await expect(add).toBeVisible();
        expect(await top(), `before ${word}`).toBe(before);
        server.refusal = refusal;
        if (refusal === TEN) await server.cut();
        else server.turnOut(refusal);
        await page.clock.runFor(2_000);
        await expect(add).toHaveCount(0);
        expect(await top(), word).toBe(before);
        server.refusal = null;
        await page.evaluate((swarm) => void window.together.session(swarm).connect(), swarm);
      }
    });

test('open too often: it says what to do, and no button can', async ({
  page,
  swarms: { support },
}) => {
  await write(page);
  support.refusal = TEN;
  await support.cut();
  await page.clock.runFor(2_000);
  await expect(page.getByText('support is open ten times as dana.')).toBeVisible();
  await expect(page.getByText('Close one and I let you in.')).toBeVisible();
  await expect(button(page, 'Post to support')).toBeDisabled();
});

/** The page has lost its line, and tries again only when time goes on. Too much at once, and it goes on
 * before the server has answered. */
const comesTo = (page: Page, says: string) =>
  expect(async () => {
    await page.clock.runFor(1_000);
    await expect(page.locator('footer')).toContainText(says, { timeout: 250 });
  }).toPass();
const NEVER_TWICE = 'It will never be there twice.';
const ONCE_IN = `Once you are in, retrying is safe. ${NEVER_TWICE}`;
const BY_ITSELF = `It goes again by itself. ${NEVER_TWICE}`;
type Barred = {
  refusal: Refusal | null;
  says: string;
  /** While the page tries it again, and after that. A refusal ends it at once. */
  next: [soon: string | null, later: string];
  way?: string;
};
const BARRED: Record<string, Barred> = {
  'new key': {
    refusal: { code: 'key_changed' },
    says: 'support has a new key.',
    next: [null, ONCE_IN],
    way: 'Go in',
  },
  'signed out': {
    refusal: { code: 'bad_credential' },
    says: 'support needs your password again.',
    next: [null, ONCE_IN],
    way: 'Sign in',
  },
  'too many open': {
    refusal: TEN,
    says: 'support is open ten times as dana.',
    next: ['Close one and it goes again by itself.', 'Close one, and retrying is safe.'],
  },
  'new password': {
    refusal: { code: 'bad_credential' },
    says: 'A new password for support is in another tab.',
    next: [BY_ITSELF, ONCE_IN],
  },
  'no connection': {
    refusal: null,
    says: 'It may be there already.',
    next: [BY_ITSELF, `Once the connection is back, retrying is safe. ${NEVER_TWICE}`],
  },
};
for (const [word, { refusal, says, next, way }] of Object.entries(BARRED))
  test(`${word} while a post is on its way: only what goes by itself is said to`, async ({
    page,
    swarms: { support },
  }) => {
    await write(page);
    if (word === 'new password') await changePassword(page, 'support');
    support.refusal = refusal;
    support.onHello = () => refusal !== null;
    support.onAnswer = ({ type }) => type !== 'post';
    await button(page, 'Post to support').click();
    const foot = page.locator('footer');
    const [soon, later] = next;
    for (const how of soon ? [soon, later] : [later]) {
      await comesTo(page, `Not confirmed. ${says}`);
      await expect(foot).toContainText(how);
      await expect(button(page, 'Retry')).toBeDisabled();
      await expect(foot.getByRole('button')).toHaveCount(way ? 2 : 1);
      await page.clock.runFor('05:00');
      // No answer could come in between, and the page would wait long before it tries again.
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
    }
    if (!way) return;
    await button(page, way).click();
    await expect(page.getByRole('note')).toHaveText('the door of support');
  });

test('closed while a post is on its way: it goes nowhere, and she can take her words along', async ({
  page,
  context,
  browserName,
  swarms: { support },
}) => {
  // No other browser lets a test read what is in the clipboard.
  const canRead = browserName === 'chromium';
  if (canRead) await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await write(page);
  support.refusal = { code: 'swarm_closed' };
  support.onAnswer = ({ type }) => type !== 'post';
  await button(page, 'Post to support').click();
  const foot = page.locator('footer');
  await comesTo(page, 'Not confirmed. support is closed.');
  await expect(foot).toContainText('It may be there already. Your words are kept in the Feed.');
  await button(page, 'Copy your words').click();
  await expect(button(page, 'Copied')).toBeVisible();
  if (canRead)
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      'Two schools\nI call them.',
    );
  await expect(foot.getByRole('button')).toHaveCount(1);
});

const FULL: Refusal = { code: 'over_limit', limit: 'items', seconds: 600 };

const posts = ({ calls }: Server) => calls.filter(({ type }) => type === 'post');
async function writeAndWait(page: Page, support: Server): Promise<void> {
  await write(page);
  await addPlan(page);
  support.takesNothing = FULL;
  await button(page, 'Post to support').click();
  await expect(button(page, 'Take back')).toBeVisible();
}
const letIn = async (page: Page, support: Server) => {
  support.takesNothing = null;
  support.refusal = null;
  await page.evaluate(() => void window.together.session('support').connect());
};

for (const [word, refusal, says, way] of [
  ['new key', { code: 'key_changed' }, 'support has a new key.', 'Go in'],
  ['signed out', { code: 'bad_credential' }, 'support needs your password again.', 'Sign in'],
  ['too many open', TEN, 'support is open ten times as dana.', null],
] as [string, Refusal, string, string | null][])
  test(`${word} while a post waits for its hour: she hears why, and once she is in it goes by itself`, async ({
    page,
    swarms: { support },
  }) => {
    await writeAndWait(page, support);
    support.refusal = refusal;
    await support.cut();
    await comesTo(page, `Not posted yet. ${says}`);
    await expect(button(page, 'Take back')).toBeVisible();
    if (way) {
      await button(page, way).click();
      await expect(page.getByRole('note')).toHaveText('the door of support');
    }
    await letIn(page, support);
    await expect(page.locator('footer')).toContainText('it posts by itself.');
    expect(posts(support)).toHaveLength(1);
    await page.clock.fastForward('11:00');
    await page.clock.runFor(10_000);
    await expect.poll(() => posts(support).length).toBe(2);
  });

test('closed while a post waits for its hour: it goes to another swarm with all that is in it', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.store('heron', null, 'releases', ['releases']);
  await writeAndWait(page, support);
  support.turnOut({ code: 'swarm_closed' });
  await expect(page.locator('footer')).toContainText('Not posted. support is closed.');
  await expect(page.locator('footer')).toContainText('Only you see this so far.');
  await button(page, 'Choose another topic').click();
  await button(page, 'releases in platform').click();
  await button(page, 'Post to platform').click();
  await expect.poll(() => posts(platform).length).toBe(1);
  expect(posts(platform)).toMatchObject([
    {
      title: 'Two schools',
      body: expect.stringContaining('I call them.'),
      topics: ['releases'],
      files: [{ name: 'plan.txt' }],
    },
  ]);
  expect(await page.evaluate(() => window.together.wordsIn('support').length)).toBe(0);
});

test('closed while a post waits for its hour, and later open again: it goes only by her own hand', async ({
  page,
  swarms: { support },
}) => {
  await writeAndWait(page, support);
  await button(page, 'Close').click();
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('');
  support.turnOut({ code: 'swarm_closed' });
  await expect.poll(() => page.evaluate(() => window.together.silent.length)).toBe(1);
  await letIn(page, support);
  await expect.poll(() => page.evaluate(() => window.together.boards.length)).toBe(2);
  // Its hour is over, and its line is there.
  await page.clock.fastForward('11:00');
  await button(page, 'Close').click();
  await expect(text(page).first()).toHaveValue('I call them.');
  await expect(page.locator('footer')).toContainText('Not posted yet.');
  const again = button(page, 'Post to support');
  await expect(async () => {
    await page.clock.runFor(1_000);
    await expect(again).toBeEnabled({ timeout: 250 });
  }).toPass();
  await page.clock.runFor(10_000);
  expect(posts(support)).toHaveLength(1);
  await again.click();
  await expect.poll(() => posts(support).length).toBe(2);
});

for (const isReloaded of [false, true])
  test(`closed while a post is on its way${isReloaded ? ', the page loaded anew' : ''}, and soon open again: it goes only by her own hand`, async ({
    page,
    swarms: { support },
  }) => {
    await write(page);
    support.refusal = { code: 'swarm_closed' };
    support.onAnswer = ({ type }) => type !== 'post';
    await button(page, 'Post to support').click();
    await comesTo(page, 'Not confirmed. support is closed.');
    if (isReloaded) {
      await page.reload();
      await expect.poll(() => page.evaluate(() => window.together.silent.length)).toBe(1);
    }
    support.onAnswer = () => true;
    await letIn(page, support);
    await expect.poll(() => support.visitors).toBe(1);
    if (isReloaded) await button(page, 'Close').click();
    await expect(page.locator('footer')).toContainText('Retrying is safe.');
    await page.clock.runFor(10_000);
    await expect(button(page, 'Retry')).toBeEnabled();
    expect(posts(support)).toHaveLength(1);
    await button(page, 'Retry').click();
    await expect(page.getByText('Everyone in support can read it now.')).toBeVisible();
    expect(support.items).toHaveLength(1);
  });

test('closed while a file it needs is sent once more, the page loaded anew, and soon open again: it goes only by her own hand', async ({
  page,
  swarms: { support },
}) => {
  await write(page);
  await addPlan(page);
  await expect(button(page, 'Post to support')).toBeEnabled();
  const { promise, resolve } = Promise.withResolvers<null>();
  support.onCall = ({ type }) => {
    if (type !== 'send_part') return true;
    resolve(null);
    return new Promise(() => {});
  };
  support.takesNothing = { code: 'files_missing', files: [...support.files] };
  support.files.clear();
  await button(page, 'Post to support').click();
  await promise;
  support.turnOut({ code: 'swarm_closed' });
  await expect.poll(() => page.evaluate(() => window.together.silent.length)).toBe(1);
  support.onCall = () => true;
  support.takesNothing = support.refusal = null;
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.together.boards.length)).toBe(2);
  await page.clock.runFor(10_000);
  expect(posts(support)).toHaveLength(1);
  await button(page, 'Close').click();
  await expect(page.locator('footer')).toContainText('Retrying is safe.');
  await button(page, 'Retry').click();
  await expect.poll(() => posts(support).length).toBe(2);
  expect(support.items).toHaveLength(1);
});

test('new key while a post is on its way: once she is in soon, it goes by itself', async ({
  page,
  swarms: { support },
}) => {
  await write(page);
  support.refusal = { code: 'key_changed' };
  support.onAnswer = ({ type }) => type !== 'post';
  await button(page, 'Post to support').click();
  await comesTo(page, 'Not confirmed. support has a new key.');
  support.onAnswer = () => true;
  await letIn(page, support);
  await expect(page.getByText('Everyone in support can read it now.')).toBeVisible();
  expect(posts(support)).toHaveLength(2);
  expect(support.items).toHaveLength(1);
});

for (const [name, isWhole] of [
  ['support', true],
  ['the-support-desk-of-the-platform', false],
] as const)
  test(`${name} closes on a desktop: two lines at most, and the button names it ${isWhole ? 'as before' : 'only aloud'}`, async ({
    page,
    swarms: { support },
  }) => {
    const server = name === 'support' ? support : new Server(name);
    if (server !== support) await server.open(page);
    await page.addInitScript((name) => localStorage.setItem(`name/${name}`, 'dana'), name);
    for (const width of [1440, 820]) {
      await page.setViewportSize({ width, height: 800 });
      server.refusal = null;
      server.takesNothing = null;
      await write(page, name);
      const post = button(page, `Post to ${name}`);
      const read = button(page, 'Read it');
      const before = await read.boundingBox();
      server.turnOut({ code: 'swarm_closed' });
      await expect(page.locator('footer')).toContainText(`${name} is closed.`);
      await expect(post).toBeDisabled();
      const { height } = (await page.locator('footer [role=status]').first().boundingBox()) ?? {};
      expect(height, String(width)).toBeLessThanOrEqual(isWhole ? 28 : 48);
      expect((await post.boundingBox())?.width, String(width)).toBeLessThan(150);
      if (isWhole) expect(await read.boundingBox()).toEqual(before);
    }
  });

test('her other name there never goes, whatever room there is', async ({
  page,
  swarms: { support },
}) => {
  support.name = 'dana-2';
  await page.addInitScript(() => localStorage.setItem('name/support', 'dana-2'));
  const long = new Server('the-support-desk-of-the-platform');
  long.name = 'dana-2';
  await long.open(page);
  await page.addInitScript(
    (swarm) => localStorage.setItem(`name/${swarm}`, 'dana-2'),
    'the-support-desk-of-the-platform',
  );
  await write(page);
  const as = page.getByText('as dana-2', { exact: true });
  const topic = button(page, 'Take #schools away');
  /** How far it is from the first word of the line. */
  const from = async (one: Locator) => {
    const [name, first] = [await one.boundingBox(), await topic.boundingBox()];
    return { x: (name?.x ?? 0) - (first?.x ?? 0), y: (name?.y ?? 0) - (first?.y ?? 0) };
  };
  await expect(as).toBeVisible();
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 640 });
    await expect.poll(async () => (await from(as)).y, String(width)).toBe(0);
  }
  // Behind the swarm it has no room: it begins the next line, and what else is there comes after it.
  await page.evaluate(
    (swarm) => window.together.draft.choose(swarm, ['schools'], []),
    'the-support-desk-of-the-platform',
  );
  await page.setViewportSize({ width: 360, height: 640 });
  await expect.poll(() => from(as)).toEqual({ x: 0, y: 25 });
  expect((await from(button(page, 'Topic'))).y).toBe(25);
  await topic.click();
  await expect(as).toHaveCount(0);
});
