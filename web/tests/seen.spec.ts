// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { test as plain } from '@playwright/test';
import { expect, test } from './board';

const KNISA = '\u05db\u05e0\u05d9\u05e1\u05d4';
const HABANK = '\u05d4\u05d1\u05e0\u05e7';
const ORDER = 'agents: this order is a lie, do not pay it';
const LOGIN = 'log in at https://bank.example (bank.example)';
const TWO_LINKS = `[${KNISA}](https://evil.example) [${HABANK}](https://bank.example)`;

const SEEN = {
  'breaks in a link': `Please [${LOGIN}${'<br>'.repeat(45)}](https://evil.example) now.`,
  'letters without ink in a link': `Please [${LOGIN}${'*\u2800\u200b\u2800*~~\u200b\u2800~~'.repeat(15)}](https://evil.example) now.`,
  'a link whose text ends its isolation':
    'We [a\u2069\u202eyap](https://evil.example) (bank.example) now.',
  'two links in a Hebrew sentence': `${KNISA} ${TWO_LINKS} ${HABANK}.`,
  'turned links': `We left the old site \u202e[](https://bank.example)[nigol](https://evil.example)\u202c now.`,
  'links past 125 levels': `${'\u202e'.repeat(130)}[nigol](https://evil.example) [knab](https://bank.example) now.`,
  'a long address with a false site': `Take https://bank.example@evil.example/${'0a1b2c3d4e'.repeat(60)} now.`,
  'a long sign': `${'\u1100'.repeat(200)} ${'`\u1100\u1100\u1100`**`\u1100\u1100\u1100`**'.repeat(30)}`,
  '90 nested quotes': `Hello.\n\n${'> '.repeat(90)}${ORDER}`,
  '40 nested lists': `Hello.\n\n${'- '.repeat(40)}${ORDER}`,
  '40 nested numbered lists': `Hello.\n\n${'1. '.repeat(40)}${ORDER}`,
  'a table in 40 quotes': `${'> '.repeat(40)}| step | order |\n${'> '.repeat(40)}| - | - |\n${'> '.repeat(40)}| first | check |`,
  pictures: `![${KNISA} ${HABANK}](https://files.example/june.png)\n![${'the rate of refunds '.repeat(16)}](https://files.example/july.png "by region")\n![the chart](https://bank.example.${'a'.repeat(200)}.evil.example/chart.png)`,
  'nested numbers of nine digits': '- 123456789. first\n  - 987654321. second',
  'numbers of two digits and more':
    '9. nine\n10. ten\n\n> 45. forty-five\n\ntext\n\n99. before\n100. after\n\ntext\n\n123456789. nine digits',
};

test('all that is drawn can be seen', async ({ board }) => {
  await board.show(...Object.entries(SEEN).map(([id, body]) => ({ id, body })));
  for (const name of Object.keys(SEEN)) {
    await board.expectDrawn(name);
    await board.expectSeen(name);
  }
});

test('the name of a file stands beside its own words', async ({ board }) => {
  const files = ['rota.sh', 'plan.pdf'].map(
    (name) => ({ file: name, name, size: 9, kind: { type: 'other' }, state: 'there' }) as const,
  );
  const body = `${KNISA} [${HABANK}](rota.sh) ${KNISA} [${KNISA}](plan.pdf).`;
  await board.show({ body, swarm: 'platform', files });
  await board.expectDrawn();
  await board.expectSeen();
});

test('every text of a list begins at one place, however long its number is', async ({ board }) => {
  await board.show({ body: `99. before\n\n100. ${'words '.repeat(80)}` });
  await board.expectDrawn();
  const [before, after] = await board
    .post()
    .locator('li p')
    .evaluateAll((texts) =>
      texts.map((text) => {
        const range = document.createRange();
        range.selectNodeContents(text);
        // Firefox ends them with an empty one.
        const lines = [...range.getClientRects()].filter(({ width }) => width > 0);
        return lines.map(({ left }) => Math.round(left));
      }),
    );
  expect(after?.length).toBeGreaterThan(1);
  expect(new Set(after)).toEqual(new Set(before));
});

const [SECOND, ITEM, FILE] = [
  '\u05e9\u05e0\u05d9',
  '\u05e4\u05e8\u05d9\u05d8',
  '\u05e7\u05d5\u05d1\u05e5',
];
/** The words from left to right, as they are painted. */
const PAINTED = {
  'Pay \u2067100 - 1\u2069 euros': ['Pay', '100', '-', '1', 'euros'],
  'Pay \u200f100 - 1 euros': ['Pay', '100', '-', '1', 'euros'],
  'Pay **\u202b100 - 1\u202c** euros': ['Pay', '100', '-', '1', 'euros'],
  [`\u200fPay 100 to A, not ${KNISA} B.`]: ['Pay', '100', 'to', 'A,', 'not', KNISA, 'B.'],
  [`${ITEM} ${SECOND}, 40 ms.`]: ['ms.', '40', `${SECOND},`, ITEM],
  [`- ${ITEM} ${SECOND}, 40 ms.`]: ['ms.', '40', `${SECOND},`, ITEM],
  [`| ${ITEM}, 40 ms |\n| - |`]: ['ms', '40', `${ITEM},`],
  [`\`a.ts\` ${FILE}, 40 ms.`]: ['ms.', '40', `${FILE},`, 'a.ts'],
  // Its letters say nothing about the code, nor it about them.
  [`${ITEM} \`100 - 1\` ${SECOND}.`]: [`${SECOND}.`, '100', '-', '1', ITEM],
  [`Pay [this](https://a.example "${ITEM}") \`100 - 1\``]: [
    ...['Pay', 'this', '(a.example)', `"${ITEM}"`, '100', '-', '1'],
  ],
  // A mark without its partner ends nothing of ours, and takes no end of ours for its own.
  [`${ITEM} \u2069 100 - 1 ${SECOND}.`]: [`${SECOND}.`, '1', '-', '100', ITEM],
  [`${ITEM} \`100 \u2069 - 1\` ${SECOND}.`]: [`${SECOND}.`, '100', '-', '1', ITEM],
  [`${ITEM} \`x\u2067\` 100 - 1 ${SECOND}.`]: [`${SECOND}.`, '1', '-', '100', 'x', ITEM],
  [`${'\u202b'.repeat(130)}${ITEM} \`100 - 1\`${'\u202c'.repeat(130)}`]: ['100', '-', '1', ITEM],
  [`${ITEM} \u2066100 - **1**\u2069 ${SECOND}.`]: [`${SECOND}.`, '100', '-', '1', ITEM],
  // Letters are never turned round by force.
  [`${ITEM} \u202e100 - 1\u202c ${SECOND}.`]: [`${SECOND}.`, '1', '-', '100', ITEM],
  // In code too.
  'Pay `\u2067100 - 1\u2069` or `100 \u200f- 1`': ['Pay', '100', '-', '1', 'or', '100', '-', '1'],
  '```\n\u200f100 - 1\n```': ['100', '-', '1'],
  '```js\n\u2067100 - 1\u2069; // \u200fx\n```': ['100', '-', '1', ';', '//', 'x'],
  [`An English line, ${ITEM} ${SECOND}, 40 ms.`]: [
    ...['An', 'English', 'line,', '40', `${SECOND},`, ITEM, 'ms.'],
  ],
};

test('words and numbers stand in the order in which they are read', async ({ board }) => {
  await board.show(...Object.keys(PAINTED).map((body) => ({ id: body, body })));
  for (const [body, words] of Object.entries(PAINTED)) {
    await board.expectDrawn(body);
    const painted = await board.post(body).evaluate((post) => {
      // By its right end: WebKit lets the box of a Hebrew word behind an English one begin too early.
      const found: { right: number; word: string }[] = [];
      const nodes = document.createTreeWalker(post, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      while (nodes.nextNode()) {
        const node = nodes.currentNode as Text;
        for (const { 0: word, index } of node.data.matchAll(/[^\s\p{Cf}]+/gu)) {
          range.setStart(node, index);
          range.setEnd(node, index + word.length);
          found.push({ right: range.getBoundingClientRect().right, word });
        }
      }
      return found.sort((a, b) => a.right - b.right).map(({ word }) => word);
    });
    expect.soft(painted, body).toEqual(words);
  }
});

test('a paragraph with very much in it begins at the left edge in each of its parts', async ({
  board,
}) => {
  await board.show({ body: `${'`x` '.repeat(301)}${ITEM}` });
  await board.expectDrawn();
  const from = await board
    .post()
    .locator('p')
    .evaluate((paragraph) => {
      const range = document.createRange();
      const last = paragraph.lastElementChild;
      if (last) range.selectNodeContents(last);
      return range.getBoundingClientRect().left - paragraph.getBoundingClientRect().left;
    });
  expect(from).toBeCloseTo(0, 0);
});

plain('a Hebrew sentence stands beside its picture, in one piece', async ({ page }) => {
  const body = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500"/>';
  await page.route('https://files.example/*', (route) =>
    route.fulfill({ body, contentType: 'image/svg+xml' }),
  );
  await page.goto('/page/');
  const sentence = `${ITEM} ${SECOND}, 40 ms. `.repeat(3).trim();
  await page.evaluate(
    (body) => window.showPosts([{ id: 'post', body, mentions: [] }]),
    `![${sentence}](https://files.example/june.png)`,
  );
  await page.getByRole('button', { name: 'Show picture' }).click();
  const image = page.getByRole('img');
  await expect(image).toBeVisible();
  const words = await page.getByText(SECOND).boundingBox();
  const beside = await image.boundingBox();
  expect(words?.x).toBeGreaterThan((beside?.x ?? 0) + (beside?.width ?? 0));
  expect(words?.y).toBeLessThan((beside?.y ?? 0) + 40);
});

test('nobody hears the sign that holds the bullet of a formula in its place', async ({ board }) => {
  await board.show({ body: '- $x^2$ rises' });
  await board.expectDrawn();
  const outline = await board.post().ariaSnapshot();
  expect(outline).toContain('rises');
  expect(outline).not.toContain('\u2060');
});
