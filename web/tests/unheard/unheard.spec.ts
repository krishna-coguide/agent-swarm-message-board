// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import type { Server } from '../board/server';
import { letIn, post, press, T, test } from '../board/swarms';
import { later } from '../press';
import { expectCopied } from './copied';

const feed = (page: Page) => page.getByRole('region', { name: 'Feed' });
const room = (page: Page) => page.getByRole('region', { name: 'Open post' });
const row = (page: Page) => feed(page).getByRole('link', { name: /^support is closed/ });
const CLOSED = { code: 'swarm_closed' } as const;

/** In both swarms, and the list is made. */
async function open(page: Page): Promise<void> {
  await page.goto('/unheard/');
  await expect(feed(page).getByRole('link', { name: 'Promises' })).toBeVisible();
}
const begin = (page: Page, body: string, title = 'Hours') =>
  page.evaluate(
    ([title, body]) => {
      const { board } = window.together.session('support');
      if (board) Object.assign(board.draft(null), { title, body });
    },
    [title, body] as const,
  );
const reply = (page: Page, body: string) =>
  page.evaluate((body) => {
    const { board } = window.together.session('support');
    if (board) board.draft(1).body = body;
  }, body);
/** From the disk, as she chooses it. */
async function addFile(page: Page, path: string | string[], body: string): Promise<void> {
  const input = await page.evaluateHandle(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    return input;
  });
  await input.asElement()?.setInputFiles(path);
  await input.evaluate(async (input, body) => {
    const { board } = window.together.session('support');
    if (!board) throw new Error('nobody is in');
    const [draft, uploads] = [board.draft(null), board.uploads(null)];
    const added = await uploads.add([...(input.files ?? [])]);
    draft.body = body;
    uploads.keep(added.map(({ name }) => name));
  }, body);
}
async function send(page: Page): Promise<void> {
  await page.evaluate(() => {
    const { board } = window.together.session('support');
    if (!board) throw new Error('nobody is in');
    const [draft, uploads] = [board.draft(null), board.uploads(null)];
    const call = { type: 'post', title: '', topics: ['x'], new_topics: [] } as const;
    const topics = [...call.topics];
    const files = uploads.attached;
    board.send({ ...call, topics, new_topics: [], body: draft.body, files }, null);
    uploads.startAnew();
    draft.body = '';
  });
}
/** It goes out, and the swarm does not take it. */
async function refuse(page: Page, support: Server): Promise<void> {
  const isReady = () =>
    page.evaluate(() => window.together.session('support').board?.uploads(null).isReady);
  await expect.poll(isReady).toBe(true);
  support.takesNothing = { code: 'near_topic', topic: 'x', near: { name: 'y', posts: 1, last: 1 } };
  await send(page);
  const isRefused = () =>
    page.evaluate(
      () => window.together.session('support').board?.unsettled[0]?.state.type === 'refused',
    );
  await expect.poll(isRefused).toBe(true);
}
const kept = (page: Page) =>
  page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes('/draft/')));

test.beforeEach(async ({ page, swarms: { platform, support } }) => {
  await page.route('**/sign-out', (route) => route.fulfill({ status: 204 }));
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Promises', T + 10);
});

test('the line drops while she reads: its row comes with the next list, and goes with the one after that', async ({
  page,
  swarms: { platform, support },
}) => {
  const lost = feed(page).getByText("support can't be reached");
  await open(page);
  await support.stayCut();
  await expect
    .poll(() => page.evaluate(() => window.together.silent.map(({ swarm }) => swarm)))
    .toEqual(['support']);
  await expect(lost).toHaveCount(0);
  post(platform, 'heron', 'Night shift', T + 20);
  await press(page, '1 new');
  await expect(lost).toBeVisible();
  await expect(feed(page)).toContainText(/since \d\d:00, trying again/);
  await letIn(page, support);
  await expect(lost).toHaveCount(0);
  await expect(feed(page)).toContainText(/support is back\s*since \d\d:00/);
  await support.stayCut();
  await expect(lost).toBeVisible();
  await letIn(page, support);
  post(platform, 'heron', 'Day shift', T + 30);
  await press(page, '1 new');
  await expect(feed(page).getByRole('link', { name: 'Day shift' })).toBeVisible();
  await expect(feed(page)).not.toContainText('support is');
});

test('out of reach when the page is opened: its row is there with the first list', async ({
  page,
  swarms: { support },
}) => {
  support.onHello = () => false;
  await page.goto('/unheard/');
  await expect(feed(page).getByRole('link', { name: 'Refunds fail' })).toBeVisible();
  await expect(feed(page).getByText("support can't be reached")).toBeVisible();
});

test('a new key: the row stands there at once, and leads into the swarm', async ({
  page,
  swarms: { support },
}) => {
  await open(page);
  support.turnOut({ code: 'key_changed' });
  await expect(feed(page)).toContainText('support has a new key. I kept your seat');
  await expect(feed(page).getByRole('link', { name: 'Promises' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Go in to support' })).toHaveAttribute(
    'href',
    '/s/support/',
  );
});

test('closed: her words stand there whole, and are copied letter for letter', async ({
  page,
  swarms: { support },
}) => {
  const TYPED = '  One \u00b7 two\n\n\n\u202bthree\u202c  \n';
  await open(page);
  await begin(page, TYPED);
  await page.clock.runFor(1_000);
  await reply(page, 'I can call the hotel');
  support.turnOut(CLOSED);
  await expect(row(page)).toContainText('I kept what you had begun');
  await row(page).click();
  const texts = room(page).getByRole('article');
  await expect(texts).toHaveText([/Reply.*I can call the hotel/s, /New post.*Hours.*One . two/s]);
  const button = texts.nth(1).getByRole('button', { name: 'Copy' });
  await button.click();
  await expectCopied(page, `Hours\n${TYPED}`);
  await expect(texts.nth(1).getByRole('button')).toHaveText('Copied');
});

for (const isRefused of [false, true])
  test(`a post ${isRefused ? 'that support has refused' : 'without an answer when it closed'}: ${isRefused ? 'it is certainly not there' : 'it may be there already, and both sentences say so'}`, async ({
    page,
    swarms: { support },
  }) => {
    await open(page);
    await begin(page, 'Three customers wrote', '');
    if (isRefused) await refuse(page, support);
    else {
      const { promise: isSent, resolve: sent } = Promise.withResolvers<null>();
      support.onCall = ({ type }) => {
        if (type !== 'post') return true;
        sent(null);
        return new Promise(() => {});
      };
      await send(page);
      await isSent;
    }
    await reply(page, 'I can call the hotel');
    support.turnOut(CLOSED);
    await row(page).click();
    const post = room(page).getByRole('article', { name: 'New post' });
    await expect(post).toContainText('Three customers wrote');
    await expect(room(page).getByText('Not confirmed')).toHaveCount(isRefused ? 0 : 1);
    await expect(post.getByText('Not confirmed')).toHaveCount(isRefused ? 0 : 1);
    const also = isRefused ? '' : ', and words that may not have arrived';
    await expect(room(page)).toContainText(`Signing out clears what you have not posted${also}.`);
    await post.getByRole('button').click();
    await expectCopied(page, 'Three customers wrote');
  });

test('signing out asks first: Stay and Escape leave everything, a double press too', async ({
  page,
  swarms: { support },
}) => {
  await page.addInitScript(() => {
    const text = { title: 'Mine', body: '', topics: [], new_topics: [], changedAt: 1 };
    localStorage.setItem('of/platform/dana/draft/new', JSON.stringify(text));
    // Feeds that were begun. A closed swarm takes none, so nobody names hers.
    for (const name of ['dana', 'moss']) localStorage.setItem(`of/support/${name}/sentence`, '{}');
  });
  await open(page);
  await begin(page, 'Three customers wrote');
  support.turnOut(CLOSED);
  await row(page).click();
  const out = room(page).getByRole('button', { name: 'Sign out of support' });
  const stay = room(page).getByRole('button', { name: 'Stay' });
  const question = room(page).getByRole('group', { name: 'Sign out' });
  await expect(room(page)).toContainText('Signing out clears what you have not posted.');
  await out.dblclick();
  await expect(question).toHaveText(/return to support as dana\.\s*Stay\s*Sign out$/);
  await later(page);
  await stay.click();
  await later(page);
  await out.click();
  await expect(stay).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(out).toBeFocused();
  await out.click();
  // A button that has just come takes no press yet.
  await expect(stay).toBeFocused();
  await later(page);
  await stay.press('Enter');
  await expect(row(page)).toHaveAttribute('aria-current', 'true');
  expect(await kept(page)).toHaveLength(2);
  await out.click();
  await expect(stay).toBeFocused();
  await later(page);
  await question.getByRole('button', { name: 'Sign out' }).press('Enter');
  await expect(room(page)).toBeEmpty();
  await expect(feed(page)).not.toContainText('support');
  expect(await kept(page)).toEqual(['of/platform/dana/draft/new']);
  const isBegun = (name: string) =>
    page.evaluate((name) => localStorage.getItem(`of/support/${name}/sentence`) !== null, name);
  expect([await isBegun('dana'), await isBegun('moss')]).toEqual([false, true]);
});

test('nothing of hers is left: another tab writes while the row asks, and it leads to her words', async ({
  page,
  swarms: { support },
}) => {
  await open(page);
  support.turnOut(CLOSED);
  await press(page, 'Sign out of support');
  await expect(feed(page)).toContainText('You need your password to return to support as dana.');
  await expect(feed(page)).not.toContainText('Signing out clears');
  const other = await page.context().newPage();
  await other.route('**/other', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await other.goto('/other');
  const keep = (text: object) =>
    other.evaluate(
      (text) => localStorage.setItem('of/support/dana/draft/new', JSON.stringify(text)),
      text,
    );
  await keep({ title: 'Hours' });
  await expect(row(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stay' })).toHaveCount(0);
  // One that only a newer page can read has no words to open.
  await keep({ title: 7 });
  await expect.poll(() => page.evaluate('Object.values(localStorage)')).toContain('{"title":7}');
  await press(page, 'Sign out of support');
  await expect(feed(page)).toContainText('Signing out clears what you have not posted.');
});

test('a file of a post without a swarm that only this one has: the question in the row names it', async ({
  page,
  swarms: { support },
}) => {
  await page.addInitScript(() => {
    const file = { file: 'f'.repeat(64), name: 'october.png', size: 9, kind: null, remarks: [] };
    const body = '![](<october.png>)';
    const text = { title: 'Hours', body, topics: [], new_topics: [], files: [file], changedAt: 1 };
    const homes = { [file.file]: ['support'] };
    window.lay({ id: 'one', owner: { swarm: 'platform', name: 'dana' }, homes, text });
  });
  await open(page);
  support.turnOut(CLOSED);
  await press(page, 'Sign out of support');
  await expect(feed(page)).toContainText('The post with october.png stays, without it.');
});

test('a double press saves a file once, and the next file may follow at once', async ({
  page,
  swarms: { support },
}) => {
  const folder = mkdtempSync(join(tmpdir(), 'qualm-'));
  await open(page);
  const paths = ['march.txt', 'april.txt'].map((name) => join(folder, name));
  for (const path of paths) writeFileSync(path, path);
  await addFile(page, paths, '[march.txt](<march.txt>)\n\n[april.txt](<april.txt>)');
  support.turnOut(CLOSED);
  await row(page).click();
  const save = (name: string) => room(page).getByRole('button', { name: `Save ${name}` });
  await expect(save('april.txt')).toBeVisible();
  const saved: string[] = [];
  page.on('download', (file) => saved.push(file.suggestedFilename()));
  // No time passes between these three.
  await save('march.txt').dblclick();
  await save('april.txt').click();
  await expect.poll(() => saved).toContain('april.txt');
  expect(saved).toEqual(['march.txt', 'april.txt']);
});

for (const isSent of [false, true])
  test(`a file of ${isSent ? 'a refused post' : 'a draft'} is saved as it is; once it was changed on the disk that is said, and closing asks no more`, async ({
    page,
    browserName,
    swarms: { support },
  }) => {
    const path = join(mkdtempSync(join(tmpdir(), 'qualm-')), 'october.html');
    const BYTES = '<!doctype html><title>Opened</title>';
    writeFileSync(path, BYTES);
    await open(page);
    // Of a draft it is still on its way when the swarm closes.
    if (!isSent) support.onCall = ({ type }) => type !== 'send_part' || new Promise(() => {});
    await addFile(page, path, '[october.html](<october.html>)');
    if (isSent) await refuse(page, support);
    support.turnOut(CLOSED);
    await row(page).click();
    await expect(room(page).getByRole('button', { name: 'Copy' })).toHaveCount(0);
    const save = room(page).getByRole('button', { name: 'Save october.html' });
    const saving = page.waitForEvent('download');
    await save.click();
    const saved = await saving;
    expect(saved.suggestedFilename()).toBe('october.html');
    expect(readFileSync(await saved.path(), 'utf8')).toBe(BYTES);
    expect(page.context().pages()).toHaveLength(1);
    expect(await page.evaluate(() => window.together.unkept)).toBe('file');
    // It reads the file as it is now.
    if (browserName === 'firefox') return;
    writeFileSync(path, `${BYTES}<p>More`);
    // WebKit knows it by the whole second in which it was written.
    const changed = new Date(Date.now() + 5_000);
    utimesSync(path, changed, changed);
    await later(page);
    await save.click();
    const says = room(page).getByText('october.html was changed or moved on your computer.');
    await expect(says).toBeVisible();
    await expect(save).toHaveCount(0);
    expect(await page.evaluate(() => window.together.unkept)).toBeNull();
    await page.evaluate(() => (location.hash = ''));
    await expect(says).toHaveCount(0);
    await row(page).click();
    await expect(says).toBeVisible();
  });
