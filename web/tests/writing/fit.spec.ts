// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from './writer';

const TEXT = `@sales-lead, you can **promise** it to **Tom**, **Val** and AV**AV**To, one **fi**le each.

## How to avoid it
- **First** the export of every single site, with the hours in the time of that site
  > \u05d0\u05d1\u05d2 **\u05d3\u05d4\u05d5** \u{1f469}\u200d\u{1f467} \u65e5\u672c\u8a9e**\u306e**\u6587\tand \`a tab\`

${'long'.repeat(60)}\x20\x20
`;

test('the drawn letters lie exactly under those of the field', async ({ writer }) => {
  const { page, field } = writer;
  await field.fill(TEXT);
  await page.evaluate(() => document.fonts.ready);

  // Without colours and outlines, once the letters of the copy and once those of the field.
  const shot = async (shown: 'copy' | 'field') => {
    await page.evaluate((shown) => {
      const field = document.querySelector('textarea');
      const copy = document.querySelector<HTMLElement>('.copy');
      if (!field || !copy) throw new Error('There is no field.');
      field.style.color = shown === 'field' ? 'black' : 'transparent';
      copy.style.visibility = shown === 'copy' ? 'visible' : 'hidden';
      copy.style.color = 'black';
      copy.style.setProperty('--edge-strong', 'transparent');
      for (const piece of copy.querySelectorAll('span')) {
        piece.style.color = 'black';
        piece.style.webkitTextStroke = '0';
      }
    }, shown);
    return page.locator('main').screenshot();
  };
  for (const [width, size] of [
    [1440, 19],
    [390, 19],
    [390, 32],
  ] as const) {
    await page.setViewportSize({ width, height: 2000 });
    await page.locator('main').evaluate((main, size) => {
      main.style.fontSize = `${size}px`;
      main.style.lineHeight = '1.6';
      main.style.maxHeight = 'none';
    }, size);
    const isSame = (await shot('copy')).equals(await shot('field'));
    expect(isSame, `${width} pixels wide, letters of ${size}`).toBe(true);
  }
});

test('where the two would part, only the field is shown', async ({ writer }) => {
  const { field, copy } = writer;
  await field.fill(TEXT);
  await expect(copy).toBeVisible();
  await copy.evaluate((copy) => (copy.style.letterSpacing = '3px'));
  await expect(copy).toBeHidden();
  await expect(field).not.toHaveCSS('color', 'rgba(0, 0, 0, 0)');
});
