// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import {
  type BrowserContext,
  expect,
  type Locator,
  type Page,
  test as base,
} from '@playwright/test';
import { NOW, Server } from '../board/server';
import { loadAnew } from '../press';

// One draft, open in two tabs of the same browser.

type Tabs = { server: Server; one: Page; other: Page };

const test = base.extend<{ tabs: Tabs }>({
  tabs: async ({ context }, use) => {
    const problems: string[] = [];
    context.on('weberror', (error) => problems.push(error.error().message));
    const server = new Server();
    server.store('heron', null, 'Refunds fail');
    await use({ server, one: await open(context, server), other: await open(context, server) });
    expect(problems).toEqual([]);
  },
});

async function open(context: BrowserContext, server: Server): Promise<Page> {
  const page = await context.newPage();
  await server.open(page);
  await page.goto('/s/atlas/?item=1');
  await expect(reply(page)).toBeVisible();
  return page;
}

const reply = (page: Page) => page.getByRole('textbox', { name: /^Reply/ });
const send = (page: Page) => page.getByRole('button', { name: 'Reply', exact: true });

test('what she wrote last stands in both tabs, and outlives closing one', async ({ tabs }) => {
  const { one, other } = tabs;
  await reply(one).fill('Since noon');
  await expect(reply(other)).toHaveValue('Since noon');
  await reply(other).fill('Since noon, and again at two');
  await expect(reply(one)).toHaveValue('Since noon, and again at two');
  await reply(one).press('End');
  await reply(one).press('.');
  await expect(reply(other)).toHaveValue('Since noon, and again at two.');
  await other.close();
  await one.reload();
  await expect(reply(one)).toHaveValue('Since noon, and again at two.');
});

test('sent in one tab it is gone in the other, and refused it stands there too', async ({
  tabs,
}) => {
  const { server, one, other } = tabs;
  await reply(one).fill('Same here');
  await expect(reply(other)).toHaveValue('Same here');
  await send(other).click();
  await expect(reply(one)).toHaveValue('');
  await expect(send(one)).toBeDisabled();
  await expect.poll(() => server.items.length).toBe(2);

  server.takesNothing = { code: 'cannot_store' };
  await reply(other).fill('And at night');
  await send(other).press('Enter');
  await expect(other.getByText('Not posted.')).toBeVisible();
  await other.close();
  await expect(reply(one)).toHaveValue('');
  await expect(one.getByText('And at night')).toBeVisible();
  await one.getByRole('button', { name: 'Change it' }).click();
  await expect(reply(one)).toHaveValue('And at night');
  expect(server.items).toHaveLength(2);
});

for (const [what, becomes] of [
  ['Change it', []],
  ['Throw it away', []],
  ['stored', ['Same here']],
] as const)
  test(`${what} in one tab: the other, which was away meanwhile, asks no more`, async ({
    tabs,
  }) => {
    const { server, one, other } = tabs;
    await reply(one).fill('Same here');
    server.onCall = ({ type }) => {
      if (type !== 'comment') return true;
      server.away = one;
      return false;
    };
    await send(one).click();
    await expect.poll(() => server.away).toBe(one);
    server.onCall = () => true;
    if (what !== 'stored') server.takesNothing = { code: 'cannot_store' };
    // Opened while it is on its way, a tab brings it too.
    await loadAnew(other);
    if (what === 'stored') {
      await expect.poll(() => server.items.length).toBe(2);
      // Until that tab has its answer, this one may ask too, and the server makes one of both.
      await expect
        .poll(() => one.evaluate(() => Object.keys(localStorage).join()))
        .not.toContain('/sent/');
    } else await other.getByRole('button', { name: what }).click();
    server.takesNothing = null;

    const before = server.calls.length;
    server.away = null;
    // It would try by itself, only later.
    await one.evaluate(() => window.dispatchEvent(new Event('online')));
    // What was on its way would go before this.
    const since = () => server.calls.slice(before).map(({ type }) => type);
    await expect.poll(since).toContain('subscriptions');
    expect(since()).not.toContain('comment');
    expect(server.items.slice(1).map(({ body }) => body)).toEqual(becomes);
    await expect(one.getByText(/^Not (posted|confirmed)/)).toHaveCount(0);
    await expect(reply(one)).toHaveValue(what === 'Change it' ? 'Same here' : '');
    await one.reload();
    await expect(one.getByRole('article').filter({ hasText: 'Same here' })).toHaveCount(
      becomes.length,
    );
  });

test('words that the browser has no room for stay in their tab', async ({ tabs }) => {
  const { one, other } = tabs;
  await one.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new Error('full');
    };
  });
  await reply(one).fill('Only here');
  await reply(other).fill('Elsewhere');
  const kept = () => one.evaluate(() => Object.values({ ...localStorage }).join());
  await expect.poll(kept).toContain('Elsewhere');
  // The page has heard of it by the next frame.
  await one.evaluate(() => new Promise(requestAnimationFrame));
  await expect(reply(one)).toHaveValue('Only here');
});

test('a file goes up in one tab while she writes in the other: both stay', async ({ tabs }) => {
  const { server, one, other } = tabs;
  const gone = Promise.withResolvers<boolean>();
  server.onCall = ({ type }) => type !== 'send_part' || gone.promise;
  const log = { name: 'night.log', mimeType: 'text/plain', buffer: Buffer.from('Two tests fail') };
  await one.locator('input[type=file]').setInputFiles(log);
  await expect(other.getByText('night.log is on its way.')).toBeVisible();
  await reply(other).last().fill('Read the end');
  gone.resolve(true);
  await expect(send(one)).toBeEnabled();
  await expect(send(other)).toBeEnabled();
  await expect(reply(one).last()).toHaveValue('Read the end');
  await one.close();
  await send(other).click();
  await expect.poll(() => server.items.at(-1)?.body).toContain('Read the end');
  expect(server.items.at(-1)?.body).toContain('night.log');
  expect(server.calls.findLast(({ type }) => type === 'comment')).toMatchObject({
    files: [{ name: 'night.log', file: expect.stringMatching(/^[0-9a-f]{64}$/) }],
  });
});

/** The page looks at the draft, and before it writes it once, the other tab does `act`. */
async function meanwhile(page: Page, act: () => Promise<void>): Promise<void> {
  await page.route('**/meanwhile', async (route) => {
    await act();
    await route.fulfill();
  });
  await page.evaluate(() => {
    const { setItem } = Storage.prototype;
    Storage.prototype.setItem = function (key, value) {
      if (key.includes('/draft/')) {
        Storage.prototype.setItem = setItem;
        const request = new XMLHttpRequest();
        // Nothing else happens on the page until the answer is there.
        request.open('GET', '/meanwhile', false);
        request.send();
      }
      setItem.call(this, key, value);
    };
  });
}

for (const last of ['the hash of a file', 'her words'] as const) {
  test(`what two tabs write at the same moment is all kept, ${last} last`, async ({
    tabs,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Elsewhere the held request does not hold the page.');
    const { server, one, other } = tabs;
    const gone = Promise.withResolvers<boolean>();
    server.onCall = ({ type }) => type !== 'send_part' || gone.promise;
    const files = ['night.log', 'noon.log'].map((name) => ({
      name,
      mimeType: 'text/plain',
      buffer: Buffer.from(`${name}: two tests fail`),
    }));
    await one.locator('input[type=file]').setInputFiles(files);
    await expect(other.getByText('2 files are on their way.')).toBeVisible();
    await reply(other).last().fill('Read the end');
    await expect(reply(one).last()).toHaveValue('Read the end');

    // The second file is read only once the first has gone up.
    const words = 'Read the end, and call Ada';
    if (last === 'her words') {
      await meanwhile(other, async () => {
        gone.resolve(true);
        await expect(send(one)).toBeEnabled();
      });
      await reply(other).last().fill(words);
    } else {
      await meanwhile(one, () => reply(other).last().fill(words));
      gone.resolve(true);
    }

    await expect(send(other)).toBeEnabled();
    await expect(reply(one).last()).toHaveValue(words);
    await other.close();
    await one.reload();
    await expect(reply(one).last()).toHaveValue(words);
    await expect(send(one)).toBeEnabled();
  });
}

// One pixel.
const PHOTO = {
  name: 'photo.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  ),
};

/** She chooses a photo in her reply, and the page is not done with it before `read`. */
async function choosePhoto(
  page: Page,
  choose = () => page.locator('input[type=file]').setInputFiles(PHOTO),
) {
  const gate = await page.evaluateHandle(() => {
    const look = window.createImageBitmap;
    const [asked, done] = [Promise.withResolvers<null>(), Promise.withResolvers<null>()];
    window.createImageBitmap = async (file: ImageBitmapSource) => {
      await asked.promise;
      return look(file).finally(() => setTimeout(() => done.resolve(null)));
    };
    const read = () => {
      asked.resolve(null);
      return done.promise;
    };
    return { read };
  });
  await choose();
  await expect(page.getByText('photo.png is on its way.')).toBeVisible();
  return { read: () => gate.evaluate(({ read }) => read()) };
}

const photo = (page: Page) => page.getByRole('figure', { name: 'photo.png' });

test('a photo that is still being read when she goes on stands below her words of now', async ({
  tabs,
}) => {
  const { server, one, other } = tabs;
  await reply(one).fill('Since noon');
  const { read } = await choosePhoto(one);
  await one.getByRole('link', { name: 'New post' }).first().click();
  await expect(reply(one)).toHaveCount(0);
  await reply(other).fill('Since noon, and again at two');
  await read();
  await one.goBack();
  await expect(photo(one)).toBeVisible();
  await expect(reply(one).first()).toHaveValue('Since noon, and again at two');
  await expect(photo(other)).toBeVisible();
  await reply(one).first().press('End');
  await one.keyboard.type('.');
  await send(one).click();
  await expect
    .poll(() => server.items.at(-1)?.body)
    .toBe('Since noon, and again at two.\n\n![](<photo.png>)');
});

for (const end of ['sent in the other tab', 'thrown away'] as const)
  test(`a photo that is still being read does not come into the next reply: ${end}`, async ({
    tabs,
  }) => {
    const { server, one, other } = tabs;
    await reply(one).fill('Since noon');
    const { read } = await choosePhoto(one);
    await one.getByRole('link', { name: 'New post' }).first().click();
    if (end === 'thrown away') {
      await one.goBack();
      await one.getByRole('button', { name: 'Throw it away' }).click();
      await read();
      await expect(one.getByText('Thrown away.')).toBeVisible();
    } else {
      await send(other).click();
      await expect.poll(() => server.items.at(-1)?.body).toBe('Since noon');
      await read();
      await one.goBack();
    }
    await expect(reply(one)).toHaveValue('');
    await expect(photo(one)).toHaveCount(0);
    expect(await one.evaluate(() => Object.keys(localStorage).join())).not.toContain('/draft/');
  });

test('a photo without a word stays with the comment it answers when she goes on while it is read', async ({
  tabs,
}) => {
  const { server, one } = tabs;
  const comment = server.store('pip', 1, 'Which build is it?');
  await one.getByRole('button', { name: 'Reply to pip' }).click();
  const { read } = await choosePhoto(one);
  await one.getByRole('link', { name: 'New post' }).first().click();
  await expect(reply(one)).toHaveCount(0);
  await one.goBack();
  await read();
  await expect(photo(one)).toBeVisible();
  await send(one).click();
  await expect
    .poll(() => server.calls.findLast((call) => call.type === 'comment'))
    .toMatchObject({ to: comment.item, body: '![](<photo.png>)' });
});

test('a post that begins with a photo stays in its topic when she goes on while it is read', async ({
  tabs,
}) => {
  const { server, one } = tabs;
  const goTo = (topic: string) =>
    one.evaluate((topic) => void navigation.navigate(`/s/atlas/new?topic=${topic}`), topic);
  await goTo('release');
  const { read } = await choosePhoto(one);
  await goTo('exports');
  await read();
  await expect(photo(one)).toBeVisible();
  await one.getByRole('textbox', { name: 'Title' }).fill('What customers see');
  await one.getByRole('button', { name: /^Post/ }).click();
  await expect
    .poll(() => server.calls.findLast((call) => call.type === 'post'))
    .toMatchObject({ topics: ['release'], new_topics: [], body: '![](<photo.png>)' });
});

for (const isRead of [false, true])
  test(`until a photo is ready her letters go into the reply and none votes, ${isRead ? 'from "Read it"' : 'with the caret nowhere'}`, async ({
    tabs,
  }) => {
    const { server, one } = tabs;
    await reply(one).fill('Since noon');
    if (isRead) await one.getByRole('button', { name: 'Read it' }).click();
    else await one.getByRole('heading', { name: 'Refunds fail' }).click();
    await expect(one.locator('textarea:focus')).toHaveCount(0);
    const { read } = await choosePhoto(one);
    await one.keyboard.type(' and at dusk');
    await read();
    await expect(photo(one).getByRole('textbox')).toHaveValue('Since noon and at dusk');
    expect(server.calls.filter(({ type }) => type === 'vote')).toEqual([]);
  });

test('a photo that is ready while she writes a topic leaves the caret there', async ({ tabs }) => {
  const { one } = tabs;
  await one.evaluate(() => void navigation.navigate('/s/atlas/new'));
  await one.getByRole('textbox', { name: 'Title' }).fill('What customers see');
  const { read } = await choosePhoto(one);
  await one.getByRole('button', { name: 'Topic', exact: true }).click();
  await one.keyboard.type('releas');
  await read();
  await expect(photo(one)).toBeVisible();
  await one.keyboard.type('enotes');
  await expect(one.getByRole('combobox', { name: 'Topic' })).toHaveValue('releasenotes');
  // Enter leads back into the text, and there it goes on beside the photo.
  await one.keyboard.press('Enter');
  await one.keyboard.type('Since noon');
  await expect(photo(one).getByRole('textbox')).toHaveValue('Since noon');
});

/** The first room has no button for it. */
const paste = (page: Page) =>
  page.locator('textarea:focus').evaluate(
    (field, { name, mimeType, base64 }) => {
      const bytes = Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));
      const clipboardData = new DataTransfer();
      clipboardData.items.add(new File([bytes], name, { type: mimeType }));
      field.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
      );
    },
    { ...PHOTO, buffer: null, base64: PHOTO.buffer.toString('base64') },
  );

test('a photo for the first post of all opens New post at once, and not in the middle of a word', async ({
  page,
}) => {
  const server = new Server();
  await server.open(page);
  await page.goto('/s/atlas/');
  const room = page.getByRole('region', { name: 'First morning' });
  await room.getByRole('textbox').first().pressSequentially('Good morning');
  const { read } = await choosePhoto(page, () => paste(page));
  // It would stay there for good without the photo.
  await page.keyboard.press('Control+Enter');
  await expect(page.getByRole('button', { name: /^Post/ })).toBeDisabled();
  await page.getByRole('button', { name: 'Topic', exact: true }).click();
  await page.keyboard.type('releas');
  await read();
  await expect(photo(page)).toBeVisible();
  await page.keyboard.type('enotes');
  await expect(page.getByRole('combobox', { name: 'Topic' })).toHaveValue('releasenotes');
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Good morning');
  expect(server.items).toEqual([]);
});

test('in the title of the first post she writes on at her place while its photo is read', async ({
  page,
}) => {
  await new Server().open(page);
  await page.goto('/s/atlas/');
  const room = page.getByRole('region', { name: 'First morning' });
  const line = room.getByRole('textbox').first();
  await line.pressSequentially('Good ning');
  for (let at = 0; at < 'ning'.length; at += 1) await line.press('ArrowLeft');
  const { read } = await choosePhoto(page, () => paste(page));
  await page.keyboard.type('mo');
  await read();
  await expect(photo(page)).toBeVisible();
  await page.keyboard.type('r');
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Good morning');
  await page.keyboard.press('Enter');
  await page.keyboard.type('From here');
  await expect(photo(page).getByRole('textbox')).toHaveValue('From here');
});

test('a second photo that is pasted into the title goes into the post as well', async ({
  page,
}) => {
  const server = new Server();
  await server.open(page);
  await page.goto('/s/atlas/');
  const room = page.getByRole('region', { name: 'First morning' });
  await room.getByRole('textbox').first().pressSequentially('Good morning');
  const { read } = await choosePhoto(page, () => paste(page));
  await expect(page.getByRole('textbox', { name: 'Title' })).toBeFocused();
  await paste(page);
  await read();
  await expect(page.getByRole('figure')).toHaveCount(2);
  await expect(page.getByRole('textbox', { name: 'Title' })).toBeFocused();
  await page.getByRole('button', { name: 'Topic', exact: true }).click();
  await page.keyboard.type('hello');
  await page.keyboard.press('Enter');
  // Not before both files are there.
  await expect(page.getByRole('button', { name: 'Post to atlas' })).toBeEnabled();
  await page.keyboard.press('Control+Enter');
  await expect
    .poll(() => server.calls.findLast((call) => call.type === 'post')?.files.length)
    .toBe(2);
});

/** Photos called one.png and two.png are not read before `read`, and then whatever follows is done. */
async function holdPhotos(page: Page) {
  const gates = await page.evaluateHandle(() => {
    const look = window.createImageBitmap;
    const gate = () => ({
      asked: Promise.withResolvers<null>(),
      done: Promise.withResolvers<null>(),
    });
    const gates: Record<string, ReturnType<typeof gate>> = {
      'one.png': gate(),
      'two.png': gate(),
    };
    window.createImageBitmap = async (file: ImageBitmapSource) => {
      const own = gates[(file as File).name];
      await own?.asked.promise;
      return look(file).finally(() => setTimeout(() => own?.done.resolve(null)));
    };
    return gates;
  });
  return (name: string) =>
    gates.evaluate((gates, name) => {
      gates[name]?.asked.resolve(null);
      return gates[name]?.done.promise;
    }, name);
}

for (const first of ['one.png', 'two.png'])
  for (const where of ['a reply', 'New post'])
    test(`two photos stand in the order in which she chose them, ${first} read first: ${where}`, async ({
      page,
    }) => {
      const server = new Server();
      server.store('heron', null, 'Refunds fail');
      await server.open(page);
      await page.goto(where === 'New post' ? '/s/atlas/new' : '/s/atlas/?item=1');
      if (where === 'New post') await page.getByRole('textbox', { name: 'Title' }).fill('Hours');
      const isReply = where === 'a reply';
      if (isReply) await reply(page).fill('Since noon');
      else await page.getByRole('textbox', { name: 'Text' }).click();
      const read = await holdPhotos(page);
      const chooser = page.locator('input[type=file]');
      for (const name of ['one.png', 'two.png']) await chooser.setInputFiles({ ...PHOTO, name });
      await expect(page.getByText('2 files are on their way.')).toBeVisible();
      for (const name of [first, first === 'one.png' ? 'two.png' : 'one.png']) await read(name);
      await expect(page.getByRole('figure')).toHaveCount(2);
      const names = page.getByRole('figure').evaluateAll((all) => all.map((one) => one.ariaLabel));
      expect(await names).toEqual(['one.png', 'two.png']);
      if (isReply)
        await expect(page.getByRole('textbox', { name: 'What one.png shows' })).toHaveValue(
          'Since noon',
        );
      // Also when she has said meanwhile what the first one shows.
      await page.keyboard.type(' today');
      await chooser.setInputFiles({ ...PHOTO, name: 'three.png' });
      await expect(page.getByRole('figure')).toHaveCount(3);
      await expect(page.getByRole('figure').last()).toHaveAccessibleName('three.png');
    });

test('a press at the end of her line lands in the line, also at the lower edge of the field', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const server = new Server();
  server.store('heron', null, 'Refunds fail');
  await server.open(page);
  await page.goto('/s/atlas/?item=1');
  const pdf = (name: string) => ({
    name,
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF'),
  });
  await page.locator('input[type=file]').setInputFiles([pdf('plan.pdf'), pdf('bill.pdf')]);
  const between = page.getByRole('textbox', { name: 'Reply to heron below plan.pdf' });
  const line = (n: number) =>
    `${n} The valve stood open till four and nobody had looked at the lamp here`;
  await between.fill(Array.from({ length: 30 }, (_, n) => line(n)).join('\n'));
  await between.press('Control+Home');
  for (let n = 0; n < 20; n += 1) await page.keyboard.press('ArrowDown');
  const own = page.getByText(line(20), { exact: true });
  await expect(own).toBeInViewport({ ratio: 1 });
  const box = await own.boundingBox();
  await page.mouse.click((box?.x ?? NaN) + (box?.width ?? NaN), (box?.y ?? NaN) + 8);
  await page.keyboard.type('!');
  await expect(between).toHaveValue(new RegExp(`${line(20)}!`));

  // And one that the wheel has brought to the lower edge. If the arrow lay there, it would all be sent.
  await page.mouse.wheel(0, -200);
  await expect(page.getByText(`${line(20)}!`, { exact: true })).not.toBeInViewport();
  const arrow = await page.getByRole('button', { name: 'Reply', exact: true }).boundingBox();
  const field = await page.locator('form .box').boundingBox();
  await page.mouse.click((arrow?.x ?? NaN) + 16, (field?.y ?? NaN) + (field?.height ?? NaN) - 10);
  await page.keyboard.type('?');
  await expect(between).toHaveValue(/here\?/);
  expect(server.items).toHaveLength(1);
});

test('beside a photo as many names are said as have room, and whether one is left out or more', async ({
  page,
}) => {
  // Here the small line has the least room before it gets a row more.
  await page.setViewportSize({ width: 1406, height: 900 });
  const server = new Server();
  server.members = ['kestrel-care', 'customer-support-north-america-1', 'heron-ops'];
  server.store('legal-desk', null, 'The contract');
  await server.open(page);
  await page.goto('/s/atlas/?item=1');
  await page.locator('input[type=file]').setInputFiles(PHOTO);
  const below = page.getByRole('textbox', { name: `Reply to legal-desk below ${PHOTO.name}` });
  await below.focus();
  const told = page.getByText('will be told.');
  await page.keyboard.type('Look, @kestrel-care ');
  await expect(told).toHaveText('legal-desk and kestrel-care will be told.');
  await page.keyboard.type('@customer-support-north-america-1 ');
  await expect(told).toHaveText('legal-desk, kestrel-care and one other will be told.');
  await page.keyboard.type('@heron-ops ');
  await expect(told).toHaveText('legal-desk, kestrel-care and others will be told.');
  await below.fill('@customer-support-north-america-1 @kestrel-care');
  await expect(told).toHaveText('legal-desk and others will be told.');
});

test('a photo stands behind the word that she corrects while it is read', async ({ page }) => {
  await new Server().open(page);
  await page.goto('/s/atlas/new');
  const text = page.getByRole('textbox', { name: 'Text' });
  await text.click();
  await page.keyboard.type('Fix it');
  const read = await holdPhotos(page);
  await page.locator('input[type=file]').setInputFiles({ ...PHOTO, name: 'one.png' });
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('it');
  await read('one.png');
  await expect(page.getByRole('figure')).toBeVisible();
  await expect(text.first()).toHaveValue('Fix it');
});

test('a file held over the lower half of another lands below it, and the line says so', async ({
  page,
}) => {
  await new Server().open(page);
  await page.goto('/s/atlas/new');
  await page.getByRole('textbox', { name: 'Text' }).click();
  const pdf = (name: string) => ({
    name,
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF'),
  });
  await page.locator('input[type=file]').setInputFiles([pdf('one.pdf'), pdf('two.pdf')]);
  const row = (name: string) => page.getByLabel(name, { exact: true });
  const bottomOf = async (place: Locator) => {
    const box = await place.boundingBox();
    return (box?.y ?? NaN) + (box?.height ?? NaN);
  };
  const drag = (type: string) =>
    row('two.pdf').evaluate((row, type) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File(['%PDF'], 'three.pdf', { type: 'application/pdf' }));
      const { x: clientX, y, height } = row.getBoundingClientRect();
      const at = { dataTransfer, clientX, clientY: y + height * 0.75 };
      row.dispatchEvent(new DragEvent(type, { ...at, bubbles: true, cancelable: true }));
    }, type);
  await drag('dragover');
  const bottom = await bottomOf(row('two.pdf'));
  expect(await bottomOf(page.locator('.landing'))).toBeGreaterThanOrEqual(bottom);
  await drag('drop');
  await expect.poll(() => bottomOf(row('three.pdf'))).toBeGreaterThan(bottom);
});

test('a photo taken out while the next one is read leaves her sentence whole', async ({ page }) => {
  await new Server().open(page);
  await page.goto('/s/atlas/new');
  await page.getByRole('textbox', { name: 'Text' }).click();
  const read = await holdPhotos(page);
  const choose = (name: string) =>
    page.locator('input[type=file]').setInputFiles({ ...PHOTO, name });
  await choose('one.png');
  await read('one.png');
  const words = page.getByRole('textbox', { name: 'What one.png shows' });
  await words.fill('The tills are red since noon');
  await page.getByRole('textbox', { name: 'Text below one.png' }).fill('Two of them.');
  await words.click();
  await choose('two.png');
  await page.getByRole('button', { name: 'Take out one.png' }).click();
  await read('two.png');
  const below = page.getByRole('textbox', { name: 'Text below two.png' });
  await expect(below).toHaveValue('Two of them.');
  await expect(page.getByRole('textbox', { name: 'Text' }).first()).toHaveValue(
    'The tills are red since noon',
  );
});

test('whoever writes on while a photo is read stays in her word, and beside the picture she describes', async ({
  page,
}) => {
  await new Server().open(page);
  await page.goto('/s/atlas/new');
  await page.getByRole('textbox', { name: 'Text' }).click();
  await page.keyboard.type('The ti');
  const read = await holdPhotos(page);
  const choose = (name: string) =>
    page.locator('input[type=file]').setInputFiles({ ...PHOTO, name });
  await choose('one.png');
  await page.keyboard.type('ll');
  await read('one.png');
  await page.keyboard.type('s');
  await expect(page.getByRole('textbox', { name: 'Text' }).first()).toHaveValue('The tills');

  const words = page.getByRole('textbox', { name: 'What one.png shows' });
  await words.click();
  await page.keyboard.type('On Mon');
  await choose('two.png');
  await page.keyboard.type('da');
  await read('two.png');
  await page.keyboard.type('y');
  await expect(words).toHaveValue('On Monday');
  await expect(page.getByRole('textbox', { name: 'What two.png shows' })).toHaveValue('');
});

test('back from New post nobody posts the first line without its photo', async ({ page }) => {
  const server = new Server();
  await server.open(page);
  await page.goto('/s/atlas/');
  const room = page.getByRole('region', { name: 'First morning' });
  await room.getByRole('textbox').first().pressSequentially('Good morning');
  const { read } = await choosePhoto(page, () => paste(page));
  await page.goBack();
  await expect(page).toHaveURL('/s/atlas/');
  await expect(room).toHaveCount(0);
  await read();
  await page.goForward();
  await expect(photo(page)).toHaveCount(1);
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Good morning');
});

test('in the first room she writes on at her place while her first photo is read', async ({
  page,
}) => {
  const server = new Server();
  server.store('heron', null, 'Good morning').body = '';
  await server.open(page);
  await page.goto('/s/atlas/');
  const room = page.getByRole('region', { name: 'First morning' });
  await room.getByRole('textbox', { name: 'Reply to heron' }).pressSequentially('noon');
  await page.keyboard.press('Home');
  const { read } = await choosePhoto(page, () => paste(page));
  await page.keyboard.type('Since ');
  await read();
  await expect(photo(page)).toBeVisible();
  await page.keyboard.type('this ');
  await expect(photo(page).getByRole('textbox')).toHaveValue('Since this noon');
});

test('in the first room too it stays with the comment, also if somebody speaks before she is back', async ({
  page,
}) => {
  const server = new Server();
  server.store('heron', null, 'Good morning').body = '';
  const comment = server.store('pip', 1, 'Which build is it?');
  await server.open(page);
  await page.clock.install({ time: NOW });
  await page.goto('/s/atlas/');
  const room = page.getByRole('region', { name: 'First morning' });
  await expect(room.getByRole('textbox', { name: 'Reply to pip' })).toBeVisible();
  await room.getByRole('textbox').first().focus();
  const { read } = await choosePhoto(page, () => paste(page));
  await page.evaluate(() => void navigation.navigate('/s/atlas/new'));
  await expect(room).toHaveCount(0);
  server.store('moss', 1, 'Good morning, all');
  await page.goBack();
  // Each sentence stands for some seconds before the next one comes.
  await expect(room).toBeVisible();
  await page.clock.fastForward(10_000);
  await room.getByRole('textbox', { name: 'Reply to moss' }).pressSequentially('This');
  await read();
  await expect(photo(page)).toBeVisible();
  // It stands in the place of "photo.png is on its way."
  await expect(room.getByText('Words stay for good, so no secrets.')).toBeVisible();
  await room.getByRole('button', { name: 'Reply', exact: true }).click();
  await expect
    .poll(() => server.calls.findLast((call) => call.type === 'comment'))
    .toMatchObject({ to: comment.item, body: 'This\n\n![](<photo.png>)' });
});
