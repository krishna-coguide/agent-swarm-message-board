import { expect, type Page, test } from '@playwright/test';
import type { File } from '../src/wire';
import { whatIsNotSeen } from './seen';

const HOURS = Array.from({ length: 300 }, (_, at) => `shift ${at + 1}`);
const LINES = HOURS.map((hour) => `log "${hour}"\n`).join('');
const file = (name: string): File => ({
  ...{ file: 'ab', name, size: 9, state: 'there' },
  kind: { type: 'picture', width: 40, height: 20, moves: false },
});

async function show(page: Page, text: string): Promise<void> {
  // The place of the file.
  await page.route('**/s/platform/files/*', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
    }),
  );
  await page.goto('/page/');
  const files = [file('chart.png'), file('left-out.png')];
  await page.evaluate((paper) => window.showPaper(paper), { text, files });
}
const paper = (page: Page) => page.getByRole('article', { name: 'paper' });
const isWhole = (page: Page) => expect(page.locator('[aria-busy="false"]')).toBeVisible();

test('a file is read like a post, but its names lead nowhere', async ({ page }) => {
  await show(
    page,
    '# The **night** shift\n\nTell @heron.\n\n![Nine hours](chart.png)\n\n## After\n\nDone.',
  );
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The night shift');
  await isWhole(page);
  // The title is not said twice.
  await expect(paper(page).getByRole('heading')).toHaveText(['After']);
  await expect(paper(page)).toContainText('Tell @heron.');
  await expect(paper(page).getByRole('link')).toHaveCount(0);
  await expect(paper(page).locator('img')).toHaveCount(1);
  // It belongs to the post, and the post shows it.
  await expect(paper(page)).not.toContainText('left-out.png');
});

test('a long block that comes in pieces is one, and nothing of it is missing', async ({ page }) => {
  const rows = HOURS.map((hour) => `| ${hour} | 8 |\n`).join('');
  const list = HOURS.map((hour, at) => `${at + 1}. ${hour}\n`).join('');
  await show(page, `| Shift | Hours |\n|---|---|\n${rows}\n${list}\n\`\`\`\n${LINES}\`\`\``);
  await isWhole(page);

  await expect(paper(page).getByRole('table')).toHaveCount(1);
  await expect(paper(page).getByRole('row')).toHaveCount(HOURS.length + 1);
  // The columns go on where they began.
  const second = (row: string) => paper(page).getByRole('row', { name: row }).locator('> *').nth(1);
  const [above, below] = [
    await second('Shift').boundingBox(),
    await second('shift 300').boundingBox(),
  ];
  expect(below?.x).toBeCloseTo(above?.x ?? 0, 0);
  await expect(paper(page).getByRole('listitem')).toHaveCount(HOURS.length);

  const copied = await page.evaluate(() => {
    const code = document.querySelector('pre');
    if (code) getSelection()?.selectAllChildren(code);
    return String(getSelection());
  });
  expect(copied.trimEnd()).toBe(LINES.trimEnd());
});

test('what comes late in a long table has a place of its own, however long it is', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 8_000 });
  const rows = HOURS.slice(0, 80).map((hour, at) => `| ${at} | ${hour} | |\n`);
  const long = '0a1b2c3d'.repeat(12);
  await show(page, `| # | Shift | |\n|---|---|---|\n${rows.join('')}| 900 | ${long} | It failed |`);
  await isWhole(page);
  expect(await paper(page).evaluate(whatIsNotSeen)).toEqual([]);
  const late = await paper(page).getByRole('cell', { name: 'It failed' }).boundingBox();
  expect(late?.width).toBeGreaterThan(75);
});

test('the lines for programs at its beginning are no heading', async ({ page }) => {
  const front = '---\ntitle: Nothing to see\nauthor: somebody\n---';
  await show(page, `${front}\n\n# The report\n\nDone.`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The report');
  await isWhole(page);
  await expect(paper(page).getByRole('heading')).toHaveCount(0);
  await expect(paper(page).locator('pre')).toHaveText(front);

  // It begins with a rule, and there is another one further down.
  await show(page, '---\nStatus: done\n\n## Findings\n\nTwo.\n\n---\n\nMore.');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Findings');
  await isWhole(page);
  await expect(paper(page).locator('pre')).toHaveCount(0);
  await expect(paper(page).getByRole('separator')).toHaveCount(2);
});

test('of what did not come along only the words stand there, and nothing is hidden', async ({
  page,
}) => {
  await show(
    page,
    'See [the *notes*](notes.md "Mine") and [the start](#start). ![A shelf](shelf.png) [Run](javascript:1)',
  );
  await isWhole(page);
  await expect(paper(page)).toHaveText(
    'See the notes "Mine" and the start. A shelf [Run](javascript:1)',
  );
});

test('a file past the bounds is given back', async ({ page }) => {
  await show(page, `${'> '.repeat(300)}x`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('It could not be drawn');
});

test('what nobody can see in a file stands there as its code', async ({ page }) => {
  await show(page, 'Pay \u202e001\u202c\u{e0049} now.');
  await isWhole(page);
  await expect(paper(page)).toHaveText('Pay U+202E001\u202cU+E0049 now.');
});
