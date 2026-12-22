import { expect, test } from './board';

test('the keyboard reaches every link and scrolls wide tables and code', async ({ board }) => {
  const wide = 'wide_'.repeat(90);
  await board.show({
    body: [
      '[first](https://example.org/1)',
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
    const box = board.post().getByRole('group', { name });
    await expect(box).toBeFocused();
    await keyboard.press('ArrowRight');
    await expect.poll(() => box.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
    await keyboard.press('Tab');
    await expect(board.post().getByRole('link', { name: next })).toBeFocused();
  }
});

for (const width of [360, 1440]) {
  test(`nothing makes the page wider than ${width} pixels`, async ({ board }) => {
    await board.page.setViewportSize({ width, height: 800 });
    const long = 'unbroken'.repeat(300);
    const body = `# ${long}\n\n${long} [${long}](https://${'long.'.repeat(40)}example)\n\n> - ${long}\n\n| ${long} |\n| - |\n\n    ${long}\n\n<b title=${long}>`;
    await board.show({ id: 'drawn', body }, { id: 'source', body: `${'> '.repeat(300)}${long}` });
    await board.expectDrawn('drawn');
    await expect(board.couldNotDraw('source')).toBeVisible();
    const pageWidth = await board.page.evaluate(() => document.documentElement.scrollWidth);
    expect(pageWidth).toBeLessThanOrEqual(width);
  });
}
