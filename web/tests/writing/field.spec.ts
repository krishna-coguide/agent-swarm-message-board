// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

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

test('Tab takes the name that is offered, she types straight on, and undo goes on behind it', async ({
  writer,
}) => {
  const { page } = writer;
  await page.keyboard.type('Ask @sal');
  await expect(page.getByRole('status')).toHaveText('sales-lead, Tab takes it');
  await page.keyboard.press('Tab');
  await page.keyboard.type('about it');
  expect(await writer.text()).toBe('Ask @sales-lead about it');
  expect(await writer.undo()).toBe('Ask @sales-lead ');
  expect(await writer.undo()).toBe('Ask @sal');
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

test('undo and redo bring back every letter and the caret', async ({ writer }) => {
  const { page, field } = writer;
  const caret = () => field.evaluate((area: HTMLTextAreaElement) => area.selectionStart);
  await page.clock.install();
  await page.keyboard.type('One');
  await page.clock.runFor(2000);
  await page.keyboard.type(' two');
  await page.keyboard.press('Enter');
  await page.keyboard.type('three');
  await page.keyboard.press('Home');
  await page.keyboard.type('and ');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  const steps = ['One two  \nand three', 'One two  \nthree', 'One two', 'One', ''];
  for (const text of steps) expect(await writer.undo()).toBe(text);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+y');
  expect(await caret()).toBe(3);
  for (let step = 0; step < 3; step += 1) await page.keyboard.press('Control+Shift+Z');
  expect(await writer.text()).toBe('One two  \nand three');
  expect(await caret()).toBe('One two  \nand '.length);
});

test('undo works on a keyboard without Latin letters', async ({ writer }) => {
  const { page, field } = writer;
  await page.keyboard.type('\u041f\u0440\u0438\u0432\u0435\u0442');
  await page.evaluate(() => window.writing.insert(0, '@sales-lead, '));
  await field.dispatchEvent('keydown', { key: '\u044f', code: 'KeyZ', ctrlKey: true });
  expect(await writer.text()).toBe('\u041f\u0440\u0438\u0432\u0435\u0442');
  await field.dispatchEvent('keydown', { key: '\u043d', code: 'KeyY', ctrlKey: true });
  expect(await writer.text()).toBe('@sales-lead, \u041f\u0440\u0438\u0432\u0435\u0442');
});

test('undo of the menu is the same one', async ({ writer }) => {
  const { page } = writer;
  const input = await page.context().newCDPSession(page);
  const choose = async (command: string) => {
    const press = { key: 'F13', commands: [command] };
    await input.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...press });
    await input.send('Input.dispatchKeyEvent', { type: 'keyUp', ...press });
  };
  await page.keyboard.type('It is April.');
  await page.evaluate(() => window.writing.insert(0, '@sales-lead, '));
  await choose('undo');
  expect(await writer.text()).toBe('It is April.');
  await choose('undo');
  expect(await writer.text()).toBe('');
  // The menu knows no redo: its own list is empty. The keys do.
  await page.keyboard.press('Control+y');
  expect(await writer.text()).toBe('It is April.');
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
  // The letters on the way to a word are no steps.
  expect(await writer.undo()).toBe('');
});

test('Ctrl and Enter sends, Enter alone makes a line', async ({ writer }) => {
  const { page } = writer;
  await page.keyboard.type('One');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Sent 0.')).toBeVisible();
  await page.keyboard.press('Control+Enter');
  await expect(page.getByText('Sent 1.')).toBeVisible();
  expect(await writer.text()).toBe('One  \n');
});

test('lines of running text stay under each other once they are drawn', async ({ writer }) => {
  const { page } = writer;
  await page.keyboard.type(
    'One\ntwo\n\nthree\n\n- four\nfive\n\n```\nsix\nseven\n```\n## eight\nnine',
  );
  const text = 'One  \ntwo\n\nthree\n\n- four\nfive\n\n```\nsix\nseven\n```\n## eight\nnine';
  expect(await writer.text()).toBe(text);
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Home');
  await page.keyboard.press('Backspace');
  expect(await writer.text()).toBe(text.replace('  \n', ''));
  expect(await writer.undo()).toBe(text);
});
