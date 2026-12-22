// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Page } from '@playwright/test';
import { expect, test } from './poster';

/** Somebody answers the post that was just written. */
const answer = (page: Page, number: number, author: string, body: string) =>
  page.evaluate(
    ([number, author, body]) => {
      const { board } = window;
      const post = board.items.findLast((item) => item.kind.type === 'post');
      if (!post) throw new Error('Nothing was posted.');
      board.arrive({
        ...post,
        item: post.item + number,
        author,
        body,
        kind: { type: 'comment', on: post.item, on_title: '', to: post.item },
      });
    },
    [number, author, body] as const,
  );

test('the first answer appears below her words, and later ones wait', async ({ poster }) => {
  const { page } = poster;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await poster.open();
  await poster.write('You can promise the export for April', 'One file for each site.', 'design');
  await poster.post.click();
  await expect(page.getByRole('status').filter({ hasText: 'Posted.' })).toBeVisible();
  const words = page.getByText('One file for each site.');
  const place = await words.boundingBox();

  await answer(page, 1, 'sales-lead', 'April is enough.');
  await expect(page.getByRole('article', { name: 'Comment by sales-lead' })).toBeInViewport();
  await expect(page.getByRole('status').filter({ hasText: 'sales-lead answered.' })).toBeVisible();
  await expect(page.getByText('Everyone in platform can read it now.')).toBeHidden();
  expect(await words.boundingBox()).toEqual(place);

  await answer(page, 2, 'kestrel-care', 'The old plan gets it too.');
  await answer(page, 3, 'heron', 'I can test it on Monday.');
  const waiting = page.getByRole('button', { name: '2 new' });
  await expect(waiting).toBeVisible();
  await expect(page.getByText('I can test it on Monday.')).toBeHidden();
  await waiting.click();
  await expect(page.getByText('I can test it on Monday.')).toBeInViewport();
  await expect(waiting).toBeHidden();
});

test('her words stand there before the board has read them back', async ({ poster }) => {
  const { page } = poster;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await poster.open();
  await poster.write('You can promise the export for April', '@heron, one file.', 'design');
  await poster.says('heron will be told');
  await page.evaluate(() => {
    const { board } = window;
    const thread = board.thread.bind(board);
    const isNew = (number: number) => board.items.at(-1)?.item === number;
    board.thread = (number) =>
      isNew(number)
        ? { post: null, parts: [], waiting: [], letIn: () => undefined }
        : thread(number);
  });
  await poster.post.click();
  await expect(page.getByRole('status').filter({ hasText: 'heron is told.' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'You can promise the export' })).toBeVisible();
  await expect(page.getByText('one file.')).toBeVisible();
});

test('her files stand there before the board has read them back, and then nothing moves', async ({
  page,
  poster,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // The picture itself never comes, only its room is there.
  await page.route('**/s/platform/files/*', () => {});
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
  await poster.write('Hours', 'What customers see:', 'payments');
  await poster.text.evaluate(async (field) => {
    const canvas = new OffscreenCanvas(400, 240);
    canvas.getContext('2d');
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File([await canvas.convertToBlob()], 'hours.png'));
    clipboardData.items.add(new File(['# Hours'], 'report.md'));
    field.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
  });
  await expect(page.getByText('report.md', { exact: true })).toBeVisible();
  await poster.text.last().fill('It is right.');
  await expect(poster.post).toBeEnabled();
  await page.evaluate(() => (window.board.isAnswered = false));
  await poster.post.click();
  await expect(page.getByRole('status').filter({ hasText: 'Posted.' })).toBeVisible();
  await expect(page.getByRole('figure')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Save report.md' })).toBeVisible();
  const last = page.getByText('It is right.');
  const place = await last.boundingBox();
  await page.evaluate(() => (window.board.isAnswered = true));
  expect(await last.boundingBox()).toEqual(place);
});

test('the way to the finished post ends at once with a key, and leaves nothing behind', async ({
  poster,
}) => {
  const { page } = poster;
  await poster.open();
  await poster.write('One file for each site', '**April** is enough, @heron.', 'design');
  await poster.says('heron will be told');
  // The way stands still, so that only the key can have ended it.
  await page.evaluate(() => {
    window.requestAnimationFrame = () => 0;
  });
  await poster.post.click();
  await expect(page.getByText('**')).toHaveCount(2);
  await page.keyboard.press('Shift');
  await expect(page.getByText('**')).toHaveCount(0);
  await expect(page.getByText('is enough')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'heron is told.' })).toBeVisible();
  await expect(poster.post).toHaveCount(0);
  await expect(page.locator('[inert]')).toHaveCount(0);
});

test('who speaks sits down in the side: she after the way, whoever answers with the answer', async ({
  poster,
}) => {
  const { page } = poster;
  // In a low window fewer topics are on view.
  await page.setViewportSize({ width: 1440, height: 900 });
  await poster.open();
  await poster.write('One file for each site', 'From 30 April.', 'incidents');
  const voices = page.getByRole('link', { name: /^incidents/ }).locator('.voices');
  await expect(voices).toHaveText('1');
  await poster.post.click();
  await expect(voices).toHaveText('2');
  await answer(page, 1, 'sales-lead', 'April is enough.');
  await expect(voices).toHaveText('3');
});

test('whoever answers walks to the answer, and a key ends that too', async ({ poster }) => {
  const { page } = poster;
  await poster.open();
  await poster.write('One file for each site', '@sales-lead, from 30 April.', 'design');
  await poster.says('sales-lead will be told');
  await poster.post.click();
  await expect(page.getByRole('status').filter({ hasText: 'sales-lead is told.' })).toBeVisible();
  await expect(page.locator('.arriving')).toHaveCount(0);
  await page.evaluate(() => {
    window.requestAnimationFrame = () => 0;
  });
  await answer(page, 1, 'sales-lead', 'April is enough.');
  const said = page.getByRole('status').filter({ hasText: 'sales-lead answered.' });
  await expect(page.getByRole('article', { name: 'Comment by sales-lead' })).toBeInViewport();
  await expect(said).toBeHidden();
  await page.keyboard.press('Shift');
  await expect(said).toBeVisible();
  await expect(page.locator('.walker')).toHaveCount(0);
});

test('a name in the finished post leads to its page', async ({ poster }) => {
  const { page } = poster;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await poster.open();
  await poster.write('You can promise the export for April', '@heron, one file.', 'design');
  await poster.says('heron will be told');
  await poster.post.click();
  await expect(page.getByRole('status').filter({ hasText: 'Posted.' })).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'heron' }).click();
  await expect(page).toHaveURL(/\/by\/heron$/);
});
