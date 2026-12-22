import { expect, test } from './writer';

test('what is sent is what was typed, byte for byte', async ({ writer }) => {
  const { page, field } = writer;
  const odd = 'two spaces  \n\ta tab, \u2028, \u{1f469}\u200d\u{1f467} and \u00a0 \n\n ';
  const text =
    odd +
    `- **64** ${'KiB of `words` '.repeat(60)}\n`.repeat(80).slice(0, 65_536 - odd.length - 10);
  await page.keyboard.insertText(text);
  expect((await writer.text()) === text).toBe(true);
  await expect(field).toHaveValue(text);
});

test('Tab takes the name that is offered, and undo goes on behind it', async ({ writer }) => {
  const { page } = writer;
  await page.keyboard.type('Ask @sal');
  await expect(page.getByRole('status')).toHaveText('sales-lead, Tab takes it');
  await page.keyboard.press('Tab');
  expect(await writer.text()).toBe('Ask @sales-lead');
  expect(await writer.undo()).toBe('Ask @sal');
  // Chromium would go back letter by letter if a node were removed at each of them.
  expect(await writer.undo()).toBe('');
});

test('words put in from outside can be undone', async ({ writer }) => {
  const { page } = writer;
  await page.keyboard.type('It is April.');
  await page.evaluate(() => window.writing.insert(0, '@sales-lead, '));
  await page.keyboard.type(' Sure.');
  expect(await writer.text()).toBe('@sales-lead, It is April. Sure.');
  expect(await writer.undo()).toBe('@sales-lead, It is April.');
  expect(await writer.undo()).toBe('It is April.');
  expect(await writer.undo()).toBe('');
});

test('Escape takes the offer away, and Tab then leaves the field', async ({ writer }) => {
  const { page, field } = writer;
  await page.keyboard.type('@kes');
  const offer = page.getByRole('button', { name: 'kestrel-care' });
  await expect(offer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(offer).toBeHidden();
  await page.keyboard.press('Tab');
  await expect(field).not.toBeFocused();
  expect(await writer.text()).toBe('@kes');
});

test('nothing is a heading, bold or a name inside code', async ({ writer }) => {
  const { page, field, copy } = writer;
  await field.fill('## Yes **yes** @heron\n```\n# no **no** @heron\n```\n`**no** @heron`');
  await expect(copy.locator('.strong')).toHaveText(['Yes ', 'yes', ' ']);
  await expect(copy.locator('.name')).toHaveText(['@heron']);
  await field.fill('```\n@kes');
  await page.keyboard.press('Control+End');
  await expect(page.getByRole('status')).toBeEmpty();
});

test('letters that are still being composed can be read', async ({ writer }) => {
  const { page, field, copy } = writer;
  const input = await page.context().newCDPSession(page);
  await input.send('Input.imeSetComposition', {
    text: '\u306b\u307b',
    selectionStart: 2,
    selectionEnd: 2,
  });
  await expect(copy).toBeHidden();
  await expect(field).not.toHaveCSS('color', 'rgba(0, 0, 0, 0)');
  await input.send('Input.insertText', { text: '\u65e5\u672c' });
  await expect(copy).toBeVisible();
  expect(await writer.text()).toBe('\u65e5\u672c');
});

test('Ctrl and Enter sends, Enter alone makes a line', async ({ writer }) => {
  const { page } = writer;
  await page.keyboard.type('One');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Sent 0.')).toBeVisible();
  await page.keyboard.press('Control+Enter');
  await expect(page.getByText('Sent 1.')).toBeVisible();
  expect(await writer.text()).toBe('One\n');
});
