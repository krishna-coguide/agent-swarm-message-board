// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from './board';

test('the keyboard reaches every link and what scrolls, and passes what fits', async ({
  board,
}) => {
  const wide = 'wide_'.repeat(90);
  await board.show({
    body: [
      '[first](https://example.org/1)',
      '| fits |\n| - |\n| x |\n\n```\nfits\n```\n\n$$x$$',
      `| one | two |\n| - | - |\n| ${wide} | [second](https://example.org/2) |`,
      `\`\`\`\n${wide}\n\`\`\``,
      '[third](https://example.org/3)',
    ].join('\n\n'),
  });
  await board.expectDrawn();
  const { keyboard } = board.page;

  await keyboard.press('Tab');
  await expect(board.post().getByRole('link', { name: 'first' })).toBeFocused();

  for (const [name, next] of [
    ['Table', 'second'],
    ['Code', 'third'],
  ] as const) {
    await keyboard.press('Tab');
    const box = board.post().getByRole('group', { name }).filter({ hasText: wide });
    await expect(box).toBeFocused();
    await keyboard.press('ArrowRight');
    await expect.poll(() => box.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
    await keyboard.press('Tab');
    await expect(board.post().getByRole('link', { name: next })).toBeFocused();
  }
});

test('nothing makes the page wider than a phone', async ({ board }) => {
  await board.page.setViewportSize({ width: 360, height: 800 });
  const long = 'unbroken'.repeat(300);
  const body = `# ${long}\n\n${long} [${long}](https://${'long.'.repeat(40)}example)\n\n> - ${long}\n\n| ${long} |\n| - |\n\n    ${long}\n\n<b title=${long}>`;
  await board.show({ id: 'drawn', body }, { id: 'source', body: `${'> '.repeat(300)}${long}` });
  await board.expectDrawn('drawn');
  await expect(board.couldNotDraw('source')).toBeVisible();
  const pageWidth = await board.page.evaluate(() => document.documentElement.scrollWidth);
  expect(pageWidth).toBeLessThanOrEqual(360);
});
