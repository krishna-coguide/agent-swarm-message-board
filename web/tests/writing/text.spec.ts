// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from './writer';

const HOURS = 'hours.png';
const TABLE = 'october.csv';
const PICTURE = '![25 hours, \\[sic\\]](<hours.png>)';

test('a picture between her lines: undo and redo bring back every letter', async ({ writer }) => {
  const { page } = writer;
  await page.clock.install();
  const states = [''];
  const isStep = async (text: string) => {
    expect(await writer.text()).toBe(text);
    states.push(text);
    await page.clock.runFor(2000);
  };
  await page.keyboard.type('One hour comes twice.');
  await isStep('One hour comes twice.');
  await page.keyboard.press('Home');
  for (let letter = 0; letter < 6; letter += 1) await page.keyboard.press('ArrowRight');
  // The caret is inside a word, and no word is cut in two.
  await page.evaluate((file) => window.writing.enclose(file), HOURS);
  await isStep('One hour\n\n![](<hours.png>)\n\n comes twice.');
  await expect(page.getByRole('textbox', { name: 'What hours.png shows' })).toBeFocused();
  await page.keyboard.type('25 hours, [sic]');
  await isStep(`One hour\n\n${PICTURE}\n\n comes twice.`);
  await page.keyboard.press('Enter');
  await page.keyboard.press('End');
  await page.keyboard.type(' Why?');
  await isStep(`One hour\n\n${PICTURE}\n\n comes twice. Why?`);
  await page.getByRole('button', { name: 'Take out hours.png' }).click();
  // Nothing that she has written goes with it.
  await isStep('One hour\n\n25 hours, [sic]\n\n comes twice. Why?');

  for (const text of states.toReversed().slice(1)) expect(await writer.undo()).toBe(text);
  for (const text of states.slice(1)) {
    await page.keyboard.press('Control+Shift+Z');
    expect(await writer.text()).toBe(text);
  }
});

test('all of it can be marked, cut and put back, and the file is a file again', async ({
  writer,
}) => {
  const { page } = writer;
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.keyboard.type('Look:');
  await page.evaluate((file) => window.writing.enclose(file), TABLE);
  await page.keyboard.type('And?');
  const whole = 'Look:\n\n[october.csv](<october.csv>)\n\nAnd?';
  expect(await writer.text()).toBe(whole);
  await page.keyboard.press('Control+a');
  await expect(page.getByRole('group')).toHaveClass(/marked/);
  await page.keyboard.press('Control+x');
  expect(await writer.text()).toBe('');
  await expect(page.getByRole('group')).toHaveCount(0);
  await page.keyboard.type('See. ');
  await page.keyboard.press('Control+v');
  expect(await writer.text()).toBe(`See. ${whole}`);
  await expect(page.getByRole('group')).toHaveCount(1);

  // Only the file, from the end of what stands above it.
  await page.getByRole('textbox', { name: 'Text', exact: true }).press('End');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Control+x');
  expect(await writer.text()).toBe('See. Look:\n\nAnd?');
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Control+v');
  expect(await writer.text()).toBe('See. Look:\n\nAnd?\n\n[october.csv](<october.csv>)');
  await expect(page.getByRole('group')).toHaveCount(1);
});

test('a caret that moves on takes nothing with it', async ({ writer }) => {
  const { page } = writer;
  await page.keyboard.type('Look:');
  await page.evaluate((file) => window.writing.enclose(file), TABLE);
  await page.keyboard.type('And?');
  const line = '[october.csv](<october.csv>)';
  const places = {
    'Control+End': `Look:\n\n${line}\n\nAnd?x`,
    'Control+Home': `xLook:\n\n${line}\n\nAnd?`,
    'Control+ArrowLeft': `xLook:\n\n${line}\n\nAnd?`,
    'Control+ArrowRight': `Look:\n\n${line}\n\nAnd?x`,
    Home: `xLook:\n\n${line}\n\nAnd?`,
    PageDown: `Look:\n\n${line}\n\nAnd?x`,
  };
  for (const [key, text] of Object.entries(places)) {
    await page.keyboard.press('Control+a');
    await page.keyboard.press(key);
    await page.keyboard.type('x');
    expect.soft(await writer.text(), key).toBe(text);
    await page.keyboard.press('Backspace');
  }
  // As a key that only a Mac has, or a menu.
  await page.keyboard.press('Control+a');
  await page.evaluate(() => {
    const field = document.activeElement as HTMLTextAreaElement;
    field.setSelectionRange(1, 1);
  });
  await page.keyboard.type('x');
  expect(await writer.text()).toBe(`Look:\n\n${line}\n\nAxnd?`);
});

test('the arrows go on into the next field, and Backspace takes out the file above', async ({
  writer,
}) => {
  const { page } = writer;
  const below = page.getByRole('textbox', { name: 'Text below october.csv' });
  await page.keyboard.type('one two three');
  await page.evaluate((file) => window.writing.enclose(file), TABLE);
  await expect(below).toBeFocused();
  await page.keyboard.type('one two three');
  await page.keyboard.press('Home');
  for (let letter = 0; letter < 4; letter += 1) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.type('or ');
  expect(await writer.text()).toMatch(/^one or two three\n/);
  await page.keyboard.press('ArrowDown');
  await expect(below).toBeFocused();
  await page.keyboard.press('Home');
  await page.keyboard.press('Backspace');
  expect(await writer.text()).toBe('one or two three\n\none two three');
  await page.keyboard.type('And ');
  expect(await writer.text()).toBe('one or two threeAnd \n\none two three');
});

test('the mouse marks across a file, and what is typed takes its place', async ({ writer }) => {
  const { page } = writer;
  await page.keyboard.type('Look here:');
  await page.evaluate((file) => window.writing.enclose(file), HOURS);
  await page.keyboard.press('Enter');
  await page.keyboard.type('And there.');
  const lines = page.locator('.copy > div');
  const [first, last] = [await lines.first().boundingBox(), await lines.last().boundingBox()];
  await page.mouse.move((first?.x ?? 0) - 2, (first?.y ?? 0) + 10);
  await page.mouse.move((first?.x ?? 0) + 1, (first?.y ?? 0) + 10);
  await page.mouse.down();
  await page.mouse.move((last?.x ?? 0) + 60, (last?.y ?? 0) + 5, { steps: 8 });
  await page.mouse.move((last?.x ?? 0) + 500, (last?.y ?? 0) + 5, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole('figure')).toHaveClass(/marked/);
  await page.keyboard.type('No.');
  expect(await writer.text()).toBe('No.');
  expect(await writer.undo()).toMatch(/^Look here:\n\n!\[\]/);
});

test('with Shift a press marks from the caret, across a file and back again', async ({
  writer,
}) => {
  const { page } = writer;
  await page.keyboard.type('Look here:');
  await page.evaluate((file) => window.writing.enclose(file), HOURS);
  await page.keyboard.press('Enter');
  await page.keyboard.type('And there.');
  const lines = page.locator('.copy > div');
  const press = { modifiers: ['Shift' as const], force: true };
  await lines.first().click({ ...press, position: { x: 1, y: 10 } });
  await expect(page.getByRole('figure')).toHaveClass(/marked/);
  await lines.last().click({ ...press, position: { x: 1, y: 10 } });
  await expect(page.getByRole('figure')).not.toHaveClass(/marked/);
  await page.keyboard.type('No.');
  expect(await writer.text()).toMatch(/^Look here:\n\n!\[\].*\n\nNo\.$/);
  await lines.first().click({ ...press, position: { x: 1, y: 10 } });
  await page.keyboard.type('Yes.');
  expect(await writer.text()).toBe('Yes.');
});

test('the mouse takes out one file after the other, also with the caret in an empty line', async ({
  writer,
}) => {
  const { page } = writer;
  for (const files of [[TABLE], [HOURS, 'plan.pdf', TABLE]]) {
    for (const file of files) await page.evaluate((file) => window.writing.enclose(file), file);
    await page.keyboard.press('ArrowDown');
    for (const file of files) {
      // As long as a hand presses.
      await page.getByRole('button', { name: `Take out ${file}` }).click({ delay: 100 });
      await expect(page.getByRole('button', { name: `Take out ${file}` })).toHaveCount(0);
    }
    expect((await writer.text()).trim()).toBe('');
  }
});
