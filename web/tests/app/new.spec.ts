// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import type { Server } from '../board/server';
import { T, test, waitOnce } from '../board/swarms';
import { later } from '../press';

// New post while no swarm is open, at its own address.

const title = (page: Page) => page.getByRole('textbox', { name: 'Title' });
const text = (page: Page) => page.getByRole('textbox', { name: 'Text' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const opened = (page: Page) =>
  page.getByRole('region', { name: 'Open post' }).getByRole('heading', { level: 1 });
const posts = ({ calls }: Server) => calls.filter(({ type }) => type === 'post');
const go = (page: Page, address: string) =>
  page.evaluate((address) => void navigation.navigate(address), address);
const letIn = (page: Page) => expect(button(page, 'Topic')).toBeVisible();

async function write(page: Page, words: string): Promise<void> {
  await title(page).fill(words);
  await text(page).fill(`${words}.`);
}
async function choose(page: Page, topic: string, swarm: string): Promise<void> {
  await button(page, 'Topic').click();
  await page.keyboard.type(topic);
  await button(page, `${topic} in ${swarm}`).click();
}

test.beforeEach(async ({ page, swarms: { platform, support } }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  platform.store('heron', null, 'Refunds fail', ['refunds'], T + 1);
  support.store('moss', null, 'Promises', ['promises'], T + 2);
});

test('from the post of one swarm into the topic of the other: it is stored once, and shown there', async ({
  page,
  swarms: { platform, support },
}) => {
  await page.goto('/?in=platform&item=1');
  await expect(opened(page)).toHaveText('Refunds fail');
  await page.getByRole('link', { name: 'New post' }).click();
  await expect(page).toHaveURL('/new?in=platform&item=1');
  await write(page, 'I call them');
  await expect(button(page, 'Post')).toBeDisabled();
  // It asks where, and sends nothing.
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(page.getByRole('combobox', { name: 'Topic' })).toBeFocused();
  await page.keyboard.type('promises');
  await button(page, 'promises in support').click();
  await button(page, 'Post to support').click();
  await expect(page.getByText('Everyone in support can read it now.')).toBeVisible();
  expect(posts(support)).toMatchObject([{ title: 'I call them', topics: ['promises'] }]);
  expect(posts(platform)).toEqual([]);
  // The next one, at the same address.
  await page.keyboard.press('c');
  await expect(title(page)).toHaveValue('');
  await button(page, 'Close').click();
  await expect(page).toHaveURL('/?in=platform&item=1');
});

for (const [where, address, came] of [
  ['the feed of all', '/', ['Feed']],
  ['a topic of support', '/s/support/topic/promises', ['promises', 'support']],
] as const)
  test(`New post from ${where}: no row in the side is lit, and back there it is again`, async ({
    page,
    swarms: { support },
  }) => {
    support.speaking = ['heron'];
    await page.goto(address);
    const lit = page.getByRole('navigation', { name: 'Lists' }).locator('[aria-current]');
    await expect(lit).toContainText([...came]);
    await page.getByRole('link', { name: 'New post' }).first().click();
    await write(page, 'I call them');
    for (const width of [1440, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(lit).toHaveCount(0);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await button(page, 'Close').click();
    await expect(lit).toContainText([...came]);
  });

test('loaded anew she goes on where she was, and Close is the way she came, however often she began', async ({
  page,
}) => {
  await page.goto('/?in=platform&item=1');
  await expect(opened(page)).toHaveText('Refunds fail');
  await go(page, '/new');
  await write(page, 'I call them');
  await page.reload();
  await letIn(page);
  await expect(title(page)).toHaveValue('I call them');
  await button(page, 'Close').focus();
  await page.keyboard.press('c');
  await expect(title(page)).toHaveValue('I call them');
  await button(page, 'Close').click();
  await expect(page).toHaveURL('/?in=platform&item=1');
  await expect(opened(page)).toHaveText('Refunds fail');
  // The keyboard's place went with the button.
  await expect(page.getByRole('heading', { level: 1, name: 'Feed' })).toBeFocused();
});

test('the other draft comes at its own address, and from there she comes back to all swarms', async ({
  page,
}) => {
  await page.goto('/s/support/new');
  await write(page, 'Hers');
  await go(page, '/');
  await expect(opened(page)).toBeVisible();
  await go(page, '/new');
  await write(page, 'I call them');
  await choose(page, 'promises', 'support');
  await expect(page.getByText('You have another draft in support.')).toBeVisible();
  await button(page, 'Post to support').click();
  await button(page, 'Back to the feed').click();
  await expect(page).toHaveURL('/');
  await go(page, '/new');
  await expect(page).toHaveURL('/s/support/new');
  await expect(title(page)).toHaveValue('Hers');
  await button(page, 'Close').click();
  await expect(page).toHaveURL('/');
  await go(page, '/new');
  await expect(page).toHaveURL('/new');
  await expect(title(page)).toHaveValue('');
});

test('support has no room yet: its list leads back to her post, and so does the address', async ({
  page,
  swarms: { support },
}) => {
  await page.goto('/new');
  await write(page, 'I call them');
  await choose(page, 'promises', 'support');
  support.takesNothing = { code: 'over_limit', limit: 'swarm_items', seconds: 500 };
  await button(page, 'Post to support').click();
  await expect(button(page, 'Take back')).toBeVisible();
  await go(page, '/s/support/');
  await page.locator('section.list').getByRole('link', { name: 'I call them' }).click();
  await expect(page).toHaveURL(/^http:\/\/[^/]+\/new\?sent=/);
  await expect(button(page, 'Take back')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Not posted yet. support was very busy.')).toBeVisible();
  await expect(title(page)).toHaveValue('I call them');
  await button(page, 'Close').click();
  await expect(page).toHaveURL('/s/support/');
});

test('another tab has signed moss in to support: New post goes out there as moss', async ({
  page,
  swarms: { support },
  context,
}) => {
  await page.goto('/');
  await expect(opened(page)).toHaveText('Promises');
  support.name = 'moss';
  const other = await context.newPage();
  await other.goto('/index.html');
  await other.evaluate(() => localStorage.setItem('name/support', 'moss'));
  await expect.poll(() => page.evaluate(() => localStorage.getItem('name/support'))).toBe('moss');
  await page.getByRole('link', { name: 'New post' }).click();
  await write(page, 'I call them');
  await choose(page, 'promises', 'support');
  await button(page, 'Post to support').click();
  await expect.poll(() => support.items.at(-1)?.author).toBe('moss');
  expect(posts(support)).toMatchObject([{ title: 'I call them' }]);
});

for (const [where, address] of [
  ['a new post', '/new'],
  ['a reply', '/?in=platform&item=1'],
] as const)
  test(`she writes ${where}, and a swarm comes in where she may have lost her password: nobody asks now`, async ({
    page,
    swarms: { support },
  }) => {
    await page.addInitScript(() => localStorage.setItem('of/support/dana/unsaved', ''));
    const { promise, resolve } = Promise.withResolvers<boolean>();
    support.onHello = () => promise;
    await page.goto(address);
    const field = where === 'a reply' ? page.getByRole('textbox', { name: /^Reply/ }) : text(page);
    await field.fill('I call');
    resolve(true);
    await expect.poll(() => support.visitors).toBe(1);
    await expect.poll(() => support.calls.length).toBeGreaterThan(0);
    await page.keyboard.type(' them');
    await expect(field).toHaveValue('I call them');
    await go(page, '/inbox');
    await go(page, '/');
    await expect(page.getByText('Did you save your password?')).toBeVisible();
  });

// One pixel.
const PHOTO = {
  name: 'photo.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  ),
};
const photo = (page: Page, name = 'photo.png') => page.getByRole('figure', { name });
const newPost = (page: Page) => page.getByRole('link', { name: 'New post' }).first();
const kept = (page: Page) => page.evaluate(() => JSON.stringify({ ...localStorage }));

/** She chooses a photo, and the page is not done with it before `read`. As in drafts.spec, but here the
 * page's clock stands still. */
async function choosePhoto(
  page: Page,
  choose = () => page.locator('input[type=file]').setInputFiles(PHOTO),
) {
  const gate = await page.evaluateHandle(() => {
    const look = window.createImageBitmap;
    const [begun, asked, done] = [1, 2, 3].map(() => Promise.withResolvers<null>()) as [
      PromiseWithResolvers<null>,
      PromiseWithResolvers<null>,
      PromiseWithResolvers<null>,
    ];
    window.createImageBitmap = async (file: ImageBitmapSource) => {
      begun.resolve(null);
      await asked.promise;
      return look(file).finally(() => done.resolve(null));
    };
    const read = () => {
      asked.resolve(null);
      return done.promise;
    };
    return { begun: begun.promise, read };
  });
  await choose();
  // Without a swarm no word on the page says it.
  await gate.evaluate(({ begun }) => begun);
  const read = async () => {
    await gate.evaluate(({ read }) => read());
    // Whatever comes of it is written by then.
    await page.clock.runFor(1_000);
  };
  return { read };
}

test('a photo alone in New post, left while it is still being read: it stands there, and goes where she says', async ({
  page,
  swarms: { platform, support },
}) => {
  await page.goto('/?in=platform&item=1');
  await newPost(page).click();
  await expect(title(page)).toBeVisible();
  const { read } = await choosePhoto(page);
  await button(page, 'Close').click();
  await expect(title(page)).toHaveCount(0);
  await read();
  await newPost(page).click();
  await expect(photo(page)).toBeVisible();
  await title(page).fill('The wall');
  await button(page, 'Topic').click();
  await page.keyboard.type('promises');
  await button(page, 'promises in support').click();
  await later(page);
  await button(page, 'Post to support').click();
  await expect.poll(() => support.items.at(-1)?.body).toBe('![](<photo.png>)');
  expect(support.calls.filter(({ type }) => type === 'post')).toMatchObject([
    { title: 'The wall', files: [{ name: 'photo.png' }] },
  ]);
  expect(platform.files.size).toBe(0);
});

test('a photo that is ready while she says where it goes leaves the caret there', async ({
  page,
}) => {
  await page.goto('/?in=platform&item=1');
  await newPost(page).click();
  await title(page).fill('What customers see');
  const { read } = await choosePhoto(page);
  await button(page, 'Topic').click();
  await page.keyboard.type('releas');
  await read();
  await expect(photo(page)).toBeVisible();
  await page.keyboard.type('enotes');
  await expect(page.getByRole('combobox', { name: 'Topic' })).toHaveValue('releasenotes');
  await expect(photo(page).getByRole('textbox')).toHaveValue('');
});

/** Where she writes, or over the page if she writes nowhere. */
const give = (page: Page, way: 'paste' | 'drop') =>
  page.evaluate(
    ({ name, type, base64, way }) => {
      const bytes = Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));
      const files = new DataTransfer();
      files.items.add(new File([bytes], name, { type }));
      const how = { bubbles: true, cancelable: true };
      if (way === 'paste') {
        const paste = new ClipboardEvent('paste', { clipboardData: files, ...how });
        (document.activeElement ?? document.body).dispatchEvent(paste);
      } else {
        const drop = new DragEvent('drop', { dataTransfer: files, ...how });
        document.querySelector('[data-drop]')?.dispatchEvent(drop);
      }
    },
    { name: PHOTO.name, type: PHOTO.mimeType, base64: PHOTO.buffer.toString('base64'), way },
  );

for (const [way, add] of [
  ['the button', (page) => page.locator('input[type=file]').setInputFiles(PHOTO)],
  ['paste', (page) => give(page, 'paste')],
  ['drop', (page) => give(page, 'drop')],
] as [string, (page: Page) => Promise<void>][])
  test(`she reads her post before it has a swarm: a photo by ${way} leads back into it, and goes with it`, async ({
    page,
    swarms: { platform, support },
  }) => {
    await page.goto('/?in=platform&item=1');
    await newPost(page).click();
    await write(page, 'The wall');
    await button(page, 'Read it').click();
    await expect(text(page)).toBeHidden();
    await add(page);
    await expect(photo(page)).toBeVisible();
    await expect(text(page).first()).toBeVisible();
    await choose(page, 'promises', 'support');
    await later(page);
    await button(page, 'Post to support').click();
    await expect.poll(() => support.items.at(-1)?.body).toBe('The wall.\n\n![](<photo.png>)');
    expect(platform.files.size).toBe(0);
  });

for (const takesFiles of [true, false])
  test(`she pastes a photo before anybody has let her in, and the server takes ${takesFiles ? 'it' : 'none'}`, async ({
    page,
    swarms: { platform, support },
  }) => {
    const { promise, resolve } = Promise.withResolvers<boolean>();
    for (const server of [platform, support]) {
      server.onHello = () => promise;
      server.takesFiles = takesFiles;
    }
    const refused = page.getByText('This server takes no files.');
    await page.goto('/new');
    await write(page, 'The wall');
    await give(page, 'paste');
    await expect(photo(page)).toBeVisible();
    await expect(refused).toHaveCount(0);
    resolve(true);
    if (!takesFiles) {
      await expect(refused).toBeVisible();
      await page.getByRole('button', { name: 'Take out photo.png' }).click();
      await expect(refused).toHaveCount(0);
    }
    await choose(page, 'promises', 'support');
    await later(page);
    await button(page, 'Post to support').click();
    const body = takesFiles ? 'The wall.\n\n![](<photo.png>)' : 'The wall.';
    await expect.poll(() => support.items.at(-1)?.body.trim()).toBe(body);
    expect(platform.files.size).toBe(0);
  });

test('a photo she pastes while she says where the post goes is in it once, and her letters stay', async ({
  page,
  swarms: { support },
}) => {
  await page.goto('/?in=platform&item=1');
  await newPost(page).click();
  await write(page, 'The wall');
  await button(page, 'Topic').click();
  await page.keyboard.type('prom');
  await give(page, 'paste');
  await expect(photo(page)).toHaveCount(1);
  await expect(page.getByRole('group', { name: 'Where?' })).toBeVisible();
  await page.keyboard.type('ises');
  await expect(page.getByRole('combobox', { name: 'Topic' })).toHaveValue('promises');
  await button(page, 'promises in support').click();
  await later(page);
  await button(page, 'Post to support').click();
  await expect.poll(() => support.items.at(-1)?.body).toBe('The wall.\n\n![](<photo.png>)');
});

test('one of her swarms is empty: a photo for its first line is still in New post when she comes back to it', async ({
  page,
  swarms: { platform, support },
}) => {
  support.items.length = 0;
  await page.goto('/s/support/');
  const room = page.getByRole('region', { name: 'First morning' });
  await room.getByRole('textbox').first().pressSequentially('Good morning');
  const { read } = await choosePhoto(page, () => give(page, 'paste'));
  await expect(page).toHaveURL('/s/support/new');
  await page.goBack();
  await expect(page).toHaveURL('/s/support/');
  // There it could go without the photo.
  await expect(room).toHaveCount(0);
  await read();
  await page.goForward();
  await expect(photo(page)).toBeVisible();
  await expect(title(page)).toHaveValue('Good morning');
  expect([...posts(platform), ...posts(support)]).toEqual([]);
  expect(platform.files.size).toBe(0);
});

/** She chooses two photos, one after the other, and each is read only once `read` says so. */
async function chooseTwo(page: Page) {
  const gates = await page.evaluateHandle(() => {
    const look = window.createImageBitmap;
    const gate = () => ({
      asked: Promise.withResolvers<null>(),
      done: Promise.withResolvers<null>(),
    });
    const gates = new Map([
      ['one.png', gate()],
      ['two.png', gate()],
    ]);
    window.createImageBitmap = async (file: ImageBitmapSource) => {
      const own = gates.get((file as File).name);
      await own?.asked.promise;
      return look(file).finally(() => own?.done.resolve(null));
    };
    return gates;
  });
  for (const name of ['one.png', 'two.png'])
    await page.locator('input[type=file]').setInputFiles({ ...PHOTO, name });
  const read = async (...names: string[]) => {
    for (const name of names) {
      await gates.evaluate((gates, name) => {
        gates.get(name)?.asked.resolve(null);
        return gates.get(name)?.done.promise;
      }, name);
      await page.clock.runFor(1_000);
    }
  };
  return { read };
}
const photos = (page: Page) =>
  page.getByRole('figure').evaluateAll((all) => all.map((one) => one.ariaLabel));
const BOTH = 'The wall.\n\n![](<one.png>)\n\n![](<two.png>)';

for (const order of [
  ['one.png', 'two.png'],
  ['two.png', 'one.png'],
] as const) {
  test(`two photos, ${order[0]} read first, and she says in between where they go: both, as she chose them`, async ({
    page,
    swarms: { platform, support },
  }) => {
    await page.goto('/?in=platform&item=1');
    await newPost(page).click();
    await write(page, 'The wall');
    const { read } = await chooseTwo(page);
    await read(order[0]);
    await choose(page, 'promises', 'support');
    await read(order[1]);
    await expect.poll(() => photos(page)).toEqual(['one.png', 'two.png']);
    await later(page);
    await button(page, 'Post to support').click();
    await expect
      .poll(() => posts(support))
      .toMatchObject([{ body: BOTH, files: [{ name: 'one.png' }, { name: 'two.png' }] }]);
    expect(platform.files.size).toBe(0);
  });

  test(`two photos are still being read, and she goes from support over to platform: only there they go up, ${order[0]} read first`, async ({
    page,
    swarms: { platform, support },
  }) => {
    await page.goto('/?in=platform&item=1');
    await newPost(page).click();
    await write(page, 'The wall');
    const { read } = await chooseTwo(page);
    await choose(page, 'promises', 'support');
    await later(page);
    await button(page, 'Take #promises away').click();
    await later(page);
    await choose(page, 'refunds', 'platform');
    await read(...order);
    await expect.poll(() => photos(page)).toEqual(['one.png', 'two.png']);
    await later(page);
    await button(page, 'Post to platform').click();
    await expect
      .poll(() => posts(platform))
      .toMatchObject([{ body: BOTH, files: [{ name: 'one.png' }, { name: 'two.png' }] }]);
    expect([posts(support), support.files.size]).toEqual([[], 0]);
  });
}

test('two photos are being read, and between them she says where the post goes: her letters stay in the word she was in', async ({
  page,
  swarms: { support },
}) => {
  await page.goto('/?in=platform&item=1');
  await newPost(page).click();
  await title(page).fill('The wall');
  await text(page).click();
  await page.keyboard.type('The wl.');
  for (let at = 0; at < 'l.'.length; at += 1) await page.keyboard.press('ArrowLeft');
  const { read } = await chooseTwo(page);
  await button(page, 'Topic').click();
  await page.keyboard.type('prom');
  await read('one.png');
  await expect(photo(page, 'one.png')).toBeVisible();
  await page.keyboard.type('ises');
  await expect(page.getByRole('combobox', { name: 'Topic' })).toHaveValue('promises');
  await button(page, 'promises in support').click();
  await page.keyboard.type('a');
  await read('two.png');
  await expect(photo(page, 'two.png')).toBeVisible();
  await page.keyboard.type('l');
  await expect(text(page).first()).toHaveValue('The wall.');
  await later(page);
  await button(page, 'Post to support').click();
  await expect.poll(() => posts(support)).toMatchObject([{ body: BOTH }]);
});

test('she corrects her last word and says where the post goes while a photo is being read: the sentence stays whole', async ({
  page,
  swarms: { support },
}) => {
  await page.goto('/?in=platform&item=1');
  await newPost(page).click();
  await title(page).fill('The wall');
  await text(page).click();
  await page.keyboard.type('The wall is grey');
  const { read } = await choosePhoto(page);
  for (let at = 0; at < 'grey'.length; at += 1) await page.keyboard.press('Backspace');
  await page.keyboard.type('green.');
  await choose(page, 'promises', 'support');
  await read();
  await expect(photo(page)).toBeVisible();
  await later(page);
  await button(page, 'Post to support').click();
  await expect
    .poll(() => posts(support))
    .toMatchObject([{ body: 'The wall is green.\n\n![](<photo.png>)' }]);
});

test('she takes the first photo out while the second is still being read: that one comes alone', async ({
  page,
  swarms: { support },
}) => {
  await page.goto('/?in=platform&item=1');
  await newPost(page).click();
  await write(page, 'The wall');
  const { read } = await chooseTwo(page);
  await read('one.png');
  await choose(page, 'promises', 'support');
  await button(page, 'Take out one.png').click();
  await read('two.png');
  await expect.poll(() => photos(page)).toEqual(['two.png']);
  await later(page);
  await button(page, 'Post to support').click();
  await expect
    .poll(() => posts(support))
    .toMatchObject([{ body: 'The wall.\n\n![](<two.png>)', files: [{ name: 'two.png' }] }]);
});

test('she throws the post away while two photos are still being read: they are not in the next one', async ({
  page,
  swarms: { platform, support },
}) => {
  await page.goto('/?in=platform&item=1');
  await newPost(page).click();
  await write(page, 'The wall');
  const { read } = await chooseTwo(page);
  await choose(page, 'promises', 'support');
  await button(page, 'Close').click();
  await newPost(page).click();
  await button(page, 'Throw it away').click();
  await title(page).fill('Another wall');
  await read('two.png', 'one.png');
  expect(await photos(page)).toEqual([]);
  expect(await kept(page)).not.toContain('.png');
  expect([platform.files.size, support.files.size]).toEqual([0, 0]);
});

test('signed out of the chosen swarm while two photos are still being read: they stay in the post, and go where she says', async ({
  page,
  swarms: { platform, support },
  context,
}) => {
  await page.goto('/?in=platform&item=1');
  await newPost(page).click();
  await write(page, 'The wall');
  const { read } = await chooseTwo(page);
  await choose(page, 'promises', 'support');
  const other = await context.newPage();
  await other.route('**/other', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await other.goto('/other');
  await other.evaluate(() => {
    for (const key of Object.keys(localStorage))
      if (key.startsWith('of/support/')) localStorage.removeItem(key);
    localStorage.removeItem('name/support');
  });
  await expect(button(page, 'Take #promises away')).toHaveCount(0);
  await read('two.png', 'one.png');
  await expect.poll(() => photos(page)).toEqual(['one.png', 'two.png']);
  expect(await kept(page)).not.toContain('support');
  await later(page);
  await choose(page, 'refunds', 'platform');
  await later(page);
  await button(page, 'Post to platform').click();
  await expect
    .poll(() => posts(platform))
    .toMatchObject([{ body: BOTH, files: [{ name: 'one.png' }, { name: 'two.png' }] }]);
  expect([posts(support), support.files.size]).toEqual([[], 0]);
});

test('signed out everywhere while a photo is still being read, and moss is in: nothing of it is his', async ({
  page,
  swarms: { platform, support },
  context,
}) => {
  await page.goto('/?in=platform&item=1');
  await newPost(page).click();
  await expect(title(page)).toBeVisible();
  const { read } = await choosePhoto(page);
  const other = await context.newPage();
  await other.route('**/other', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await other.goto('/other');
  platform.name = support.name = 'moss';
  await other.evaluate(() => {
    for (const key of Object.keys(localStorage))
      if (key.startsWith('of/')) localStorage.removeItem(key);
    for (const swarm of ['platform', 'support']) localStorage.removeItem(`name/${swarm}`);
  });
  await expect(title(page)).toHaveCount(0);
  await other.evaluate(() => {
    for (const swarm of ['platform', 'support']) {
      localStorage.setItem(`of/${swarm}/moss/in`, '');
      localStorage.setItem(`name/${swarm}`, 'moss');
    }
  });
  await read();
  expect(await kept(page)).not.toContain('photo.png');
  await page.goto('/new');
  await expect(title(page)).toHaveValue('');
  await expect(photo(page)).toHaveCount(0);
  expect(await kept(page)).not.toContain('photo.png');
  expect([platform.files.size, support.files.size]).toEqual([0, 0]);
});

test('a photo is still being read for a new post, and she begins another one in another tab: they stay two', async ({
  page,
  context,
}) => {
  await page.goto('/?in=platform&item=1');
  await newPost(page).click();
  await expect(title(page)).toBeVisible();
  const { read } = await choosePhoto(page);
  await button(page, 'Close').click();
  const other = await context.newPage();
  await other.route('**/other', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await other.goto('/other');
  await other.evaluate(() => {
    const text = { title: 'Two schools', body: 'I call them.', changedAt: 2 };
    localStorage.setItem('of/platform/dana/anywhere/one', '{}');
    localStorage.setItem('anywhere/one', JSON.stringify({ text }));
  });
  await expect.poll(() => kept(page)).toContain('Two schools');
  await newPost(page).click();
  await expect(title(page)).toHaveValue('');
  await read();
  await expect(photo(page)).toBeVisible();
  await expect(title(page)).toHaveValue('');
  expect(await page.evaluate(() => localStorage.getItem('anywhere/one'))).not.toContain(
    'photo.png',
  );
});

test('signing out of all says that a photo goes which is still being read', async ({ page }) => {
  await page.route('**/sign-out', (route) => route.fulfill({ status: 204 }));
  await page.goto('/?in=platform&item=1');
  await newPost(page).click();
  await expect(title(page)).toBeVisible();
  const { read } = await choosePhoto(page);
  await button(page, 'Settings').click();
  await button(page, 'Sign out of both').click();
  await expect(page.getByText('Signing out clears what you have not posted.')).toBeVisible();
  await later(page);
  await button(page, 'Sign out').click();
  await expect(page).toHaveURL(/enter/);
  await read();
  expect(await kept(page)).not.toContain('photo.png');
});

/** Title and text of what belongs to no swarm yet. */
const begun = (page: Page) =>
  page.evaluate(() =>
    Object.keys(localStorage)
      .filter((key) => key.startsWith('anywhere/'))
      .map((key) => JSON.parse(localStorage.getItem(key) ?? '').text)
      .map(({ title, body }) => `${title}: ${body}`)
      .sort(),
  );

test.describe('a photo is still being read for her next post, and one for support stands before it', () => {
  const NEAR = { name: 'releases', posts: 41, last: 1 };
  const isHeld = async (page: Page) => {
    await expect(title(page)).toHaveValue('Day 21');
    await expect(title(page)).not.toBeEditable();
  };

  /** 'Day 21' waits for its hour, and she has begun the next one. */
  async function begin(page: Page, support: Server, next: string) {
    await page.goto('/new');
    support.takesNothing = { code: 'over_limit', limit: 'items', seconds: 60 };
    await write(page, 'Day 21');
    await choose(page, 'promises', 'support');
    await button(page, 'Post to support').click();
    await expect(button(page, 'Take back')).toBeVisible();
    await button(page, 'Close').click();
    await page.keyboard.press('c');
    await expect(title(page)).toHaveValue('');
    if (next) await title(page).fill(next);
    const { read } = await choosePhoto(page);
    await button(page, 'Close').click();
    return { read };
  }
  async function refuse(page: Page, support: Server): Promise<void> {
    support.takesNothing = { code: 'near_topic', topic: 'promises', near: NEAR };
    await expect(async () => {
      await waitOnce(page);
      expect(posts(support)).toHaveLength(2);
    }).toPass({ intervals: [20] });
    // Its row goes with the answer.
    await expect(page.getByRole('link', { name: /Day 21/ })).toHaveCount(0);
    await page.keyboard.press('c');
    await expect(page.getByText('Did you mean #releases?')).toBeVisible();
  }
  for (const next of ['Restores', ''])
    test(`not taken: each keeps what is its own, ${next ? 'with a title' : 'the photo alone'}`, async ({
      page,
      swarms: { support },
    }) => {
      const { read } = await begin(page, support, next);
      await refuse(page, support);
      await isHeld(page);
      await page.keyboard.press('ControlOrMeta+Enter');
      await read();
      await title(page).fill('Day 21, at night');
      expect(await begun(page)).toEqual(
        ['Day 21, at night: Day 21.', `${next}: ![](<photo.png>)`].sort(),
      );
      expect(posts(support)).toHaveLength(2);
    });

  test('she can leave meanwhile, and one that cannot be read holds nothing up', async ({
    page,
    swarms: { support },
  }) => {
    await page.addInitScript(() => {
      window.createImageBitmap = () => Promise.reject(new Error('It is broken.'));
    });
    const { read } = await begin(page, support, 'Restores');
    await refuse(page, support);
    for (const leave of [() => button(page, 'Close').click(), () => page.goBack()]) {
      await isHeld(page);
      await page.clock.runFor(10_000);
      await isHeld(page);
      await later(page);
      await leave();
      await expect(title(page)).toHaveCount(0);
      await page.keyboard.press('c');
    }
    await isHeld(page);
    await read().catch(() => {});
    await title(page).fill('Day 21, at night');
    expect(await begun(page)).toEqual([
      'Day 21, at night: Day 21.',
      'Restores: [photo.png](<photo.png>)',
    ]);
  });

  test('it waits for its hour: she takes it back once the photo is read', async ({
    page,
    swarms: { support },
  }) => {
    const { read } = await begin(page, support, 'Restores');
    await page
      .getByRole('link', { name: /Day 21/ })
      .first()
      .click();
    await isHeld(page);
    await expect(button(page, 'Take back')).toBeDisabled();
    await read();
    await later(page);
    await button(page, 'Take back').click();
    await expect(title(page)).toBeEditable();
    expect(await begun(page)).toEqual(['Day 21: Day 21.', 'Restores: ![](<photo.png>)']);
  });

  test('a photo that she adds to the one that was not taken goes with that one', async ({
    page,
    swarms: { support },
  }) => {
    const next = await begin(page, support, 'Restores');
    await next.read();
    await refuse(page, support);
    const { read } = await choosePhoto(page);
    await expect(title(page)).toBeEditable();
    await read();
    await expect(page.getByRole('figure')).toHaveCount(1);
    expect(await begun(page)).toEqual([
      'Day 21: Day 21.\n\n![](<photo.png>)',
      'Restores: ![](<photo.png>)',
    ]);
  });

  test('that one is posted meanwhile: the photo stays with the next one', async ({
    page,
    swarms: { support },
  }) => {
    const { read } = await begin(page, support, 'Restores');
    await refuse(page, support);
    support.takesNothing = null;
    await later(page);
    await button(page, 'Post in #releases').click();
    await expect(page.getByText('Everyone in support can read it now.')).toBeVisible();
    await read();
    expect(posts(support).at(-1)).toMatchObject({ title: 'Day 21', files: [] });
    await page.keyboard.press('c');
    await expect(title(page)).toHaveValue('Restores');
    await expect(photo(page)).toBeVisible();
    await expect(button(page, 'Add it again')).toHaveCount(0);
  });

  test('both have a picture of one name: each is posted with its own', async ({
    page,
    swarms: { support },
  }) => {
    const other = {
      ...PHOTO,
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64',
      ),
    };
    const add = async (file: typeof PHOTO) => {
      await page.locator('input[type=file]').setInputFiles(file);
      await expect(page.getByRole('figure')).toHaveCount(1);
    };
    await page.goto('/new');
    support.takesNothing = { code: 'over_limit', limit: 'items', seconds: 60 };
    await title(page).fill('Day 21');
    await add(other);
    await choose(page, 'promises', 'support');
    await button(page, 'Post to support').click();
    await expect(button(page, 'Take back')).toBeVisible();
    await button(page, 'Close').click();
    await page.keyboard.press('c');
    await title(page).fill('Restores');
    await add(PHOTO);
    await button(page, 'Close').click();
    await page
      .getByRole('link', { name: /Day 21/ })
      .first()
      .click();
    await later(page);
    await button(page, 'Take back').click();
    support.takesNothing = null;
    const asks = page.waitForEvent('dialog');
    await page.evaluate(() => void setTimeout(() => location.reload()));
    await page.clock.runFor(10);
    await (await asks).dismiss();
    await later(page);
    await button(page, 'Post to support').click();
    await expect(page.getByText('Everyone in support can read it now.')).toBeVisible();
    await later(page);
    await page.keyboard.press('c');
    await expect(title(page)).toHaveValue('Restores');
    await expect(photo(page)).toBeVisible();
    await expect(button(page, 'Add it again')).toHaveCount(0);
    await choose(page, 'promises', 'support');
    await later(page);
    await button(page, 'Post to support').click();
    await expect.poll(() => support.items.at(-1)?.kind).toMatchObject({ title: 'Restores' });
    const files = posts(support)
      .slice(-2)
      .map((call) => 'files' in call && call.files[0]?.file);
    expect(new Set(files).size).toBe(2);
    expect(support.files.size).toBe(2);
  });
});

for (const place of [null, 'support'] as const)
  test(`her draft from before, ${place ? `for ${place}` : 'without a place'}: it says that the connection is gone, and nothing moves`, async ({
    page,
    swarms,
  }) => {
    await page.goto('/new');
    await write(page, 'Restores');
    if (place) await choose(page, 'promises', place);
    await button(page, 'Close').click();
    await later(page);
    await page.keyboard.press('c');
    const away = button(page, 'Throw it away');
    await expect(away).toBeVisible();
    const before = await away.boundingBox();
    for (const server of Object.values(swarms)) {
      server.onHello = () => false;
      await server.cut();
    }
    await page.clock.runFor(3_000);
    await expect(page.getByText('No connection. Nobody has seen this.')).toBeVisible();
    await expect(page.getByText('Only this browser has it.')).toBeHidden();
    expect(await away.boundingBox()).toEqual(before);
  });

test.describe('whoever wrote on the sheet has gone', () => {
  /** In another tab, and the page has not lost a line yet. */
  async function signIn(
    page: Page,
    names: Record<string, string>[],
    swarms: Record<string, Server>,
  ) {
    const other = await page.context().newPage();
    await other.route('**/other', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
    await other.goto('/other');
    for (const [swarm, name] of names.flatMap(Object.entries)) {
      const server = swarms[swarm];
      if (server) server.name = name;
    }
    await other.evaluate((names) => {
      for (const [swarm, name] of names.flatMap(Object.entries)) {
        localStorage.setItem(`of/${swarm}/${name}/in`, '');
        localStorage.setItem(`name/${swarm}`, name);
      }
    }, names);
    for (const [swarm, name] of names.flatMap(Object.entries))
      await expect
        .poll(() => page.evaluate((swarm) => localStorage.getItem(`name/${swarm}`), swarm))
        .toBe(name);
    await other.close();
  }
  const undo = async (page: Page) => {
    await title(page).click();
    await page.keyboard.press('ControlOrMeta+z');
    return title(page).inputValue();
  };
  async function begin(page: Page) {
    await page.goto('/new');
    await letIn(page);
    await title(page).click();
    await page.keyboard.type('Only for me');
  }
  async function empty(page: Page) {
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Delete');
    await expect(title(page)).toHaveValue('');
  }

  const bird = (page: Page, name: string) =>
    page.locator(`.write [data-part="me"] svg[data-name="${name}"]`);

  test('the new sheet has the bird of who is in now', async ({ page, swarms }) => {
    await begin(page);
    await empty(page);
    await expect(bird(page, 'dana')).toBeVisible();
    await signIn(page, [{ platform: 'moss', support: 'moss' }], swarms);
    await expect(bird(page, 'moss')).toBeVisible();
    await expect(bird(page, 'dana')).toHaveCount(0);
  });

  test('moss is in where she was last, and her words still stand there: the bird is hers', async ({
    page,
    swarms,
  }) => {
    await page.goto('/new');
    await page.evaluate(() => localStorage.setItem('last', 'support'));
    await begin(page);
    await signIn(page, [{ support: 'moss' }], swarms);
    await swarms.support.cut();
    // At the foot of the side, once support has let him in.
    await expect(async () => {
      await page.clock.runFor(1_000);
      await expect(page.locator('svg[data-name="moss"]')).toBeVisible({ timeout: 100 });
    }).toPass({ intervals: [20] });
    await expect(title(page)).toHaveValue('Only for me');
    await expect(bird(page, 'dana')).toBeVisible();
    await expect(bird(page, 'moss')).toHaveCount(0);
  });

  test('undo gives moss nothing of hers', async ({ page, swarms }) => {
    await begin(page);
    await empty(page);
    await signIn(page, [{ platform: 'moss', support: 'moss' }], swarms);
    // Once: a second one would lead back to before she wrote.
    expect(await undo(page)).toBe('');
    expect(await kept(page)).not.toContain('Only for me');
  });

  test('moss has begun one of his own: it stands there, whole, and nothing of hers is in it', async ({
    page,
    swarms,
  }) => {
    await begin(page);
    await empty(page);
    await page.evaluate(() => {
      const owner = { swarm: 'platform', name: 'moss' };
      window.lay({ id: 'his', owner, text: { title: 'His own', body: 'All of it', changedAt: 2 } });
    });
    await signIn(page, [{ platform: 'moss', support: 'moss' }], swarms);
    await expect(title(page)).toHaveValue('His own');
    await expect(text(page)).toHaveValue('All of it');
    expect(await undo(page)).toBe('His own');
    expect(await kept(page)).toContain('All of it');
    expect(await kept(page)).not.toContain('Only for me');
  });

  test("'Bring it back' does not either", async ({ page, swarms }) => {
    await begin(page);
    await button(page, 'Close').click();
    await later(page);
    await page.keyboard.press('c');
    await button(page, 'Throw it away').click();
    await expect(button(page, 'Bring it back')).toBeVisible();
    await signIn(page, [{ platform: 'moss', support: 'moss' }], swarms);
    await expect(button(page, 'Bring it back')).toHaveCount(0);
    await expect(title(page)).toHaveValue('');
  });

  test('moss is in at support only: undo still works', async ({ page, swarms }) => {
    await begin(page);
    await empty(page);
    await signIn(page, [{ support: 'moss' }], swarms);
    expect(await undo(page)).toBe('Only for me');
  });

  test('what she has not emptied goes from view, and is there when she comes back', async ({
    page,
    swarms,
  }) => {
    await begin(page);
    await signIn(page, [{ platform: 'moss', support: 'moss' }], swarms);
    await expect(title(page)).toHaveValue('');
    expect(await undo(page)).toBe('');
    await signIn(page, [{ platform: 'dana', support: 'dana' }], swarms);
    await page.goto('/new');
    await expect(title(page)).toHaveValue('Only for me');
  });
});

test.describe('by finger', () => {
  test.use({ viewport: { width: 390, height: 792 }, hasTouch: true });
  test('a double tap on Retry posts it once, and leaves her with what she has posted', async ({
    page,
    swarms: { support },
  }) => {
    await page.goto('/new');
    await write(page, 'I call them');
    await choose(page, 'promises', 'support');
    support.takesNothing = { code: 'cannot_store' };
    await later(page);
    await button(page, 'Post to support').tap();
    await expect(page.getByText('Not posted.')).toBeVisible();
    support.takesNothing = null;
    const box = await button(page, 'Retry').boundingBox();
    if (!box) throw new Error('Nothing to retry.');
    const at = [box.x + box.width / 2, box.y + box.height / 2] as const;
    await later(page);
    await page.touchscreen.tap(...at);
    await expect(page.getByText('Everyone in support can read it now.')).toBeVisible();
    // "Back to the feed" lies there now.
    await page.touchscreen.tap(...at);
    await later(page);
    await expect(page.getByText('Everyone in support can read it now.')).toBeVisible();
    await expect(page).toHaveURL('/new');
    expect(support.items.filter(({ author }) => author === 'dana')).toHaveLength(1);
  });
});
