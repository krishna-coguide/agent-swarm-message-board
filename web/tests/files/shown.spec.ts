// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test as base } from '@playwright/test';
import { lengthOf } from '../../src/files/length';
import { addressOf, comesByItself, type Shown, sizeOf } from '../../src/files/shown';
import type { File } from '../../src/wire';

const SENTENCE = 'The payment page after the third try: nowhere that no money was taken.';
/** One white pixel. The page is told another size and keeps to that. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGP4DwABAQEAG7buVgAAAABJRU5ErkJggg==',
  'base64',
);

/** One pixel, white and then black, each for two seconds, without end. */
const GIF = Buffer.from(
  'R0lGODlhAQABAIAAAP///wAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQAyAAAACwAAAAAAQABAAACAkQBACH5BADIAAAALAAAAAABAAEAAAICTAEAOw==',
  'base64',
);

/** A few lines with nothing round them. */
const LINES: Record<string, Buffer> = {
  'black.png': Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAADwAAAAeCAYAAABwmH1PAAAAPUlEQVR42u3VAQ0AQAgDMcC/538dsJ6DhiVUSdLR3gXEpF0tDtxLptwuDAzsLZk0MDAwMDAwMDAwMLCkkD6XowMkvlVEKgAAAABJRU5ErkJggg==',
    'base64',
  ),
  'white.png': Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAADwAAAAeCAYAAABwmH1PAAAAQElEQVR42u3VAQ0AIAwDwRX/nosO2L2Dy5psRpJ+rG1/cJxth1sHzgtTThIXBgb2lkwaGBgYGBgYGBgYGFjSki5ZTAweJ0xyzAAAAABJRU5ErkJggg==',
    'base64',
  ),
};

const PICTURE: File['kind'] = { type: 'picture', width: 1960, height: 1040, moves: false };

function shown(name: string, more: Partial<File> = {}, sentence = ''): Shown {
  const file: File = { file: name, name, size: 245_760, kind: PICTURE, state: 'there', ...more };
  return { file, address: addressOf('atlas', file), sentence };
}

class Post {
  /** Which files were asked for, in turn. */
  readonly asked: string[] = [];
  /** Files that are not there, or not yet. */
  readonly missing = new Set<string>();
  /** Until then no picture comes. */
  ready: Promise<void> = Promise.resolve();

  constructor(readonly page: Page) {}

  async open(files: Shown[], later: Shown[] = files): Promise<void> {
    await this.page.route('**/s/atlas/files/*', async (route) => {
      const { pathname, search } = new URL(route.request().url());
      const name = pathname.split('/').at(-1) as string;
      this.asked.push(name + search);
      await this.ready;
      if (this.missing.has(name)) await route.fulfill({ status: 404 });
      else if (name.endsWith('.gif')) await route.fulfill({ body: GIF, contentType: 'image/gif' });
      else await route.fulfill({ body: LINES[name] ?? PNG, contentType: 'image/png' });
    });
    await this.page.addInitScript(
      ([first, second]) => {
        window.shown = first;
        // The board may bring the same anew.
        window.now = () => structuredClone(second);
      },
      [files, later] as const,
    );
    await this.page.goto('/files/');
  }
}

const test = base.extend<{ post: Post }>({
  post: async ({ page }, use) => use(new Post(page)),
});

test('black lines with nothing round them lie on white, and white ones on dark', async ({
  page,
  post,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await post.open([shown('black.png'), shown('white.png')]);
  const pictures = page.locator('figure img');
  await expect(pictures.nth(0)).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(pictures.nth(1)).toHaveCSS('background-color', 'rgb(29, 29, 32)');
  await expect(pictures.nth(0)).toHaveCSS('opacity', '1');
});

test('whoever was writing goes on there once the large picture is closed', async ({
  page,
  post,
}) => {
  await post.open([shown('checkout.png', {}, SENTENCE)]);
  await page.evaluate(() => document.body.append(document.createElement('textarea')));
  const words = page.getByRole('textbox');
  const large = page.getByRole('button', { name: 'Show large' }).last();
  await words.fill('I say');
  await words.press('ArrowLeft');
  await large.click();
  await page.keyboard.press('Escape');
  await page.keyboard.type('u');
  await expect(words).toHaveValue('I sauy');
  // By the keyboard she comes back to where she pressed.
  await large.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(large).toBeFocused();
});

test('nothing jumps when a picture comes, and it is asked for once', async ({ page, post }) => {
  let come = () => {};
  post.ready = new Promise((resolve) => (come = resolve));
  await post.open([shown('checkout.png', {}, SENTENCE)]);
  const figure = page.getByRole('figure');
  const picture = figure.locator('img');
  await expect(figure).toContainText(SENTENCE);
  const before = [await figure.boundingBox(), await picture.boundingBox()];
  expect(before[1]?.width).toBeCloseTo(320, 0);
  come();
  await expect(picture).toHaveJSProperty('naturalWidth', 1);
  expect([await figure.boundingBox(), await picture.boundingBox()]).toEqual(before);
  expect(post.asked).toEqual(['checkout.png']);
});

test('what only calls itself a picture is a row: not asked for, not drawn, not run', async ({
  page,
  post,
}) => {
  const other = { kind: { type: 'other' } } as const;
  await post.open([
    shown('shot.png', other, 'The page as it was.'),
    shown('page.png', { kind: { type: 'too_large' }, size: 3_250_585 }),
  ]);
  await expect(page.getByText('The page as it was.')).toBeVisible();
  await expect(page.getByText('too large to show here')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Save shot.png' })).toHaveAttribute(
    'download',
    'shot.png',
  );
  await expect(page.locator('img, object, iframe, embed')).toHaveCount(0);
  expect(post.asked).toEqual([]);
});

test('no hidden mark swaps the numbers of a name, and the file is saved under its own', async ({
  page,
  post,
}) => {
  const name = 'up \u2067100 - 1\u2069 coins.txt';
  await post.open([shown(name, { kind: { type: 'other' } })]);
  await expect(page.locator('b')).toHaveText('up 100 - 1 coins.txt');
  await expect(page.locator('a[download]')).toHaveAttribute('download', name);
});

test('a picture that went while the post was open leaves its sentence', async ({ page, post }) => {
  post.missing.add('checkout.png');
  await post.open(
    [shown('checkout.png', {}, SENTENCE)],
    [shown('checkout.png', { state: 'expired' }, SENTENCE)],
  );
  await expect(page.getByText('checkout.png, 240 KB, no longer kept')).toBeVisible();
  await expect(page.getByText(SENTENCE)).toBeVisible();
  await expect(page.getByRole('button')).toHaveCount(0);
});

test('a picture that is there and did not come can be tried again', async ({ page, post }) => {
  post.missing.add('checkout.png');
  await post.open([shown('checkout.png', {}, SENTENCE)]);
  await expect(page.getByRole('status')).toHaveText('This picture did not load.');
  expect(post.asked).toEqual(['checkout.png']);
  post.missing.clear();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('figure').locator('img')).toHaveJSProperty('naturalWidth', 1);
  await expect(page.getByRole('status')).toHaveCount(0);
  await expect(page.getByRole('figure').getByRole('button').first()).toBeFocused();
  expect(post.asked).toHaveLength(2);
});

test('of many pictures two stand large, and each has its sentence beside it', async ({
  page,
  post,
}) => {
  await post.open([
    shown('1.png', {}, 'The first.'),
    shown('expired.png', { state: 'expired' }, 'The one that is gone.'),
    shown('2.png'),
    shown('3.png', {}, 'The third.'),
    shown('4.png'),
    shown('5.png'),
    shown('6.png', {}, 'The sixth.'),
    shown('back.png', { state: 'taken_back' }),
    shown('7.png'),
  ]);
  for (const words of [
    'The first.',
    'The one that is gone.',
    'expired.png, 240 KB, no longer kept',
  ])
    await expect(page.getByText(words)).toBeVisible();
  const boxOf = async (name: string) => {
    const box = await page.locator(`img[src$="/${name}"]`).boundingBox();
    return box ?? expect(box, name).not.toBeNull();
  };
  const [third, fourth, fifth, sixth, seventh] = await Promise.all(
    ['3.png', '4.png', '5.png', '6.png', '7.png'].map(boxOf),
  );
  for (const small of [third, fourth, fifth, sixth, seventh]) expect(small?.height).toBe(76);
  // Without words they share a line, and all stand in the order of the author.
  expect(fourth?.y).toBe((third?.y ?? 0) + 100);
  expect(fifth?.y).toBe(fourth?.y);
  expect(sixth?.y).toBe((fourth?.y ?? 0) + 100);
  const back = await page.getByText('back.png, 240 KB, taken back').boundingBox();
  expect(back?.y).toBeGreaterThan(sixth?.y ?? 0);
  expect(seventh?.y).toBeGreaterThan(back?.y ?? 0);
  const words = await page.getByText('The third.').boundingBox();
  expect(words?.x).toBe((third?.x ?? 0) + (third?.width ?? 0) + 16);
  // Said once: the picture beside its words has no others.
  await expect(page.getByRole('img', { name: 'The third.' })).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Show large', description: 'The third.' }),
  ).toHaveCount(1);
  await expect(page.getByRole('img', { name: '4.png', exact: true })).toBeVisible();
});

test('where a small one leaves no room for words beside it they stand below', async ({
  page,
  post,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const wide: File['kind'] = { type: 'picture', width: 1900, height: 760, moves: false };
  await post.open([
    shown('1.png'),
    shown('2.png'),
    shown('3.png', { kind: wide }, 'The third.'),
    shown('4.png', {}, 'The fourth.'),
  ]);
  const picture = await page.locator('img[src$="/3.png"]').boundingBox();
  const words = await page.getByText('The third.').boundingBox();
  expect(words?.x).toBe(picture?.x);
  expect(words?.y).toBeGreaterThan((picture?.y ?? 0) + 76);
  const next = await page.locator('img[src$="/4.png"]').boundingBox();
  const beside = await page.getByText('The fourth.').boundingBox();
  expect(beside?.x).toBe((next?.x ?? 0) + (next?.width ?? 0) + 16);
});

test('large: a long sentence leaves half of the room to its picture', async ({ page, post }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await post.open([shown('checkout.png', {}, SENTENCE.repeat(40))]);
  await page.getByRole('button', { name: 'Show large' }).first().click();
  const picture = page.getByRole('dialog').locator('img');
  await expect.poll(async () => (await picture.boundingBox())?.height).toBeGreaterThan(200);
});

test('large: the arrows lead to the others, Escape leads back, nothing is asked for twice', async ({
  page,
  post,
}) => {
  await post.open([shown('1.png', {}, 'The first.'), shown('2.png', {}, 'The second.')]);
  await expect.poll(() => post.asked.toSorted()).toEqual(['1.png', '2.png']);
  const second = page.getByRole('figure').filter({ hasText: 'The second.' });
  const button = second.getByRole('button').first();
  await button.press('Enter');
  const large = page.getByRole('dialog', { name: 'The second.' });
  await expect(large).toContainText('tern-lead');
  await expect(large.getByRole('button', { name: 'Close' })).toBeFocused();
  await expect(large.getByRole('link', { name: 'Save 2.png' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(large).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('dialog', { name: 'The first.' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(button).toBeFocused();

  await button.click();
  await large.click({ position: { x: 300, y: 500 } });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(post.asked).toHaveLength(2);
});

test('a moving picture lies still, runs once when it is pressed, and begins anew each time', async ({
  page,
  post,
}) => {
  await page.clock.install();
  const kind = { ...PICTURE, moves: true };
  await post.open([shown('pay.gif', { kind }, 'One press on Pay.')]);
  const running = page.getByRole('figure').locator('img');
  await expect(page.getByText('4 s')).toBeVisible();
  await expect(running).toHaveCount(0);

  await page.getByRole('button', { name: 'Play' }).click();
  await expect(running).toHaveJSProperty('complete', true);
  await expect(page.getByRole('button', { name: 'Stop' })).toBeFocused();
  await page.clock.runFor(3_900);
  await expect(running).toHaveCount(1);
  await page.clock.runFor(200);
  await expect(running).toHaveCount(0);

  await page.getByRole('button', { name: 'Play' }).click();
  await expect(running).toHaveAttribute('src', '/s/atlas/files/pay.gif?2');
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(running).toHaveCount(0);
});

test("a moving picture called 'constructor' runs as any other", async ({ page, post }) => {
  const kind = { ...PICTURE, moves: true };
  await post.open([shown('constructor', { kind, file: 'pay.gif' }, 'One press on Pay.')]);
  await expect(page.getByText('4 s')).toBeVisible();
  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByRole('button', { name: 'Stop' })).toBeFocused();
});

test('a moving picture that is pressed before its length is known ends too', async ({
  page,
  post,
}) => {
  let come = () => {};
  post.ready = new Promise((resolve) => (come = resolve));
  await page.clock.install();
  await post.open([
    shown('pay.gif', { kind: { ...PICTURE, moves: true } }, 'One press on Pay.'),
    shown('after.png', {}, 'What stood there afterwards.'),
  ]);
  await page.getByRole('button', { name: 'Play' }).click();
  come();
  await expect(page.getByText('4 s')).toBeVisible();
  await expect(page.locator('img[src$="pay.gif"]')).toHaveJSProperty('complete', true);
  await page.clock.runFor(4_100);
  await expect(page.getByRole('button', { name: 'Stop' })).toHaveCount(0);

  // Large, Play goes when the arrow leads on, and the keys still work.
  await page.getByRole('button', { name: 'Show large' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Play' }).click();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('dialog', { name: 'What stood there' })).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('dialog', { name: 'One press on Pay.' })).toBeVisible();
});

test('how long a moving picture runs is added up from its frames', () => {
  const view = (bytes: Buffer) => new DataView(Uint8Array.from(bytes).buffer);
  expect(lengthOf(view(GIF))).toBe(4000);
  // Browsers show a frame of no time for a tenth of a second.
  const hasty = Buffer.from(GIF.toString('hex').replaceAll('0400c800', '04000000'), 'hex');
  expect(lengthOf(view(hasty))).toBe(200);
  expect(lengthOf(view(PNG))).toBeNull();
  expect(lengthOf(view(GIF.subarray(0, 20)))).toBeNull();
});

test('what is too much for one post waits for a press', async ({ page, post }) => {
  const large = { kind: { ...PICTURE, width: 10_000, height: 5_000 } };
  const files = ['1.png', '2.png', '3.png', '4.png'].map((name) =>
    shown(name, large, `At ${name}`),
  );
  const all = files.map(({ file }) => file);
  const waiting = files.map((one) => ({ ...one, waits: !comesByItself(all, one.file) }));
  await post.open(waiting);
  await expect(page.getByText('At 4.png')).toBeVisible();
  await expect.poll(() => post.asked.toSorted()).toEqual(['1.png', '2.png', '3.png']);
  await page.getByRole('button', { name: 'Show picture' }).click();
  await expect.poll(() => post.asked.length).toBe(4);
  await expect(page.getByRole('button', { name: 'Show picture' })).toHaveCount(0);
});

test('a file is taken back only on purpose, and the page says what the server has said', async ({
  page,
  post,
}) => {
  const pictures = ['a', 'b', 'c', 'd'].map((name) =>
    shown(`${name}.png`, {}, `What ${name} shows.`),
  );
  await page.addInitScript(() => {
    window.takeBack = () => new Promise((resolve) => (window.answer = resolve));
  });
  const [a, b, c, d] = pictures as [Shown, Shown, Shown, Shown];
  await post.open(pictures, [a, b, { ...c, file: { ...c.file, state: 'taken_back' } }, d]);
  await page.getByRole('button', { name: 'Show large', description: 'What c shows.' }).click();
  const large = page.getByRole('dialog');
  const offer = large.getByRole('button', { name: 'Take back c.png' });
  await offer.focus();
  await page.keyboard.press('Enter');
  // A button that has just come takes no press yet.
  await large.getByRole('button', { name: 'Keep' }).click({ trial: true });
  await page.keyboard.press('Enter');
  await expect(offer).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(offer).toBeFocused();
  expect(await page.evaluate(() => window.answer)).toBeUndefined();

  await offer.click();
  await large.getByRole('button', { name: 'Take back', exact: true }).click();
  await expect(large.getByText('Not confirmed yet: others may still see it.')).toBeVisible();
  await expect(page.getByText('taken back')).toHaveCount(0);

  await page.evaluate(() => window.answer?.('refused'));
  await expect(large).toHaveCount(0);
  await expect(page.getByText('c.png, 240 KB, taken back')).toBeVisible();
  const lines = page.locator(':focus');
  await expect(lines).toContainText('platform still has it: it could not be deleted.');
  await expect(lines).toContainText('Whoever in platform has the link can still open it.');
  // Nothing small grows because another one has gone.
  const small = await page.locator('img[src$="/d.png"]').boundingBox();
  expect(small?.height).toBe(76);

  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText('Not confirmed yet')).toBeVisible();
  await expect(large).toHaveCount(0);
  await page.evaluate(() => window.answer?.('gone'));
  await expect(lines).toHaveText(
    /^platform\s+no longer has it\. Whoever has saved it still has it\./,
  );
});

test('a size is said as people say it', () => {
  const sizes = [0, 812, 1024, 245_760, 1_048_000, 3_250_585, 10_485_760, 26_214_400];
  const said = ['0 B', '812 B', '1 KB', '240 KB', '1023 KB', '3.1 MB', '10 MB', '25 MB'];
  expect(sizes.map(sizeOf)).toEqual(said);
});
