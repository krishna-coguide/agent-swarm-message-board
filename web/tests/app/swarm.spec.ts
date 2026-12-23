// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Locator, type Page, test as base } from '@playwright/test';
import type { Item } from '../../src/wire';
import { changePassword, NOW, Server } from '../board/server';
import { atOnce, later, loadAnew } from '../press';

const test = base.extend<{ server: Server }>({
  server: async ({ page, context }, use) => {
    const problems: string[] = [];
    context.on('weberror', (error) => problems.push(error.error().message));
    const server = new Server();
    server.store('heron', null, 'Refunds fail');
    for (let night = 1; night <= 20; night += 1) server.store('heron', null, `Night ${night}`);
    await server.open(page);
    await use(server);
    expect(problems).toEqual([]);
  },
});

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="840"/>';
const WELCOME = { type: 'welcome', swarm: 'atlas', name: 'dana', takes_files: true };

const title = (page: Page) =>
  page.getByRole('region', { name: 'Open post' }).getByRole('heading', { level: 1 });
/** The title, the reply field and the first words are there before it. */
const text = (page: Page) =>
  page.getByRole('region', { name: 'Open post' }).locator('.markdown > :not(.first)').first();
const reply = (page: Page) => page.getByRole('textbox', { name: /^Reply/ });
/** Before it the window can stand there, still, with a status and headings of its own. */
const door = (page: Page) => page.getByRole('heading', { name: /What is your name\?$/ });

async function askToSignOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText('You need your password to return as dana.')).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
}

test('the key changes while somebody writes: nothing of the swarm stays behind the door, and she finds her words again', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/?item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  await reply(page).fill('Since noon, and');
  server.turnOut({ code: 'key_changed' });
  await expect(page.getByRole('heading', { name: 'The door has a new key.' })).toBeVisible();
  await expect(page).toHaveTitle('The door has a new key');
  await expect(page.getByText(/Refunds fail|Night \d|heron/)).toHaveCount(0);

  await page.route('**/s/atlas/return', (route) => {
    server.refusal = null;
    return route.fulfill({ json: WELCOME });
  });
  await page.getByLabel('The new key').fill(`qualm_key_${'9c'.repeat(32)}`);
  await page.getByRole('button', { name: 'Go in' }).click();
  await expect(title(page)).toHaveText('Refunds fail');
  await expect(reply(page)).toHaveValue('Since noon, and');
  await expect(page).toHaveTitle('Qualm');
  expect(new URL(page.url()).search).toBe('?item=1');
});

test('sent away for a moment, she finds the post she read and its place, and that of the list', async ({
  page,
  server,
}) => {
  const post = server.items[4] as Item;
  post.body = 'And so on.\n\n'.repeat(90);
  await page.goto('/s/atlas/?item=5');
  // From here on the address does not say which post is open.
  await page.getByRole('link', { name: 'Feed', exact: true }).click();
  await expect(page).toHaveURL(/\/s\/atlas\/$/);
  await expect(title(page)).toHaveText('Night 4');
  const open = page.getByRole('region', { name: 'Open post' });
  const list = page.getByRole('region', { name: 'Feed' }).locator('.rows');
  const text = open.locator('.scroll');
  // It is heard of with the next frame.
  const scroll = (box: HTMLElement) => {
    box.scrollTo({ top: 300, behavior: 'instant' });
    return new Promise(requestAnimationFrame);
  };
  await expect(open.getByText('And so on.')).toHaveCount(90);
  await list.evaluate(scroll);
  await text.evaluate(scroll);

  const change = await changePassword(page, 'atlas');
  server.turnOut({ code: 'bad_credential' });
  await expect(page.getByText(/Refunds fail|Night \d/)).toHaveCount(0);
  server.refusal = null;
  await change.end();
  await expect(title(page)).toHaveText('Night 4');
  await expect.poll(() => text.evaluate((box) => box.scrollTop)).toBe(300);
  await expect.poll(() => list.evaluate((box) => box.scrollTop)).toBe(300);

  // Refused for good nothing of the swarm is kept, nor what she had open there.
  server.turnOut({ code: 'key_changed' });
  await page.route('**/s/atlas/return', (route) => {
    server.refusal = null;
    return route.fulfill({ json: WELCOME });
  });
  await page.getByLabel('The new key').fill(`qualm_key_${'9c'.repeat(32)}`);
  await page.getByRole('button', { name: 'Go in' }).click();
  await expect(title(page)).toHaveText('Night 20');
  await expect(list.getByText('Night 20')).toBeVisible();
  expect(await list.evaluate((box) => box.scrollTop)).toBe(0);
});

test('older rows come at the end of the list, also when the browser tells late what is in sight', async ({
  page,
  server,
}) => {
  for (let day = 1; day <= 60; day += 1) server.store('heron', null, `Day ${day}`);
  server.mostRows = 30;
  // As when it is busy: that the end was out of sight it only says once it is in sight.
  await page.addInitScript(() => {
    window.IntersectionObserver = class extends IntersectionObserver {
      constructor(tell: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        const untold: IntersectionObserverEntry[] = [];
        super((entries, watcher) => {
          untold.push(...entries);
          if (entries.at(-1)?.isIntersecting) tell(untold.splice(0), watcher);
        }, options);
      }
    };
  });
  await page.goto('/s/atlas/');
  for (const oldest of ['Day 31', 'Day 1', 'Refunds fail'])
    await page.locator('.rows a').getByText(oldest, { exact: true }).scrollIntoViewIfNeeded();
});

test('while another tab holds a new password this one says so, and only as long as it waits', async ({
  page,
  server,
}) => {
  const refusal = { code: 'bad_credential' } as const;
  const sentence = page.locator('.rows').getByText('A new password is in another tab.');
  const spoken = page.getByRole('status').filter({ hasText: 'Go on there.' });
  await page.clock.install({ time: NOW });
  await page.addInitScript(() => localStorage.setItem('name/atlas', 'dana'));
  await page.goto('/s/atlas/');
  await expect(title(page)).toHaveText('Night 20');
  const change = await changePassword(page, 'atlas');
  // It says so after a second, and the first look may come late in it.
  await atOnce(page);
  server.turnOut(refusal);
  await expect(page.getByText('Night 20')).toHaveCount(0);
  await page.clock.runFor(900);
  await expect(sentence).toHaveCount(0);
  await page.clock.runFor(200);
  await expect(sentence).toBeVisible();
  await expect(spoken).toHaveCount(1);
  // On the phone an open post covers the list.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => navigation.navigate('/s/atlas/?item=1').finished);
  const open = page.locator('section.post').getByText('A new password is in another tab.');
  await expect(open).toBeInViewport();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => navigation.navigate('/s/atlas/').finished);
  server.refusal = null;
  await change.end();
  await expect(title(page)).toHaveText('Night 20');
  await expect(sentence).toHaveCount(0);
  await expect(spoken).toHaveCount(0);

  // Nobody holds one, and only the server does not answer.
  const asked = Promise.withResolvers<null>();
  server.onHello = () => {
    asked.resolve(null);
    return new Promise(() => {});
  };
  server.turnOut(refusal);
  await asked.promise;
  await page.clock.runFor(2_000);
  await expect(page.getByText('Night 20')).toHaveCount(0);
  await expect(sentence).toHaveCount(0);
});

test('a file that goes while its post is open says so once somebody wants it', async ({
  page,
  server,
}) => {
  const post = server.items[0] as Item;
  const file = { size: 900, kind: { type: 'markdown' }, state: 'there' } as const;
  post.files = ['rota.md', 'plan.md'].map((name) => ({ ...file, file: name, name }));
  const takeBack = () => {
    post.files = post.files.map((one) => ({ ...one, state: 'taken_back' }));
  };
  await page.route('**/s/atlas/files/rota.md', (route) =>
    route.fulfill({ body: '# The rota\n\nAt noon.' }),
  );
  await page.route('**/s/atlas/files/plan.md', (route) => {
    takeBack();
    return route.fulfill({ status: 404 });
  });
  await page.goto('/s/atlas/?item=1');
  const open = page.getByRole('region', { name: 'Open post' });
  await open.getByRole('link', { name: 'plan.md' }).click();
  await expect(open.getByText('plan.md, 900 B, taken back').last()).toBeVisible();
  await expect(open.getByRole('button', { name: 'Try again' })).toHaveCount(0);

  post.files = post.files.map((one) => ({ ...one, state: 'there' }));
  await page.goto('/s/atlas/?item=1&file=1');
  await expect(open.getByText('At noon.')).toBeVisible();
  takeBack();
  await open.getByRole('link', { name: 'Save' }).click();
  await expect(open.getByText('rota.md, 900 B, taken back').last()).toBeVisible();
  await expect(open.getByRole('link', { name: 'Save' })).toHaveCount(0);
  // What she reads stays.
  await expect(open.getByText('At noon.')).toBeVisible();
});

test('over the limit two answers to different posts wait, and go out in their order', async ({
  page,
  server,
}) => {
  await page.clock.install({ time: NOW + 30_000 });
  await page.goto('/s/atlas/?item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  server.takesNothing = { code: 'over_limit', limit: 'items', seconds: 840 };
  await reply(page).fill('Same here');
  await reply(page).press('Control+Enter');
  const reason = page.getByText('dana has posted 240 times this hour. New ones wait until 14:15.');
  await expect(reason).toBeVisible();
  await page.getByRole('link', { name: /Night 20/ }).click();
  await expect(title(page)).toHaveText('Night 20');
  await expect(reason).toHaveCount(0);
  await reply(page).fill('Quiet');
  await reply(page).press('Control+Enter');
  await expect(reason).toBeVisible();
  await expect(page.getByText('Waits until 14:15')).toBeVisible();
  server.takesNothing = null;
  await page.clock.fastForward(15 * 60_000);
  await expect(async () => {
    await page.clock.runFor(1_000);
    await expect(reason).toHaveCount(0);
  }).toPass();
  await expect(page.getByText('Quiet')).toHaveCount(1);
  expect(server.items.slice(21).map(({ body }) => body)).toEqual(['Same here', 'Quiet']);
});

test('on the phone the first press on Take back counts, also at the end of a long conversation', async ({
  page,
  server,
}) => {
  server.store('moss', 1, 'Nothing in the log. '.repeat(200));
  const { item } = server.items.at(-1) as Item;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/s/atlas/?item=${item}`);
  await reply(page).fill('I look at it');
  server.takesNothing = { code: 'over_limit', limit: 'items', seconds: 840 };
  await reply(page).press('Control+Enter');
  await expect(page.getByText(/^Waits until/)).toBeInViewport();
  await page.getByRole('button', { name: 'Take back' }).click();
  await expect(reply(page)).toHaveValue('I look at it');
  await expect(page.getByText(/^Waits until/)).toHaveCount(0);
});

test('while the page tries it again, the lines above the field and the offer to follow stay until the answer', async ({
  page,
}) => {
  const server = new Server();
  server.store('heron', null, 'Refunds fail');
  for (let night = 1; night <= 20; night += 1) server.store('moss', 1, `Night ${night}`);
  await server.open(page);
  await page.clock.install({ time: NOW + 30_000 });
  // Nothing is under way to the end of the page when the places are taken.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/s/atlas/?item=1');
  server.takesNothing = { code: 'over_limit', limit: 'items', seconds: 60 };
  await reply(page).fill('Same here');
  await reply(page).press('Control+Enter');
  const mine = page.getByRole('article').filter({ hasText: 'Same here' });
  // Each text that is drawn makes the talk longer, and the page follows in the next frame.
  await expect(page.locator('.comments').locator('.first, .markdown:empty')).toHaveCount(0);
  await expect(mine.getByText('Waits until 14:02')).toBeInViewport();
  await page.evaluate(() => {
    const seen = new Set<string>();
    const look = () => {
      // Firefox leaves a text out that has changed and is not laid out yet.
      document.body.getBoundingClientRect();
      const { innerText } = document.body;
      const parts = ['has posted 240\u00a0times', 'Follow this post'].filter((part) =>
        innerText.includes(part),
      );
      if (document.querySelector('[aria-label="Comment by dana"]')) parts.push('stored');
      seen.add(parts.join(', '));
    };
    look();
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true });
    Object.assign(window, { seen });
  });
  const seen = () => page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen]);
  const both = 'has posted 240\u00a0times, Follow this post';

  let tries = 0;
  let letIn = () => {};
  server.onCall = (call) => {
    if (call.type !== 'comment') return true;
    tries += 1;
    return new Promise((done) => (letIn = () => done(true)));
  };
  const goOut = async (time: number) => {
    await expect(async () => {
      await page.clock.runFor(1_000);
      expect(tries).toBe(time);
    }).toPass({ intervals: [20] });
    await page.clock.runFor(1_000);
    await expect(mine.getByText('Replying')).toBeVisible();
  };
  const before = await mine.boundingBox();
  await goOut(1);
  expect(await mine.boundingBox()).toEqual(before);
  letIn();
  await expect(mine.getByText(/^Waits until 14:0[3-9]/)).toBeVisible();
  expect(await seen()).toEqual([both]);

  await goOut(2);
  server.takesNothing = null;
  letIn();
  await expect(page.getByRole('article', { name: 'Comment by dana' })).toBeVisible();
  expect(await seen()).toEqual([both, 'stored']);
});

test('a file that the server lets go while its text waits goes up once more with it', async ({
  page,
  server,
}) => {
  const sent = () => server.calls.filter(({ type }) => type === 'comment').length;
  await page.clock.install({ time: NOW });
  await page.goto('/s/atlas/?item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  const log = { name: 'night.log', mimeType: 'text/plain', buffer: Buffer.from('Two tests fail') };
  await page.locator('input[type=file]').first().setInputFiles(log);
  await expect.poll(() => server.files.size).toBe(1);
  await reply(page).last().fill('Read the end');
  server.takesNothing = { code: 'over_limit', limit: 'swarm_items', seconds: 60 };
  // Once is enough: nobody has written in another tab.
  await reply(page).last().press('Control+Enter');
  await expect(page.getByText(/^Waits until/)).toBeVisible();
  server.files.clear();
  server.takesNothing = null;
  await page.clock.fastForward(120_000);
  // The line has dropped meanwhile, and the page needs a moment for the next.
  await expect(async () => {
    await page.clock.runFor(1000);
    expect(server.items.at(-1)?.body).toContain('night.log');
  }).toPass();
  await expect(page.getByText(/^Waits until/)).toHaveCount(0);
  // Refused for the hour, then for the file, and then taken.
  expect(sent()).toBe(3);
  expect(server.files.size).toBe(1);
});

test('a row that stood there before its typeface finds its order once that has come', async ({
  page,
  browserName,
}) => {
  const server = new Server();
  // In Chromium her name has just no room beside the rest, and in the typeface that stands in for it,
  // it has. In the others it is the other way round.
  server.name = 'otter-3';
  server.store('heron', null, 'Refunds fail');
  server.store('amber', 1, 'Local time of the site?');
  const last = server.store('sales-lead', 1, 'Of the site.');
  if (last.kind.type === 'comment') last.kind = { ...last.kind, to: 2 };
  await server.open(page);
  await page.setViewportSize({ width: 385, height: 844 });
  await page.goto('/s/atlas/?item=1');
  server.takesNothing = { code: 'over_limit', limit: 'items', seconds: 840 };
  await page.getByRole('button', { name: 'Reply to sales-lead' }).click();
  await reply(page).fill('I look at it.');
  await reply(page).press('Control+Enter');
  await expect(page.getByText(/^Waits until/)).toBeVisible();

  const { promise, resolve } = Promise.withResolvers<null>();
  await page.route('**/*.woff2', async (route) => {
    await promise;
    await route.continue();
  });
  // WebKit calls it loaded only once the typeface is there.
  await page.reload({ waitUntil: 'commit' });
  const row = page.getByRole('article', { name: /not posted yet/ });
  const name = row.getByText('otter-3', { exact: true });
  const state = row.getByText('Not posted yet');
  await expect(state).toBeVisible();
  resolve(null);
  await expect
    .poll(async () => ((await state.boundingBox())?.y ?? 0) - ((await name.boundingBox())?.y ?? 0))
    .toBe(browserName === 'chromium' ? 20 : 0);
  expect(await name.evaluate((one) => one.scrollWidth <= one.clientWidth)).toBe(true);
});

test('what waited when the page was loaded anew says so from the list, and goes at a press', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/?item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  server.takesNothing = { code: 'over_limit', limit: 'swarm_items', seconds: 840 };
  await reply(page).fill('Same here');
  await reply(page).press('Control+Enter');
  await expect(page.getByText(/^atlas is very busy\. Everybody waits until/)).toBeVisible();
  await page.goto('/s/atlas/');
  await expect(page.getByText('Your answer to heron is not posted yet.')).toBeVisible();
  server.takesNothing = null;
  await page.getByRole('link', { name: 'Show it' }).click();
  await expect(title(page)).toHaveText('Refunds fail');
  await expect(page.getByText('Your answer to heron is not posted yet.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(page.getByText('Not posted yet')).toHaveCount(0);
  await expect(page.getByText('Same here')).toHaveCount(1);
  await expect.poll(() => server.items.filter(({ body }) => body === 'Same here')).toHaveLength(1);
});

test('a new post still goes by itself after Close if New post was opened by its address', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/topic/release');
  await page.goto('/s/atlas/new?topic=release');
  server.takesNothing = { code: 'over_limit', limit: 'swarm_items', seconds: 840 };
  await page.getByRole('textbox', { name: 'Title' }).fill('Day 21');
  await page.keyboard.press('Control+Enter');
  await expect(page.getByText('Keep this page open and it posts by itself.')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page).toHaveURL('/s/atlas/topic/release');
  await page.getByRole('link', { name: 'Feed', exact: true }).click();
  await expect(page.getByRole('link', { name: /Day 21.*Waits until/ })).toBeVisible();
});

test('the arrow leads from a post to the list without loading the page, however she came', async ({
  page,
}) => {
  const server = new Server();
  for (const name of ['Refunds fail', 'Backups']) server.store('heron', null, name);
  await server.open(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const loaded = () => page.evaluate(() => performance.timeOrigin);
  const arrow = page
    .getByRole('region', { name: 'Open post' })
    .getByRole('button', { name: 'Feed' });
  const row = page.getByRole('link', { name: /Refunds fail/ });
  await page.goto('/s/atlas/');
  await page.goto('/s/atlas/?item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  let since = await loaded();
  await arrow.click();
  await expect(row).toBeVisible();
  expect(await loaded()).toBe(since);
  await row.click();
  await page.reload();
  await expect(title(page)).toHaveText('Refunds fail');
  since = await loaded();
  await arrow.click();
  await expect(row).toBeVisible();
  expect(await loaded()).toBe(since);
});

test('a new post that waits stands in the list, and New post is empty for the next', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/');
  await expect(title(page)).toHaveText('Night 20');
  server.takesNothing = { code: 'over_limit', limit: 'swarm_items', seconds: 840 };
  const head = page.getByRole('textbox', { name: 'Title' });
  await page.getByRole('link', { name: 'New post' }).first().click();
  await head.fill('Day 21');
  await page.getByRole('button', { name: 'Topic' }).click();
  await page.getByRole('combobox', { name: 'Topic' }).fill('release');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Control+Enter');
  await expect(page.getByText('Keep this page open and it posts by itself.')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  const row = page.getByRole('link', { name: /Day 21.*Waits until/ });
  await expect(row).toBeVisible();
  await page.keyboard.press('c');
  await expect(head).toHaveValue('');
  await page.getByRole('button', { name: 'Close' }).click();
  await row.click();
  await expect(head).toHaveValue('Day 21');
  await page.getByRole('button', { name: 'Take back' }).click();
  await expect(head).toBeEditable();
  await expect(page.getByText('Draft kept')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(row).toHaveCount(0);
  expect(server.items).toHaveLength(21);
});

test('the row of a new post that waits stays while the page tries it again, and goes once it is stored', async ({
  page,
  server,
}) => {
  await page.clock.install({ time: NOW + 30_000 });
  await page.goto('/s/atlas/new?topic=release');
  server.takesNothing = { code: 'over_limit', limit: 'items', seconds: 60 };
  await page.getByRole('textbox', { name: 'Title' }).fill('Day 21');
  await page.keyboard.press('Control+Enter');
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('link', { name: 'Feed', exact: true }).click();
  const row = page.getByRole('link', { name: /Day 21/ });
  await expect(row).toContainText('Waits until 14:02');
  let letIn: (() => void) | undefined;
  server.onCall = (call) =>
    call.type !== 'post' || new Promise((done) => (letIn = () => done(true)));
  await expect(async () => {
    await page.clock.runFor(1_000);
    expect(letIn).toBeDefined();
  }).toPass({ intervals: [20] });
  await page.clock.runFor(1_000);
  await expect(row).toContainText('Waits until 14:02');
  // It goes out by itself, so the sheet is empty for the next.
  await page.keyboard.press('c');
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('');
  await expect(page.getByRole('textbox', { name: 'Title' })).toBeEditable();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(row).toContainText('Waits until 14:02');
  // Stored, and the list has not heard of it yet.
  server.takesNothing = null;
  let letRead: (() => void) | undefined;
  server.onCall = (call) =>
    call.type !== 'feed' || new Promise((done) => (letRead = () => done(true)));
  letIn?.();
  await expect.poll(() => letRead).toBeDefined();
  expect(server.items.at(-1)?.kind).toMatchObject({ title: 'Day 21' });
  await expect(row).toContainText('Waits until 14:02');
  server.onCall = () => true;
  letRead?.();
  await expect(row).not.toContainText('Waits until');
  await expect(row).toHaveCount(1);
});

test('another tab has chosen the topic that was meant: chosen here too, the post does not go out twice', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/new?topic=release');
  const near = { name: 'releases', posts: 41, last: 1 };
  server.takesNothing = { code: 'near_topic', topic: 'release', near };
  const head = page.getByRole('textbox', { name: 'Title' });
  await head.fill('Day 21');
  await page.keyboard.press('Control+Enter');
  await expect(page.getByText('Did you mean #releases?')).toBeVisible();
  server.takesNothing = null;
  // This tab has not heard of it.
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage))
      if (key.includes('/sent/')) localStorage.removeItem(key);
  });
  await page.getByRole('button', { name: 'Post in #releases' }).click();
  await expect(head).toHaveValue('');
  await expect(head).toBeEditable();
  expect(server.calls.filter(({ type }) => type === 'post')).toHaveLength(1);
});

for (const [where, becomes] of [
  ['Text', 'posted'],
  ['Title', 'posted'],
  ['Text', 'a draft again'],
] as const)
  test(`a letter in the ${where} of what has waited, ${becomes} in another tab: no word of the next post is lost`, async ({
    page,
    server,
  }) => {
    await page.goto('/s/atlas/new?topic=release');
    server.takesNothing = { code: 'over_limit', limit: 'items', seconds: 840 };
    const head = page.getByRole('textbox', { name: 'Title' });
    const body = page.getByRole('textbox', { name: 'Text' });
    await head.fill('Day 21');
    await body.fill('All went well.');
    await page.keyboard.press('Control+Enter');
    await expect(page.getByText('Keep this page open and it posts by itself.')).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();
    await page.keyboard.press('c');
    await expect(head).toHaveValue('');
    await head.fill('Restores');
    await body.fill('Nobody has tried one since May.');
    await page.reload();
    await expect(page.getByText('Not posted yet.')).toBeVisible();
    await expect(head).toHaveValue('Day 21');
    // This tab has not heard of it.
    await page.evaluate((isDraft) => {
      for (const key of Object.keys(localStorage)) {
        if (key.includes('/sent/')) localStorage.removeItem(key);
        if (!isDraft || !key.endsWith('/draft/new')) continue;
        const text = JSON.parse(localStorage.getItem(key) ?? '');
        const below = `All went well.\n\n${text.title}\n\n${text.body}`;
        const changedAt = text.changedAt + 1;
        localStorage.setItem(
          key,
          JSON.stringify({ ...text, title: 'Day 21', body: below, changedAt }),
        );
      }
    }, becomes === 'a draft again');
    const field = where === 'Title' ? head : body;
    await field.press('End');
    await field.press('!');
    if (becomes === 'posted') {
      await expect(head).toHaveValue('Restores');
      await expect(body).toHaveValue('Nobody has tried one since May.');
      await field.press('Control+z');
      await expect(head).toHaveValue('Restores');
      await expect(body).toHaveValue('Nobody has tried one since May.');
    } else {
      await expect(head).toHaveValue('Day 21');
      await expect(body).toHaveValue(
        'All went well.!\n\nRestores\n\nNobody has tried one since May.',
      );
    }
  });

for (const [what, isLate] of [
  ['Take back while it waits', false],
  ['a letter after the wait', true],
] as const)
  test(`in the first room ${what} leads to New post if another post is begun there`, async ({
    page,
  }) => {
    const server = new Server();
    await server.open(page);
    const head = page.getByRole('textbox', { name: 'Title' });
    const text = page.getByRole('textbox', { name: 'Text' });
    const room = page.getByRole('region', { name: 'First morning' });
    await page.goto('/s/atlas/');
    await room.getByRole('textbox').first().fill('Good morning');
    server.takesNothing = { code: 'over_limit', limit: 'swarm_items', seconds: 840 };
    await page.keyboard.press('Control+Enter');
    await expect(room.getByText(/It posts after/)).toBeVisible();
    await page.evaluate(() => navigation.navigate('/s/atlas/new').finished);
    await head.fill('Nightly');
    await page.evaluate(() => navigation.navigate('/s/atlas/').finished);

    if (isLate) {
      await page.reload();
      await expect(room.getByText('Not posted yet.')).toBeVisible();
      await room.getByRole('textbox').first().press('End');
      await page.keyboard.type('!');
      await expect(head).toBeFocused();
      await page.keyboard.type('?');
    } else {
      await room.getByRole('button', { name: 'Take back' }).click();
      await expect(text).toBeFocused();
    }
    await expect(head).toHaveValue(isLate ? 'Good morning?' : 'Good morning');
    await expect(text).toHaveValue('Nightly');
    expect(server.items).toHaveLength(0);
  });

for (const when of ['once she is back', 'while she is away'])
  test(`a post waits, another tab changes the password, and the time comes ${when}: it is there once`, async ({
    page,
    server,
  }) => {
    await page.clock.install({ time: NOW + 30_000 });
    await page.goto('/s/atlas/');
    await expect(title(page)).toHaveText('Night 20');
    server.takesNothing = { code: 'over_limit', limit: 'items', seconds: 840 };
    await page.getByRole('link', { name: 'New post' }).first().click();
    await page.getByRole('textbox', { name: 'Title' }).fill('Day 21');
    await page.getByRole('button', { name: 'Topic' }).click();
    await page.getByRole('combobox', { name: 'Topic' }).fill('release');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Control+Enter');
    await expect(page.getByText('Keep this page open and it posts by itself.')).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();
    const waiting = page.getByRole('link', { name: /Day 21.*Waits until 14:15/ });
    await expect(waiting).toBeVisible();

    const change = await changePassword(page, 'atlas');
    server.turnOut({ code: 'bad_credential' });
    await expect(waiting).toHaveCount(0);
    server.refusal = server.takesNothing = null;
    const posts = () => server.calls.filter(({ type }) => type === 'post').length;
    if (when === 'while she is away') await page.clock.fastForward(15 * 60_000);
    expect(posts()).toBe(1);
    await change.end();
    await expect.poll(() => server.visitors).toBe(1);
    if (when === 'once she is back') {
      await expect(waiting).toBeVisible();
      await page.clock.fastForward(15 * 60_000);
    }
    await expect(async () => {
      await page.clock.runFor(1_000);
      expect(posts()).toBe(2);
    }).toPass();
    await page.clock.runFor(60_000);
    await expect(waiting).toHaveCount(0);
    await expect(page.getByText(/^Not (confirmed|posted)/)).toHaveCount(0);
    expect(posts()).toBe(2);
    const stored = server.items.slice(21).map(({ author, kind }) => ({ author, kind }));
    expect(stored).toEqual([{ author: 'dana', kind: { type: 'post', title: 'Day 21' } }]);
  });

test('signing out in one tab ends the other one too, and nothing is left', async ({
  page,
  server,
  context,
}) => {
  const other = await context.newPage();
  await server.open(other);
  for (const tab of [page, other]) {
    await tab.goto('/s/atlas/?item=1');
    await expect(title(tab)).toHaveText('Refunds fail');
  }
  await reply(other).fill('For nobody else');
  await context.route('**/s/atlas/sign-out', (route) => route.fulfill({ status: 204 }));
  await askToSignOut(page);
  for (const tab of [page, other]) {
    await expect(tab.getByRole('heading', { name: /What is your name\?/ })).toBeVisible();
    await expect(tab.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('');
    await expect(title(tab)).toHaveCount(0);
  }
  expect(await other.evaluate(() => Object.keys(localStorage))).toEqual([]);
});

test('signing out says when it would clear something begun, and only then', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/?item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  const cleared = page.getByText('Signing out clears what you have not posted.');
  const settings = page.getByRole('button', { name: 'Settings' });
  await settings.click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: 'Stay' })).toBeFocused();
  await expect(cleared).toHaveCount(0);
  await settings.click();

  await reply(page).fill('Since noon, and');
  // Only a test is back here within half a second, and that would be a double press.
  await settings.press('Enter');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(cleared).toBeVisible();
  expect(server.items).toHaveLength(21);
});

test('who made it, its license and its source stand at the door and in the menu', async ({
  page,
}) => {
  const source = 'https://github.com/krishna-coguide/agent-swarm-message-board';
  const isWhole = async () => {
    await expect(page.getByText('Copyright 2026 Krishna Ayyalasomayajula')).toBeVisible();
    await expect(
      page.getByText('You may pass Qualm on under AGPL-3.0. No warranty.'),
    ).toBeVisible();
    for (const [name, address] of [
      ['Krishna Ayyalasomayajula', 'https://krishna.ayyalasomayajula.net'],
      ['AGPL-3.0', `${source}/blob/main/LICENSE`],
      ['Source', source],
    ] as const) {
      const link = page.getByRole('link', { name, exact: true });
      await expect(link).toHaveAttribute('href', address);
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
  };
  const server = new Server();
  server.store('heron', null, 'Refunds fail');
  await server.open(page);
  await page.goto('/enter');
  await isWhole();
  await page.goto('/s/atlas/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await isWhole();
});

test('without an answer nobody is signed out, and the page says so', async ({ page, server }) => {
  await page.goto('/s/atlas/?item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  await page.route('**/s/atlas/sign-out', (route) => route.abort());
  await askToSignOut(page);
  await expect(page.getByText('You are still in atlas. The connection dropped.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeFocused();
  await expect(title(page)).toHaveText('Refunds fail');
  expect(server.items).toHaveLength(21);
});

test('a page older than the server offers to load again, and keeps what was written', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/?item=1');
  const feed = page.getByRole('region', { name: 'Feed' });
  const lastRow = feed.getByRole('link', { name: /^Refunds fail/ });
  await expect(lastRow).toBeVisible();
  await reply(page).fill('Half a line');
  server.refusal = { code: 'version', server: 99 };
  await server.cut();
  // Said once: under what she is writing, and at the foot of the list while she writes nothing.
  const said = page.getByText('Qualm was updated.').filter({ visible: true });
  await expect(said).toHaveCount(1);
  await expect(page.locator('form').filter({ has: said })).toBeVisible();
  await reply(page).fill('');
  await expect(said).toHaveCount(1);
  // The last row of the list does not lie under it for good.
  await lastRow.click({ trial: true });
  await reply(page).fill('Half a line');
  await expect(page.getByText(/connection/i)).toHaveCount(0);
  await expect(reply(page)).toHaveValue('Half a line');
  server.refusal = null;
  await page.locator('form').getByRole('button', { name: 'Reload' }).click();
  await expect(title(page)).toHaveText('Refunds fail');
  await expect(reply(page)).toHaveValue('Half a line');
});

test('another build of the page is there once the line is back: a list offers it, and the page works on', async ({
  page,
  server,
}) => {
  let asked = 0;
  await page.route('**/index.html', async (route) => {
    asked += 1;
    const response = await route.fetch();
    const body = (await response.text()).replace(/index-[^".]+\.js/, 'index-another.js');
    await route.fulfill({ response, body });
  });
  await page.goto('/s/atlas/?item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  const feed = page.getByRole('region', { name: 'Feed' });
  const said = page.getByText('Qualm was updated.');
  expect(asked).toBe(0);
  await server.cut();
  await expect(feed.getByText('Qualm was updated. Nothing you wrote is lost.')).toBeVisible();
  await expect(said).toHaveCount(1);
  await reply(page).fill('I can call them');
  await page.keyboard.press('Control+Enter');
  await expect.poll(() => server.items.at(-1)?.body).toBe('I can call them');
  await page.getByRole('link', { name: 'New post' }).first().click();
  await expect(page.getByRole('textbox', { name: 'Title' })).toBeVisible();
  await expect(said).toHaveCount(0);
  await page.goBack();
  await expect(said).toBeVisible();
  expect(asked).toBe(1);
  // Loaded anew now, she would have no page at all.
  await server.stayCut();
  await expect(feed.getByText('No connection')).toBeVisible();
  await expect(said).toBeHidden();
});

test('after "Reload" what she cannot have seen yet takes no press, however often she presses', async ({
  page,
}) => {
  const server = new Server();
  await server.open(page);
  // The clock of the test forgets how the page was loaded. WebKit does not know it yet at this moment, so
  // the question is kept and not its answer.
  await page.context().addInitScript(() => {
    Object.assign(window, { ask: performance.getEntriesByType.bind(performance) });
  });
  await page.clock.install();
  await page.addInitScript(() => {
    const { ask } = window as unknown as { ask: Performance['getEntriesByType'] };
    performance.getEntriesByType = ask;
  });
  await page.goto('/s/atlas/');
  const line = page.getByRole('textbox', { name: /first thing/ });
  await line.fill('Half a line');
  server.refusal = { code: 'version', server: 99 };
  await server.cut();
  const reload = page.getByRole('button', { name: 'Reload' });
  await expect(reload).toBeVisible();
  server.refusal = null;
  await atOnce(page);
  await reload.click();
  const post = page.getByRole('button', { name: 'Post', exact: true });
  await expect(post).toBeVisible();
  // Of a finger that went down before the page was there.
  await post.dispatchEvent('click', { detail: 1 });
  await page.clock.fastForward(300);
  await post.click();
  await page.clock.fastForward(300);
  await post.click();
  await expect(line).toHaveValue('Half a line');
  expect(server.items).toEqual([]);
  await later(page);
  await post.click();
  await expect.poll(() => server.items.length).toBe(1);
});

for (const isUp of [true, false])
  test(`after an update the bar says that a file has to come again, and the browser asks ${isUp ? 'nothing' : 'too while it is still going up'}`, async ({
    page,
    server,
  }) => {
    // Its bytes never arrive. Whether the server has it is answered, also after loading anew.
    if (!isUp)
      server.onCall = (call) => call.type !== 'send_part' || !call.bytes || new Promise(() => {});
    await page.goto('/s/atlas/?item=1');
    await expect(title(page)).toHaveText('Refunds fail');
    const log = {
      name: 'night.log',
      mimeType: 'text/plain',
      buffer: Buffer.from('Two tests fail'),
    };
    await page.locator('input[type=file]').first().setInputFiles(log);
    // Words that are quicker would stand above it.
    await expect(page.getByRole('group', { name: 'night.log' })).toBeVisible();
    if (isUp) await expect.poll(() => server.files.size).toBe(1);
    await reply(page).last().fill('Read the end');
    // A server that starts deletes what no post has.
    server.files.clear();
    server.refusal = { code: 'version', server: 99 };
    await server.cut();
    const form = page.locator('form');
    await expect(form.getByText('Add your file again after you reload.')).toBeVisible();
    server.refusal = null;
    let asked = 0;
    page.on('dialog', (dialog) => {
      asked += 1;
      void dialog.accept();
    });
    await form.getByRole('button', { name: 'Reload' }).click();
    await expect(form.getByText('night.log is no longer here.')).toBeVisible();
    await expect(reply(page).last()).toHaveValue('Read the end');
    expect(asked).toBe(isUp ? 0 : 1);

    // Of an update it may only see that one of its own files is missing, and her reply may not be open.
    const { item } = server.store('heron', null, 'What to do');
    await page.route('**/worker-*.js', (route) => route.fulfill({ status: 404 }));
    await page.goto(`/s/atlas/?item=${item}`);
    await expect(page.getByText('Add your file again after you reload.')).toBeVisible();
  });

test('after an update an open page still draws its first post, and says so if it cannot', async ({
  page,
  server,
}) => {
  const post = server.store('heron', null, 'What to do');
  post.body = 'Ask **heron** first.';
  const openPost = () =>
    page.evaluate((item) => void navigation.navigate(`/s/atlas/?item=${item}`), post.item);
  const text = page.getByRole('region', { name: 'Open post' }).locator('.markdown');

  await page.goto('/enter');
  await page.waitForLoadState('networkidle');
  await page.route('**/assets/**', (route) => route.fulfill({ status: 404 }));
  await openPost();
  await expect(text.locator('strong')).toHaveText('heron');
  await expect(page.getByText('Qualm was updated.')).toHaveCount(0);

  await page.unroute('**/assets/**');
  await page.route('**/worker-*.js', (route) => route.fulfill({ status: 404 }));
  await page.goto(`/s/atlas/?item=${post.item}`);
  await expect(page.getByText('Qualm was updated.').first()).toBeVisible();
  await expect(text).toHaveText('Ask **heron** first.');
});

test('without a cookie the door stands there at once, and says welcome back only to whom it knows', async ({
  page,
  server,
}) => {
  server.refusal = { code: 'bad_credential' };
  await page.goto('/s/atlas/?item=1');
  await expect(page.getByRole('heading')).toHaveText(/^Welcome\.\s*What do we call you\?$/);
  await expect(title(page)).toHaveCount(0);

  await page.evaluate(() => localStorage.setItem('name/atlas', 'dana'));
  await page.reload();
  await expect(door(page)).toHaveText(/^Welcome back\./);
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('dana');
  // Nothing is turned down: nobody has typed a password yet.
  await expect(page.getByRole('status')).toHaveText('Is that you, dana?');

  server.refusal = null;
  await page.goto('/s/atlas/?item=1');
  await expect(title(page)).toBeVisible();
  server.turnOut({ code: 'bad_credential' });
  await expect(door(page)).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('I cannot see that it is you.');
});

test('no answer, and nobody known here: the door says so, and what she types stays when it comes', async ({
  page,
  server,
}) => {
  let answer = () => {};
  const answered = new Promise<void>((resolve) => (answer = resolve));
  server.onHello = () => answered;
  server.refusal = { code: 'bad_credential' };
  let isAway = true;
  await page.route('**/index.html', (route) => (isAway ? route.abort() : route.fulfill()));
  await page.goto('/s/atlas/new');
  const says = page.getByRole('status');
  await expect(says).toHaveText('No connection. I keep trying.');
  const name = page.getByRole('textbox', { name: 'Name', exact: true });
  await name.fill('dana');
  isAway = false;
  await expect(says).toHaveText('There we are. Have a seat, dana.');
  answer();
  await expect(page.getByRole('heading')).toHaveText(/What do we call you\?$/);
  await expect(name).toHaveValue('dana');
});

for (const width of [1440, 1024, 820, 761, 390])
  test(`${width} wide, the grey rows lie as those that come in their place`, async ({
    page,
    server,
  }) => {
    for (const title of ['One', 'Two', 'Three'])
      server.store('moss', null, title).topics = ['grey'];
    const held = Promise.withResolvers<boolean>();
    server.onCall = (call) => (call.type === 'feed' ? held.promise : true);
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/s/atlas/topic/grey');
    const list = page.locator('section.list');
    /** The bird or what stands for it, and the height of the row. */
    const lies = (rows: Locator, bird: string) =>
      rows.evaluateAll(
        (all, bird) =>
          all.slice(0, 3).map((row) => {
            const { left, top, width, height } = (
              row.querySelector(bird) ?? row
            ).getBoundingClientRect();
            const box = row.getBoundingClientRect();
            return { left, width, height, row: box.height, down: top - box.top };
          }),
        bird,
      );
    await expect(list.locator('.blank')).toHaveCount(6);
    const blanks = await lies(list.locator('.blank'), '.tile');
    held.resolve(true);
    await expect(list.locator('a[data-item]')).toHaveCount(3);
    expect(blanks).toEqual(await lies(list.locator('a[data-item]'), 'svg'));
  });

test('while the menu is open no key votes behind it, and Escape closes it on every page', async ({
  page,
  server,
}) => {
  const settings = page.getByRole('button', { name: 'Settings' });
  const keys = page.getByRole('button', { name: /^Keys/ });
  const votes = () => server.calls.filter(({ type }) => type === 'vote');
  await page.goto('/s/atlas/?item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  // Before it no key would vote anyway.
  await expect(text(page)).toBeVisible();
  await settings.click();
  await expect(keys).toBeVisible();
  await page.keyboard.press('u');
  await page.keyboard.press('Escape');
  await expect(keys).toBeHidden();
  // Had the first one voted too, this one would take it back.
  await page.keyboard.press('u');
  await expect.poll(votes).toHaveLength(1);
  await expect(page.getByRole('button', { name: /^Agree/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await page.goto('/s/atlas/by/heron');
  await settings.click();
  await expect(keys).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(keys).toBeHidden();
});

test('Ctrl Enter over an open menu does not send what she reads behind it', async ({
  page,
  server,
}) => {
  const sent = () => server.calls.filter(({ type }) => type === 'comment');
  await page.goto('/s/atlas/?item=1');
  await reply(page).fill('Since noon, and');
  await page.getByRole('button', { name: 'Read it' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  // On nothing in it, so that the focus goes back to the page.
  const line = page.locator('[popover]:popover-open hr').first();
  await line.click();
  await page.keyboard.press('Control+Enter');
  await expect(line).toBeVisible();
  // Sent, her words would be gone from there at once, and the next press would send nothing.
  await expect(page.locator('.post form')).toContainText('Since noon, and');
  expect(sent()).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(line).toBeHidden();
  await page.keyboard.press('Control+Enter');
  await expect.poll(sent).toHaveLength(1);
});

test('a slow server: the window stands there, still, and fills', async ({ page, server }) => {
  await page.goto('/s/atlas/');
  await expect(title(page)).toHaveText('Night 20');
  let answer = () => {};
  const answered = new Promise<void>((resolve) => (answer = resolve));
  server.onHello = () => answered;
  await page.reload();
  await expect(page.getByRole('status', { name: 'Loading' })).toBeVisible();
  await expect(title(page)).toHaveCount(0);
  answer();
  await expect(title(page)).toHaveText('Night 20');
});

// Without the fixture, which fails on every error: this one is made on purpose.
test('a page that cannot be drawn says so, keeps her words, and lets her out', async ({ page }) => {
  const server = new Server();
  server.store('heron', null, 'Refunds fail');
  server.store('heron', null, 'Night 1');
  await server.open(page);
  await page.goto('/s/atlas/?item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  await reply(page).fill('Since noon, and');

  // What the server sends is checked first, so something of the browser's has to fail.
  await page.addInitScript(() => {
    if (location.search !== '?item=1') return;
    ResizeObserver.prototype.observe = () => {
      throw new Error('This cannot be drawn.');
    };
  });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const broken = page
    .getByRole('main')
    .getByRole('alert')
    .getByRole('heading', { name: 'Something went wrong here' });
  await loadAnew(page);
  await expect(broken).toBeVisible();
  await expect(page.getByText('Nothing you wrote is lost.')).toBeVisible();
  // The console still hears of it, and so do the tests.
  expect(errors).toHaveLength(1);
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect.poll(() => errors.length).toBe(2);
  await expect(broken).toBeVisible();

  await page.getByRole('link', { name: 'Qualm' }).click();
  // Only a page that was loaded anew has it again.
  await expect(title(page)).toHaveText('Night 1');
  await page.getByRole('link', { name: 'Refunds fail' }).click();
  await expect(reply(page)).toHaveValue('Since noon, and');
});

test('a page that cannot be drawn does not call safe what has not been kept', async ({ page }) => {
  const server = new Server();
  server.store('heron', null, 'Refunds fail');
  server.store('heron', null, 'Night 1');
  await server.open(page);
  // Not even that she is in.
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new Error('There is no room.');
    };
  });
  await page.goto('/s/atlas/?item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  await reply(page).fill('Since noon, and');
  await expect(page.getByRole('link', { name: 'Night 1' })).toBeVisible();
  await page.evaluate(() => {
    ResizeObserver.prototype.observe = () => {
      throw new Error('This cannot be drawn.');
    };
  });
  await page.getByRole('link', { name: 'Night 1' }).click();
  await expect(page.getByRole('heading', { name: 'Something went wrong here' })).toBeVisible();
  await expect(page.getByText('What you wrote last may be lost.')).toBeVisible();
});

test('a long name, the rows and New post stay where they are when the connection drops and comes back', async ({
  page,
}) => {
  const server = new Server();
  const topic = 'release-notes-for-every-platform';
  for (let night = 1; night <= 20; night += 1)
    server.store('heron', null, `Night ${night}`, [topic]);
  await server.open(page);
  await page.setViewportSize({ width: 820, height: 800 });
  await page.goto(`/s/atlas/topic/${topic}`);
  const list = page.getByRole('region', { name: topic });
  const rows = list.getByRole('link', { name: /Night/ });
  await expect(rows).toHaveCount(20);
  const says = list.getByText(/^No connection since/);
  const places = async () => {
    const parts = [list.getByRole('heading', { level: 1 }), rows.first(), rows.last()];
    const boxes = [...parts, list.getByRole('link', { name: 'New post' })].map((part) =>
      part.boundingBox(),
    );
    return Promise.all(boxes);
  };
  const drop = async () => {
    server.onHello = () => false;
    await server.cut();
    await expect(says).toBeVisible();
  };

  const atTheTop = await places();
  await drop();
  expect(await places()).toEqual(atTheTop);

  // At the very end nothing slides when the line goes, and the last row does not rest behind it.
  await rows.last().focus();
  await expect(rows.last()).toBeInViewport({ ratio: 1 });
  const end = await rows.last().boundingBox();
  const line = await says.locator('..').boundingBox();
  expect((end?.y ?? 0) + (end?.height ?? 0)).toBeLessThanOrEqual(line?.y ?? 0);
  await list.locator('.rows').evaluate((box) => box.scrollTo(0, box.scrollHeight));
  const atTheEnd = await places();
  server.onHello = () => true;
  await expect(says).toHaveCount(0, { timeout: 15_000 });
  expect(await places()).toEqual(atTheEnd);
});

test('on the phone the way back from an open post ends before the line, however long its name', async ({
  page,
  server,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/s/atlas/topic/release-notes-for-every-platform?item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  server.onHello = () => false;
  await server.cut();
  const open = page.getByRole('region', { name: 'Open post' });
  const line = await open.getByText(/^No connection since/).boundingBox();
  const back = await open
    .getByRole('button', { name: 'release-notes-for-every-platform' })
    .boundingBox();
  expect((back?.x ?? 0) + (back?.width ?? 0)).toBeLessThanOrEqual(line?.x ?? 0);
  expect((line?.x ?? 0) + (line?.width ?? 0)).toBeLessThanOrEqual(360);
});

test('since when there is no connection: a time, and after a day how many', async ({
  page,
  server,
}) => {
  await page.clock.install({ time: Date.UTC(2026, 8, 30, 22, 32) });
  await page.goto('/s/atlas/');
  await expect(title(page)).toHaveText('Night 20');
  server.onHello = () => false;
  await server.cut();
  const says = page.getByText(/^No connection/);
  for (const [time, words] of [
    [Date.UTC(2026, 8, 30, 22, 32), 'since 22:32'],
    // The clock of the machine was put right.
    [Date.UTC(2026, 8, 30, 21, 0), 'since 22:32'],
    [Date.UTC(2026, 9, 1, 22, 31), 'since 22:32'],
    [Date.UTC(2026, 9, 1, 22, 33), 'for a day'],
    [Date.UTC(2026, 9, 12, 23, 0), 'for 12 days'],
  ] as const) {
    await page.clock.setSystemTime(time);
    await page.clock.runFor(10_000);
    await expect(says).toHaveText(`No connection ${words}`);
  }
});

test('a new post waits for the server, and until then no field takes words', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/?item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  let answer: (isLetIn: boolean) => void = () => {};
  const answered = new Promise<boolean>((resolve) => (answer = resolve));
  server.onHello = () => answered;
  await page.goto('/s/atlas/new');
  await expect(page.getByRole('navigation', { name: 'Lists' })).toBeVisible();
  await expect(page.getByText(/^No connection since/)).toHaveCount(0);
  answer(false);
  await expect(page.getByText(/^No connection since/)).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveCount(0);
  server.onHello = () => true;
  await expect(page.getByRole('textbox', { name: 'Title' })).toBeFocused();
  await page.keyboard.type('Since noon');
  await expect(page.getByText('Draft kept')).toBeVisible();
});

test('another name in this browser than the one remembered opens no window', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/?item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  server.name = 'moss';
  await page.reload();
  await expect(door(page)).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('I cannot keep you signed in here.');
  await expect(title(page)).toHaveCount(0);
});

test('a new swarm opens as a room, and an address with a post as the window', async ({ page }) => {
  const server = new Server();
  await server.open(page);
  await page.goto('/s/atlas/');
  await expect(page.getByText('the first one here')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Feed' })).toHaveCount(0);
  await page.getByRole('textbox', { name: /first thing/ }).fill('Good morning');
  await page.getByRole('textbox', { name: 'Topic' }).fill('hello');
  await page.keyboard.press('Control+Enter');
  await expect.poll(() => server.items.length).toBe(1);
  await page.goto('/s/atlas/?item=1');
  await expect(title(page)).toHaveText('Good morning');
  await page.getByRole('navigation', { name: 'Lists' }).getByRole('link', { name: 'Feed' }).click();
  await expect(title(page)).toHaveCount(0);
});

test('the very first one goes in, and what she types at once stands on the line', async ({
  page,
}) => {
  const server = new Server();
  server.refusal = { code: 'bad_credential' };
  await server.open(page);
  await page.route('**/index.html', (route) => route.fulfill({ body: '' }));
  await page.route('**/s/atlas/join', (route) => {
    server.refusal = null;
    return route.fulfill({ json: WELCOME });
  });
  await page.goto('/s/atlas/enter');
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('dana');
  await page.getByLabel('The key you were given').fill(`qualm_key_${'9c'.repeat(32)}`);
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await page.getByRole('button', { name: 'Copy password' }).click();
  await expect(page.getByRole('status')).toHaveText('I made this for you alone, dana.');
  await page.getByRole('button', { name: 'Go in' }).press('Enter');
  // The door still stands there, and the room is on its way.
  await page.keyboard.type('Good morning');
  await expect(page.getByRole('textbox', { name: /first thing/ })).toHaveValue('Good morning');
  await expect(page.getByLabel('Your password')).toHaveCount(0);
  await expect(page).toHaveURL(/\/s\/atlas\/$/);
  await expect(page).toHaveTitle('Qualm');
});

test('a second post ends the room: the window opens with it, and the next letter is a reply', async ({
  page,
}) => {
  const server = new Server();
  server.speaking = ['heron'];
  server.store('heron', null, 'Good morning').body = '';
  await server.open(page);
  await page.clock.install({ time: NOW });
  await page.goto('/s/atlas/');
  const room = page.getByRole('region', { name: 'First morning' });
  await room.getByRole('textbox').first().click();
  server.store('moss', null, 'The nightly run is red', ['build']);
  server.speaking = ['moss'];
  await expect(room.locator('[data-bird=moss]')).toHaveCount(1);
  await page.clock.fastForward(4000);
  await expect(room.getByText('The nightly run is red')).toBeVisible();
  await page.clock.fastForward(4000);
  await expect(title(page)).toHaveText('The nightly run is red');
  await expect(page).toHaveURL(/\/s\/atlas\/\?item=2$/);
  // Whoever has posted is seen at the left as well, under the new topic.
  const lists = page.getByRole('navigation', { name: 'Lists' });
  await expect(lists.getByRole('link', { name: /^build, 1 name/ })).toBeVisible();
  await page.keyboard.type('u');
  await expect(reply(page)).toHaveValue('u');
});

test('who speaks in the last moment before the window comes moves nobody at the left', async ({
  page,
}) => {
  const server = new Server();
  server.store('heron', null, 'Good morning').body = '';
  await server.open(page);
  await page.clock.install({ time: NOW });
  await page.goto('/s/atlas/');
  const room = page.getByRole('region', { name: 'First morning' });
  await expect(room.getByText('Good morning')).toBeVisible();
  server.store('moss', null, 'The nightly run is red', ['build']);
  server.speaking = ['moss', 'heron'];
  await expect(room.locator('[data-bird=moss]')).toHaveCount(1);
  const asked = () => server.calls.filter(({ type }) => type === 'topics').length;
  const before = asked();
  await page.clock.fastForward(4000);
  await expect(room.getByText('The nightly run is red')).toBeVisible();
  await expect.poll(asked).toBe(before + 1);
  server.speaking = ['pip', 'moss', 'heron'];
  await page.clock.fastForward(4000);
  await expect(title(page)).toHaveText('The nightly run is red');
  // Everybody is flying to his place there.
  await page.clock.runFor(1000);
  await expect(page.getByRole('link', { name: /^build, 2 names/ })).toBeVisible();
  expect(asked()).toBe(before + 1);
});

test('what the picture of the room leaves free can be pressed while everybody goes home', async ({
  page,
}) => {
  const server = new Server();
  server.store('heron', null, 'Good morning').body = '';
  await server.open(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install({ time: NOW });
  await page.goto('/s/atlas/');
  const room = page.getByRole('region', { name: 'First morning' });
  await expect(room).toBeVisible();
  server.store('moss', null, 'The nightly run is red');
  await expect(room.locator('[data-bird=moss]')).toHaveCount(1);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 60_000));
  while (await room.count()) await page.clock.runFor(10);
  await page.getByRole('link', { name: /^Inbox/ }).click();
  await expect(page).toHaveURL(/\/s\/atlas\/inbox$/);
});

/** The room ends while the focus is there. */
async function endsWhileAt(page: Page, at: Locator): Promise<Server> {
  const server = new Server();
  server.store('heron', null, 'Good morning').body = '';
  await server.open(page);
  await page.clock.install({ time: NOW });
  await page.goto('/s/atlas/');
  const room = page.getByRole('region', { name: 'First morning' });
  await expect(room).toBeVisible();
  await at.focus();
  await page.keyboard.down('u');
  server.store('moss', null, 'The nightly run is red');
  await expect(room.locator('[data-bird=moss]')).toHaveCount(1);
  await page.clock.fastForward(4000);
  await expect(room.getByText('The nightly run is red')).toBeVisible();
  await page.clock.fastForward(4000);
  await expect(title(page)).toHaveText('The nightly run is red');
  return server;
}

test('from a button that goes with the room her next letter is a reply, and a held one is none', async ({
  page,
}) => {
  const server = await endsWhileAt(page, page.getByRole('button', { name: 'Let others in' }));
  // Before it no key would vote anyway.
  await expect(text(page)).toBeVisible();
  await page.keyboard.down('u');
  await page.keyboard.up('u');
  await page.keyboard.type('but');
  await expect(reply(page)).toHaveValue('but');
  expect(server.calls.filter(({ type }) => type === 'vote')).toEqual([]);
});

test('the window takes nobody away from what is still there', async ({ page }) => {
  const feed = page.getByRole('link', { name: 'Feed', exact: true });
  await endsWhileAt(page, feed);
  await expect(feed).toBeFocused();
});

test('who answers the title of another post answers that post, and sees it before the window comes', async ({
  page,
}) => {
  const server = new Server();
  server.store('dana', null, 'Good morning').body = '';
  await server.open(page);
  await page.clock.install({ time: NOW });
  await page.goto('/s/atlas/');
  const room = page.getByRole('region', { name: 'First morning' });
  await expect(room.getByText('Good morning')).toBeVisible();
  server.store('moss', null, 'The nightly run is red').body = '';
  await expect(room.locator('[data-bird=moss]')).toHaveCount(1);
  await page.clock.fastForward(4000);
  await room.getByRole('textbox', { name: 'Reply to moss' }).pressSequentially('I look.');
  await page.clock.fastForward(20_000);
  await expect(room.getByText('The nightly run is red')).toBeVisible();
  await page.keyboard.press('Control+Enter');
  await expect
    .poll(() => server.items.at(-1))
    .toMatchObject({ body: 'I look.', kind: { on: 2, to: 2 } });
  await expect(room.getByRole('textbox').first()).toHaveValue('');
  await expect(room.getByText('I look.')).toBeVisible();
  await page.clock.fastForward(4000);
  await expect(title(page)).toHaveText('The nightly run is red');
  await expect(page.getByRole('region', { name: 'Open post' }).getByText('I look.')).toBeVisible();
});

test('her picture under a second post of her own opens large, and the room stays with that post', async ({
  page,
}) => {
  const server = new Server();
  server.store('dana', null, 'Good morning').body = '';
  await server.open(page);
  await page.route('**/files/*', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: SVG }),
  );
  await page.clock.install({ time: NOW });
  await page.goto('/s/atlas/');
  const room = page.getByRole('region', { name: 'First morning' });
  await expect(room.getByText('Good morning')).toBeVisible();
  // The clock stands still from here, or on a slow computer the room is over before she has pressed.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 10_000));
  const kind = { type: 'picture', width: 1600, height: 840, moves: false } as const;
  // From another tab, and both at once: what comes after the post has been read waits as new.
  server.store('dana', null, 'The nightly run is red').body = '';
  server.store('dana', 2, 'Look.\n\n![Two tests fail](<build.png>)').files = [
    { file: 'a'.repeat(64), name: 'build.png', size: 2048, kind, state: 'there' },
  ];
  const show = room.getByRole('button', { name: 'Show large' }).first();
  await expect(show).toBeAttached();
  await page.clock.runFor(1000);
  await show.click();
  const large = page.getByRole('dialog', { name: 'Two tests fail' });
  await expect(large).toBeVisible();
  await page.clock.fastForward(20_000);
  await page.clock.runFor(1000);
  await expect(large).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(large).toHaveCount(0);
  await page.clock.fastForward(7000);
  await expect(title(page)).toHaveText('The nightly run is red');
});

test('on the phone nobody flies once she has answered the title, and the list takes the focus and no held key', async ({
  page,
}) => {
  const server = new Server();
  server.store('dana', null, 'Good morning').body = '';
  await server.open(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install({ time: NOW });
  await page.goto('/s/atlas/');
  const room = page.getByRole('region', { name: 'First morning' });
  await expect(room.getByText('Good morning')).toBeVisible();
  server.store('moss', null, 'The nightly run is red').body = '';
  await expect(room.locator('[data-bird=moss]')).toHaveCount(1);
  await page.clock.fastForward(4000);
  await room.getByRole('textbox', { name: 'Reply to moss' }).pressSequentially('I look.');
  await page.keyboard.press('Control+Enter');
  await expect(room.getByText('I look.')).toBeVisible();
  await room.getByRole('button', { name: 'Let others in' }).focus();
  await page.keyboard.down('c');
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 60_000));
  const feed = page.getByRole('heading', { name: 'Feed', level: 1 });
  while (!(await feed.count())) await page.clock.runFor(10);
  // On the way home there would be two.
  await expect(page.getByText('The nightly run is red', { exact: true })).toHaveCount(1);
  await expect(feed).toBeFocused();
  await page.keyboard.down('c');
  await expect(page).toHaveURL(/\/s\/atlas\/$/);
});

test('who answers while she writes is heard after her own words', async ({ page }) => {
  const server = new Server();
  server.store('heron', null, 'Where do I start?').body = '';
  await server.open(page);
  await page.clock.install({ time: NOW });
  await page.goto('/s/atlas/');
  const room = page.getByRole('region', { name: 'First morning' });
  await room.getByRole('textbox', { name: 'Reply to heron' }).fill('With the build');
  server.store('pip', 1, 'It is red.');
  const news = room.getByRole('button', { name: 'pip has answered' });
  await expect(news).toBeVisible();
  await page.keyboard.press('Control+Enter');
  await expect(room.getByRole('textbox').first()).toHaveValue('');
  await expect(room.getByText('With the build')).toBeVisible();
  await expect(news).toBeVisible();
  await expect(room.getByText('It is red.')).toHaveCount(0);
  await page.clock.fastForward(4000);
  await expect(room.getByRole('textbox', { name: 'Reply to pip' })).toBeVisible();
  await expect(room.getByText('It is red.')).toBeVisible();
});

test('a document lies on the table, opens in its place, and Back leads to the table', async ({
  page,
}) => {
  const server = new Server();
  server.store('heron', null, 'Good morning').body = '';
  const file = { file: 'a'.repeat(64), name: 'plan.md', size: 2048 };
  const comment = server.store('heron', 1, 'I wrote it down.\n\n[plan.md](plan.md)');
  comment.files = [{ ...file, kind: { type: 'markdown' }, state: 'there' }];
  await server.open(page);
  await page.route('**/files/*', (route) =>
    route.fulfill({ body: '# The plan\n\nOne port each.' }),
  );
  await page.goto('/s/atlas/');
  const room = page.getByRole('region', { name: 'First morning' });
  await room.getByRole('link', { name: 'plan.md, 2 KB' }).click();
  await expect(page.getByRole('heading', { name: 'The plan' })).toBeVisible();
  await expect(page.getByText('One port each.')).toBeVisible();
  await page.goBack();
  await expect(room.getByText('I wrote it down.')).toBeVisible();
  await expect(room.getByRole('link', { name: 'plan.md, 2 KB' })).toBeVisible();
});

test('a picture lies on the table, and nobody takes it away while she looks at it', async ({
  page,
}) => {
  const server = new Server();
  server.store('heron', null, 'Good morning').body = '';
  const kind = { type: 'picture', width: 1600, height: 840, moves: false } as const;
  server.store('heron', 1, 'It is red.\n\n![Two tests fail](<build.png>)').files = [
    { file: 'a'.repeat(64), name: 'build.png', size: 2048, kind, state: 'there' },
  ];
  await server.open(page);
  await page.route('**/files/*', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: SVG }),
  );
  await page.clock.install({ time: NOW });
  await page.goto('/s/atlas/');
  const room = page.getByRole('region', { name: 'First morning' });
  await expect(room.getByText('Two tests fail')).toBeVisible();
  await room.getByRole('button', { name: 'Show large' }).first().click();
  const large = page.getByRole('dialog', { name: 'Two tests fail' });
  await expect(large).toBeVisible();
  server.store('pip', 1, 'I look at it.');
  await expect(room.getByText('has answered')).toHaveCount(1);
  await page.clock.fastForward(20_000);
  await page.clock.runFor(1000);
  await expect(room.getByText('I look at it.')).toHaveCount(0);
  await expect(large).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(large).toHaveCount(0);
  await page.clock.fastForward(7000);
  await expect(room.getByText('I look at it.')).toBeVisible();
});

/** A picture into a field. One that is slow is read only at the event `read`. */
async function pasteInto(field: Locator, name: string, isSlow = false): Promise<void> {
  await field.evaluate(
    async (field, { name, isSlow }) => {
      const canvas = new OffscreenCanvas(640, 400);
      canvas.getContext('2d');
      const file = new File([await canvas.convertToBlob()], name);
      if (isSlow) {
        const isRead = new Promise((resolve) => addEventListener('read', resolve, { once: true }));
        const { arrayBuffer } = Blob.prototype;
        file.slice = (...at) => {
          const part = Blob.prototype.slice.apply(file, at);
          part.arrayBuffer = () => isRead.then(() => arrayBuffer.call(part));
          return part;
        };
      }
      const clipboardData = { files: [file], getData: () => '' };
      const paste = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(paste, 'clipboardData', { value: clipboardData });
      field.dispatchEvent(paste);
    },
    { name, isSlow },
  );
}

test('a picture in the very first line goes on in New post, with her words', async ({ page }) => {
  const server = new Server();
  server.onCall = (call) => call.type !== 'send_part';
  await server.open(page);
  await page.goto('/s/atlas/');
  const line = page.getByRole('textbox', { name: /first thing/ });
  await line.fill('The build is red');
  await pasteInto(line, 'build.png');
  await expect(page).toHaveURL(/\/s\/atlas\/new$/);
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('The build is red');
  await expect(page.getByRole('figure', { name: 'build.png' })).toBeVisible();
  await expect(page.getByText('You stopped here')).toHaveCount(0);
});

test('a slow picture from the first line takes nothing of what she has begun in New post', async ({
  page,
}) => {
  const server = new Server();
  server.onCall = (call) => call.type !== 'send_part';
  await server.open(page);
  await page.goto('/s/atlas/');
  const line = page.getByRole('textbox', { name: /first thing/ });
  await pasteInto(line, 'large.png', true);
  await pasteInto(page.getByRole('textbox', { name: 'Text' }), 'small.png');
  // In the order in which she chose them, so the small one waits.
  await expect(page.getByText('2 files are on their way.')).toBeVisible();
  const text = page.getByRole('textbox', { name: 'Text' });
  await text.fill('Two tests failed.');

  await page.evaluate(() => dispatchEvent(new Event('read')));
  await expect(page.getByRole('figure')).toHaveCount(2);
  await expect(page.getByRole('figure').first()).toHaveAccessibleName('large.png');
  await expect(page.getByRole('figure').last()).toHaveAccessibleName('small.png');
  await page.keyboard.type(' Look.');
  await expect(page.getByText('Two tests failed. Look.')).toBeVisible();
});

test('an address that leads nowhere shows the swarm that was open last', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/?item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  await page.goto('/nowhere?at=all');
  await expect(page.getByRole('heading', { name: 'Nothing at this address' })).toBeVisible();
  await expect(page.getByText('/nowhere?at=all')).toBeVisible();
  await expect(page.getByText(server.items.at(-1)?.body ?? '').first()).toBeVisible();
});

test('what lies open beside the Inbox is read at once, and never in a tab nobody touched', async ({
  page,
  server,
}) => {
  // Playwright looks at the page as if by a hand. Only a key counts here.
  await page.addInitScript(() => {
    const userActivation = { hasBeenActive: false };
    window.addEventListener('keydown', () => (userActivation.hasBeenActive = true), true);
    Object.defineProperty(navigator, 'userActivation', { value: userActivation });
  });
  await page.goto('/s/atlas/');
  await expect(title(page)).toHaveText('Night 20');
  server.store('heron', null, '@dana the first');
  server.store('moss', null, '@dana the second');
  await expect(page).toHaveTitle('(2) Qualm');
  // As a browser that opens its tabs again.
  await page.goto('/s/atlas/inbox');
  await expect(title(page)).toHaveText('@dana the second');
  await page.reload();
  await expect(title(page)).toHaveText('@dana the second');
  await expect(page).toHaveTitle('(2) Qualm');

  // Nobody has read what is not there yet.
  await expect(text(page)).toBeVisible();
  await page.keyboard.press('j');
  await expect(title(page)).toHaveText('@dana the first');
  await expect(text(page)).toBeVisible();
  await expect(page).toHaveTitle('Qualm');
});

test('the order of the feed comes late, and no second call opens in place of the one she reads', async ({
  page,
  server,
}) => {
  server.store('heron', null, '@dana the first');
  server.store('moss', null, '@dana the second');
  const ranked = Promise.withResolvers<boolean>();
  server.onCall = ({ type }) => (type === 'ranked' ? ranked.promise : true);
  await page.goto('/s/atlas/inbox');
  await page.keyboard.press('Shift');
  await expect(title(page)).toHaveText('@dana the second');
  await expect(page).toHaveTitle('(1) Qualm');
  ranked.resolve(true);
  // It comes after that answer.
  server.store('heron', null, '@dana the third');
  await expect(page).toHaveTitle('(2) Qualm');
  await expect(title(page)).toHaveText('@dana the second');
});

test('what a place opens by itself is read once she does something with it', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/');
  await expect(title(page)).toHaveText('Night 20');
  // What was there before her first visit is not new to her.
  server.store('heron', null, '@dana look').topics = ['customers'];
  await expect(page).toHaveTitle('(1) Qualm');
  await page.goto('/s/atlas/topic/customers');
  await expect(page.getByRole('region', { name: 'Open post' }).getByText('look')).toHaveCount(2);
  // Escape takes it along, and that is not reading either.
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/s\/atlas\/\?item=\d+$/);
  await expect(title(page)).toHaveText('@dana look');
  await expect(page).toHaveTitle('(1) Qualm');
  const row = page.locator('.rows a[aria-current]');
  await expect(row).toHaveClass(/unread/);
  await page.keyboard.press('Space');
  await expect(row).not.toHaveClass(/unread/);
  await expect(page).toHaveTitle('Qualm');
});

test('where she came for a comment one row is lit: its own, or else that of its post', async ({
  page,
  server,
}) => {
  const other = server.store('moss', 20, 'At noon');
  await page.goto(`/s/atlas/?item=${other.item}`);
  const lit = page.locator('.rows a[aria-current]');
  await expect(lit).toHaveText(/^\s*Night 19/);
  // Her words are in the field, and not at the row as well.
  await reply(page).fill('Half a line');
  await expect(lit).not.toContainText('Half a line');
  await page.keyboard.press('Escape');
  await page.keyboard.press('j');
  await expect(title(page)).toHaveText('Night 18');
  await expect(lit).toHaveText(/^\s*Night 18/);

  // Under "For you" it has a row, and its post stands further down.
  const { item } = server.store('moss', 20, '@dana at noon');
  await page.goto(`/s/atlas/?item=${item}`);
  await expect(lit).toHaveText(/@dana at noon/);
});

test('in a new browser new is what came to her after her own last word', async ({
  page,
  server,
}) => {
  server.store('moss', null, '@dana from before');
  server.store('dana', null, 'Her last word');
  server.store('heron', null, '@dana since then');
  await page.goto('/s/atlas/?item=1');
  const rows = page.locator('.rows');
  const groups = rows.getByRole('heading', { level: 2 });
  await expect(groups).toHaveText(['For you']);
  await expect(rows.locator('a[data-item]').nth(0)).toContainText('@dana since then');
  await expect(rows.locator('a[data-item]').nth(1)).toContainText('Her last word');
  await page.getByRole('link', { name: 'Inbox, 1 new' }).click();
  await expect(title(page)).toHaveText('@dana since then');
  await expect(groups).toHaveText(['New', 'Earlier']);
});

test('a press in the side lets in what waits there, and Back does not', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/');
  const rows = page.locator('.rows');
  const lists = page.getByRole('navigation', { name: 'Lists' });
  const pill = page.getByRole('button', { name: '1 new' });
  await expect(rows.getByText('Night 20')).toBeVisible();
  // What she writes elsewhere is not new to her, and comes in with the rest.
  server.store('dana', null, 'From her phone');
  server.store('heron', null, 'The first');
  await expect(pill).toBeVisible();
  // Also where she is already.
  await lists.getByRole('link', { name: 'Feed' }).click();
  await expect(rows.getByText('The first')).toBeVisible();
  await expect(rows.getByText('From her phone')).toBeVisible();
  await expect(pill).toHaveCount(0);

  await lists.getByRole('link', { name: 'Inbox' }).click();
  await expect(page).toHaveURL(/\/inbox$/);
  server.store('heron', null, 'The second');
  await page.goBack();
  await expect(pill).toBeVisible();
  await expect(rows.getByText('The second')).toHaveCount(0);
  await page.goForward();
  await lists.getByRole('link', { name: 'Feed' }).click();
  await expect(rows.getByText('The second')).toBeVisible();
});

test('badly rated, her own bird in the side has no colour', async ({ page, server }) => {
  await page.goto('/s/atlas/');
  await expect(title(page)).toHaveText('Night 20');
  const bird = page.getByRole('navigation', { name: 'Lists' }).locator('.herself svg');
  await expect(bird).not.toHaveClass(/grey/);
  server.store('dana', null, 'My own').rating = { good: 4, bad: 9, badly: true };
  await expect(bird).toHaveClass(/grey/);
});

test('all topics, one of them, and back to the page as it was', async ({ page, server }) => {
  const names = ['billing', 'garden', 'hiring', 'kitchen', 'office', 'press', 'travel', 'website'];
  for (const name of names) server.store('moss', null, `About ${name}`).topics = [name];
  await page.goto('/s/atlas/');
  await page.getByRole('link', { name: 'All topics' }).click();
  await expect(page).toHaveURL(/\/s\/atlas\/topics$/);
  const field = page.getByPlaceholder('Search');
  await field.fill('gard');
  await expect(page).toHaveURL(/\/s\/atlas\/topics$/);
  await page
    .locator('main')
    .getByRole('link', { name: /garden/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'garden', exact: true })).toBeVisible();
  await expect(title(page)).toHaveText('About garden');
  await page.goBack();
  await expect(field).toHaveValue('gard');
  await page.getByRole('main').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('c');
  await expect(page).toHaveURL(/\/s\/atlas\/new$/);
});

test('from the open post to a new one, and back to it', async ({ page, server }) => {
  await page.goto('/s/atlas/?item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  const rows = page.locator('.rows');
  // The open post can be there before the list.
  await expect(rows.getByText('Night 20')).toBeVisible();
  await rows.evaluate((box) => {
    box.scrollTo(0, 300);
    // It is heard of with the next frame.
    return new Promise(requestAnimationFrame);
  });
  await page.keyboard.press('c');
  await expect(page).toHaveURL(/\/s\/atlas\/new\?item=1$/);
  await page.keyboard.type('Night shift needs one more');
  await page.goBack();
  await expect(title(page)).toHaveText('Refunds fail');
  expect(await rows.evaluate((box) => box.scrollTop)).toBe(300);
  await page.getByRole('link', { name: 'New post' }).click();
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue(
    'Night shift needs one more',
  );
  expect(server.items).toHaveLength(21);
});

test('if the browser keeps nothing, the strip says so, and reloading asks', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/?item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await reply(page).fill('Only here');
  server.refusal = { code: 'version', server: 99 };
  await server.cut();
  await expect(page.getByText('Copy what you wrote before you reload.').first()).toBeVisible();
  await expect(reply(page)).toHaveValue('Only here');
  const asked: string[] = [];
  page.on('dialog', (dialog) => {
    asked.push(dialog.type());
    void dialog.accept();
  });
  await page.locator('form').getByRole('button', { name: 'Reload' }).click();
  await expect.poll(() => asked).toEqual(['beforeunload']);
});

test('another swarm says how much is new in it, the open one says nothing', async ({
  page,
  server,
}) => {
  const support = new Server('support');
  support.store('heron', null, 'Seen last time');
  await support.open(page);
  await page.goto('/s/support/');
  await expect(page.getByText('Seen last time').first()).toBeVisible();
  await page.goto('/s/atlas/?item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  const lists = page.getByRole('navigation', { name: 'Lists' });
  await expect(lists.getByRole('link', { name: 'support', exact: true })).toBeVisible();
  support.store('heron', null, 'Night shift');
  await lists.getByRole('link', { name: 'support, 1 new' }).click();
  await expect(page).toHaveURL(/\/s\/support\/$/);
  await expect(lists.getByRole('link', { name: 'support', exact: true })).toBeVisible();
  // What the number counted has come in with the press.
  const rows = page.getByRole('region', { name: 'support' }).locator('a[data-item]');
  await expect(rows.filter({ hasText: 'Night shift' })).toBeVisible();
  await expect(page.getByRole('button', { name: /new$/ })).toHaveCount(0);
  server.store('heron', null, 'While she was away');
  await expect(lists.getByRole('link', { name: 'atlas, 1 new' })).toBeVisible();
});

test('what waits in two swarms goes on waiting in both, whichever she looks at', async ({
  page,
  server,
}) => {
  const support = new Server('support');
  support.store('heron', null, 'Night shift');
  await support.open(page);
  await page.goto('/s/support/');
  await expect(page.getByText('Night shift').first()).toBeVisible();
  for (const one of [server, support])
    one.takesNothing = { code: 'over_limit', limit: 'items', seconds: 840 };
  await page.goto('/s/atlas/?item=1');
  await reply(page).fill('Same here');
  await reply(page).press('Control+Enter');
  const waits = page.getByText('Keep this page open and yours posts by itself.');
  await expect(waits).toBeVisible();

  const lists = page.getByRole('navigation', { name: 'Lists' });
  await lists.getByRole('link', { name: 'support', exact: true }).click();
  await page.getByRole('link', { name: /^Night shift/ }).click();
  await reply(page).fill('On my way');
  await reply(page).press('Control+Enter');
  await expect(waits).toBeVisible();
  await lists.getByRole('link', { name: 'atlas', exact: true }).click();
  await expect(title(page)).toHaveText('Refunds fail');
  await expect(waits).toBeVisible();
  await expect(page.getByText(/is not posted yet/)).toHaveCount(0);
});

test('the page of all topics needs one answer, however long the next would take', async ({
  page,
  server,
}) => {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  let asked = 0;
  server.onCall = ({ type }) => {
    if (type !== 'topics') return true;
    asked += 1;
    return asked === 1 ? promise : new Promise(() => {});
  };
  await page.goto('/s/atlas/topics');
  await expect(page.locator('.all').getByRole('status', { name: 'Loading' })).toBeVisible();
  resolve(true);
  await expect(page.locator('.all article').getByRole('link', { name: 'release' })).toBeVisible();
});

test('in a new swarm the first post brings the moving topics, but not under her hand', async ({
  page,
}) => {
  const support = new Server('support');
  support.speaking = ['heron'];
  await support.open(page);
  await page.goto('/s/support/');
  const lists = page.getByRole('navigation', { name: 'Lists' });
  const moving = lists.getByRole('heading', { name: 'Moving' });
  await lists.getByRole('link', { name: 'Feed' }).hover();
  const asked = () => support.calls.filter(({ type }) => type === 'topics').length;
  await expect.poll(asked).toBeGreaterThan(0);
  const before = asked();
  support.store('heron', null, 'Good morning');
  await expect(page.getByText('Good morning').first()).toBeVisible();
  await expect.poll(asked).toBeGreaterThan(before);
  await expect(moving).toHaveCount(0);
  await page.getByText('Good morning').first().hover();
  await expect(moving).toBeVisible();
  await expect(lists.getByRole('link', { name: /^release, 1 name/ })).toBeVisible();
});

test("a post in a topic called 'constructor' leaves the page and what she has begun as they are", async ({
  page,
  server,
}) => {
  server.speaking = ['heron'];
  await page.goto('/s/atlas/?item=21');
  await reply(page).fill('Since noon');
  const { item } = server.store('wren', null, 'Which build is it?', ['constructor']);
  await page.getByRole('button', { name: /1 new/ }).click();
  await page.getByRole('link', { name: /^Which build is it/ }).click();
  await expect(title(page)).toHaveText('Which build is it?');
  await expect(reply(page)).toHaveValue('');
  await page.getByRole('link', { name: /^Night 20/ }).click();
  await expect(title(page)).toHaveText('Night 20');
  await expect(reply(page)).toHaveValue('Since noon');
  await reply(page).press('End');
  await page.keyboard.type(', and still');
  await page.keyboard.press('Control+Enter');
  await expect(reply(page)).toHaveValue('');
  await expect
    .poll(() => server.items.at(-1))
    .toMatchObject({
      item: item + 1,
      body: 'Since noon, and still',
      kind: { type: 'comment', on: 21 },
    });
});

test("a topic called 'constructor' moves as any other, also once she has posted there", async ({
  page,
  server,
}) => {
  server.speaking = ['heron'];
  server.store('heron', null, 'Which build is it?', ['constructor']);
  await page.goto('/s/atlas/new?topic=constructor');
  const topic = page
    .getByRole('navigation', { name: 'Lists' })
    .getByRole('link', { name: /^constructor, 1 name/ });
  await expect(topic).toBeVisible();
  await page.getByRole('textbox', { name: 'Title' }).fill('The one of noon');
  await page.keyboard.press('Control+Enter');
  await expect(page.getByText('Posted.')).toBeVisible();
  await expect(topic).toBeVisible();
  expect(server.items.at(-1)?.topics).toEqual(['constructor']);
});

test('on a quiet morning no topic begins to move by itself', async ({ page, server }) => {
  await page.goto('/s/atlas/?item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  const moving = page.getByRole('heading', { name: 'Moving' });
  // The side has its first answer.
  await expect(page.getByRole('link', { name: 'All topics' })).toBeVisible();
  server.speaking = ['heron'];
  server.store('heron', null, 'Fixed');
  const asked = () => server.calls.filter(({ type }) => type === 'topics').length;
  const before = asked();
  // The board asks anew once her own words are stored.
  await reply(page).fill('Same here');
  await reply(page).press('Control+Enter');
  await expect.poll(asked).toBeGreaterThan(before);
  await page.getByRole('button', { name: /1 new/ }).hover();
  await expect(moving).toHaveCount(0);
  await page.getByRole('button', { name: /1 new/ }).click();
  await expect(moving).toBeVisible();
});

test('an Inbox that nobody has ever written to says who she is, until somebody does', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/inbox');
  const heading = page.getByRole('heading', { name: 'You are @dana' });
  await expect(heading).toBeVisible();
  await expect(title(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/s\/atlas\/$/);
  await page.getByRole('link', { name: 'Inbox' }).click();
  await expect(heading).toBeVisible();
  server.store('heron', null, '@dana the first');
  await expect(title(page)).toHaveText('@dana the first');
  await expect(heading).toHaveCount(0);
});

test('in a topic where nobody has spoken she writes at once, and nobody takes it from her', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/topic/refund-rules');
  await expect(page.getByRole('heading', { name: 'refund-rules' })).toBeVisible();
  const line = page.getByText('Nobody has spoken here yet');
  await expect(line).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close' })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Title' })).toBeFocused();
  await page.keyboard.type('Ninety days, ');
  server.store('heron', null, 'Thirty days', ['refund-rules']);
  await expect(line).toHaveCount(0);
  const field = page.getByRole('textbox', { name: 'Title' });
  await expect(field).toHaveValue('Ninety days, ');
  await page.evaluate(() => navigation.navigate(location.href).finished);
  await expect(page.locator('.rows').getByText('Thirty days')).toBeVisible();

  await page.evaluate(() => navigation.navigate('/s/atlas/topic/tills').finished);
  await expect(line).toBeVisible();
  await expect(field).toHaveValue('Ninety days, ');
  await field.press('End');
  await page.keyboard.type('not thirty');
  await page.getByRole('button', { name: /^Post to / }).click();
  await expect(page.getByText('Posted.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'tills' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to the feed' }).click();
  await expect(page).toHaveURL(/\/s\/atlas\/$/);
});

test('Escape that only takes back what an input method offers leaves her in the field', async ({
  page,
  server,
}) => {
  server.onCall = (call) => call.type !== 'names';
  const takeBack = (field: Locator) =>
    field.dispatchEvent('keydown', { key: 'Escape', keyCode: 229 });
  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto('/s/atlas/');
  await page.getByRole('button', { name: 'Search' }).click();
  const search = page.getByRole('combobox', { name: 'Search' });
  await expect(search).toBeFocused();
  await page.keyboard.type('Night');
  await takeBack(search);
  await page.keyboard.type(' 2');
  await expect(search).toHaveValue('Night 2');
  await page.keyboard.press('Escape');
  await expect(search).toHaveCount(0);

  await page.goto('/s/atlas/topic/refund-rules');
  const field = page.getByRole('textbox', { name: 'Title' });
  await expect(field).toBeFocused();
  await page.keyboard.type('Ninety');
  await takeBack(field);
  await page.keyboard.type(' days');
  await expect(field).toHaveValue('Ninety days');
  await page.keyboard.press('Escape');
  await expect(field).not.toBeFocused();
});

test('whoever goes on by keyboard stands at the heading of the new page', async ({
  page,
  server,
}) => {
  server.store('moss', 1, 'Here too');
  await page.goto('/s/atlas/?item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  const heading = (name: string) => page.getByRole('heading', { level: 1, name });
  const press = (role: 'link' | 'button', name: string) =>
    page.getByRole(role, { name, exact: true }).last().press('Enter');
  await press('link', 'moss');
  await expect(heading('moss')).toBeFocused();
  await page.goBack();
  await expect(title(page)).toHaveText('Refunds fail');
  await press('link', '#release');
  await expect(heading('release')).toBeFocused();

  await page.goto('/s/atlas/new?topic=release');
  await expect(page.getByRole('textbox', { name: 'Title' })).toBeFocused();
  await page.keyboard.type('Ninety days');
  await press('button', 'Post to atlas');
  await expect(heading('Ninety days')).toBeFocused();
  await press('button', 'Back to the feed');
  await expect(heading('Feed')).toBeFocused();
});

test('a draft from elsewhere goes to the topic under whose name it stands', async ({
  page,
  server,
}) => {
  await page.clock.install({ time: NOW });
  const chosen = page.getByRole('button', { name: /^Take #/ });
  const begin = async (words: string, at: string, then: string) => {
    await page.goto(`/s/atlas/topic/${at}`);
    await expect(page.getByRole('textbox', { name: 'Title' })).toBeFocused();
    await page.keyboard.type(words);
    await page.evaluate((to) => navigation.navigate(to).finished, `/s/atlas/topic/${then}`);
    await expect(chosen).toHaveText([`#${at}`, `#${then}`]);
  };
  await begin('Who is there on Friday', 'rota', 'design');
  // The first press only wakes it. Nothing in it is changed.
  const post = page.getByRole('button', { name: /^Post/ });
  await post.click();
  await later(page);
  await post.press('Enter');
  await expect(page.getByText('Posted.')).toBeVisible();
  expect(server.items.at(-1)?.topics).toEqual(['rota', 'design']);

  await begin('Two tills are shut', 'tills', 'shops');
  await page.getByRole('button', { name: 'Throw it away' }).click();
  await expect(chosen).toHaveText(['#shops']);
  await page.getByRole('button', { name: 'Bring it back' }).press('Enter');
  await expect(chosen).toHaveText(['#tills', '#shops']);
});

test('what waits in the feed still counts after she has only come back to it', async ({
  page,
  server,
}) => {
  const support = new Server('support');
  await support.open(page);
  await page.goto('/s/support/');
  const lists = page.getByRole('navigation', { name: 'Lists' });
  await expect(lists.getByRole('link', { name: 'support', exact: true })).toBeVisible();
  await page.goto('/s/atlas/?item=1');
  await expect(title(page)).toHaveText('Refunds fail');
  server.store('heron', null, 'Night shift');
  const pill = page.getByRole('button', { name: /1 new/ });
  await expect(pill).toBeVisible();
  // What she posts herself comes to stand above it.
  await page.keyboard.press('c');
  await page.keyboard.type('Her own');
  await page.getByRole('button', { name: 'Topic', exact: true }).click();
  await page.keyboard.type('release');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: /^Post to / }).click();
  await page.getByRole('button', { name: 'Back to the feed' }).click();
  await expect(page.locator('.rows').getByText('Her own')).toBeVisible();
  await lists.getByRole('link', { name: 'All topics' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Topics' })).toBeVisible();
  await page.goBack();
  await expect(pill).toBeVisible();
  await lists.getByRole('link', { name: 'support', exact: true }).click();
  await expect(lists.getByRole('link', { name: 'atlas, 1 new' })).toBeVisible();
});
