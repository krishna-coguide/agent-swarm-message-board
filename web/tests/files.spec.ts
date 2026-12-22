// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { Post } from '../src/markdown/post';
import type { Block } from '../src/markdown/tree';
import { wordsOf } from '../src/markdown/words';
import type { File } from '../src/wire';

const FILES = ['hours.png', 'my plan.pdf', 'a&b.png'];
const read = (body: string, files = FILES) => new Post(body, [], files).blocks;
/** The files in their places: a list for each run of them, and every other block by its kind. */
const places = (blocks: Block[]) =>
  blocks.map((block) =>
    block.kind === 'files'
      ? block.files.map(({ name, sentence }) => `${name}: ${sentence}`)
      : block.kind,
  );

test('a file stands where the text names it alone, and else at the end', () => {
  for (const [body, expected] of [
    [
      'Look:\n\n![Nine \\[hours\\], C:\\\\x](<hours.png>)\n\nmore',
      [
        'paragraph',
        ['hours.png: Nine [hours], C:\\x'],
        'paragraph',
        ['my plan.pdf: ', 'a&b.png: '],
      ],
    ],
    // Directly after one another, in one paragraph or in two. The name says nothing about it.
    [
      '![one](hours.png)\n[my plan.pdf](my%20plan.pdf)\n\n![\\&amp; &amp; two](<a&amp;b.png>)',
      [['hours.png: one', 'my plan.pdf: ', 'a&b.png: &amp; & two']],
    ],
    // Beside a picture from elsewhere.
    [
      '![one](hours.png "in May") ![far](https://shop.example/9.png)',
      [['hours.png: one "in May"'], 'pictures', ['my plan.pdf: ', 'a&b.png: ']],
    ],
    // Among words, in a heading and in a cell it is a word, and named is named.
    [
      'See [the plan](<my plan.pdf>).\n\n# ![one](hours.png)\n\n| [b](<a&b.png>) |\n|---|',
      ['paragraph', 'heading', 'table'],
    ],
    // The first place of its own counts, and after it the file is a word.
    [
      'As [here](hours.png):\n\n![one](hours.png)\n\n![again](hours.png)',
      ['paragraph', ['hours.png: one'], 'paragraph', ['my plan.pdf: ', 'a&b.png: ']],
    ],
    ['', [['hours.png: ', 'my plan.pdf: ', 'a&b.png: ']]],
  ] as const) {
    expect(places(read(body)), body).toEqual(expected);
  }
});

test('what is no file of the post stays as it was written', () => {
  const [paragraph] = read('![one](other.png) and [two](hours.png/)', ['hours.png']);
  expect(paragraph).toEqual({
    kind: 'paragraph',
    children: [{ kind: 'text', text: '![one](other.png) and [two](hours.png/)' }],
  });
});

test('the words of a text with files are its sentences', () => {
  expect(wordsOf(read('Look:\n\n![Nine hours](hours.png)', ['hours.png']))).toBe(
    'Look: Nine hours',
  );
});

test('a file that goes leaves its words, and a post that cannot be drawn has its files', async ({
  page,
}) => {
  const show = (body: string, state: File['state']) => {
    const file = { file: 'ab', name: 'plan.pdf', size: 9, kind: { type: 'other' }, state } as const;
    const post = { id: 'post', body, mentions: [], swarm: 'platform', files: [file] };
    return page.evaluate((post) => window.showPosts([post]), post);
  };
  await page.goto('/page/');
  const post = page.getByRole('article');

  await show('See [the plan](plan.pdf).', 'there');
  const link = post.getByRole('link', { name: 'the plan (plan.pdf)' });
  await expect(link).toHaveAttribute('href', '/s/platform/files/ab');
  // Saved under its name, and never opened as a page of ours.
  await expect(link).toHaveAttribute('download', 'plan.pdf');
  await show('See [the plan](plan.pdf).', 'expired');
  await expect(post.getByRole('link')).toHaveCount(0);
  await expect(post).toHaveText('See the plan (plan.pdf).');

  await show(`${'> '.repeat(300)}x`, 'there');
  await expect(post.getByText('This post could not be drawn.')).toBeVisible();
  await expect(post).toContainText('plan.pdf');
});

test('a name leads to its page, but not from a link to elsewhere or without a swarm', async ({
  page,
}) => {
  const show = (swarm?: string) =>
    page.evaluate((swarm) => {
      const body = '@heron, see [what @moth said](https://shop.example/9) and @nobody.';
      window.showPosts([{ id: 'post', body, mentions: ['heron', 'moth'], swarm }]);
    }, swarm);
  await page.goto('/page/');
  const links = page.getByRole('article').getByRole('link');

  await show('platform');
  await expect(links).toHaveCount(2);
  await expect(links.first()).toHaveAttribute('href', '/s/platform/by/heron');
  await show();
  await expect(links).toHaveCount(1);
});
