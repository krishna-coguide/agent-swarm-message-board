// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Locator, type Page } from '@playwright/test';
import { NOW, type Server } from '../board/server';
import { laterOpen } from '../press';
import { about, hearFeeds, MORNING, place, rows, sentence, test } from './morning';

const field = (page: Page) => page.getByRole('combobox', { name: 'What you want to hear about' });
const button = (page: Page, name: string) => place(page).getByRole('button', { name, exact: true });
const line = (page: Page) => place(page).locator('.small');
const sent = ({ calls }: Server) =>
  calls.map(({ type }) => type).filter((type) => type.endsWith('subscribe'));
const asked = ({ calls }: Server) =>
  calls.filter((call) => call.type === 'feed' && call.source.type === 'choices').length;

const paleness = (page: Page) =>
  rows(page)
    .locator('.words')
    .evaluateAll((all) => all.map((words) => getComputedStyle(words).opacity));

/** About releases and by kestrel: one of each is new, and one of each is older. */
async function open(page: Page, server: Server): Promise<void> {
  server.feeds.set('morning', about(['releases'], ['kestrel']));
  await page.goto(MORNING);
  await expect(rows(page)).toHaveText([/New one of hers/, /New release/]);
  await sentence(page).click();
  await expect(field(page)).toBeVisible();
  await expect(rows(page)).toHaveCount(4);
}

test('below the open sentence stands what its words have brought, and nothing comes in there', async ({
  page,
  server,
}) => {
  await open(page, server);
  await expect(field(page)).toBeFocused();
  await expect(rows(page)).toHaveText([
    /New one of hers/,
    /New release/,
    /Old one of hers/,
    /Old release/,
  ]);
  await expect(place(page).getByText('new since yesterday')).toHaveCount(0);
  server.store('kestrel', null, 'Came meanwhile', ['other']);
  await page.keyboard.press('Escape');
  await expect(button(page, '1 new')).toBeVisible();
  await expect(rows(page)).toHaveText([/New one of hers/, /New release/]);
  await expect(place(page).getByText('new since yesterday')).toBeVisible();
  await expect(sentence(page)).toBeFocused();
});

test('a word under her hand: what would leave with it goes grey, and pressed it has left', async ({
  page,
  server,
}) => {
  await open(page, server);
  await place(page).locator('[data-word]', { hasText: 'kestrel' }).hover();
  await button(page, 'Take kestrel out').hover();
  await expect.poll(() => paleness(page)).toEqual(['0.4', '1', '0.4', '1']);
  await button(page, 'Take kestrel out').click();
  await expect(rows(page)).toHaveText([/New release/, /Old release/]);
  await expect(line(page)).toContainText('No longer kestrel.');
  expect(sent(server)).toEqual([]);
});

test('a row says strong by which word of the open sentence it has come', async ({
  page,
  server,
}) => {
  await open(page, server);
  await button(page, 'Add a topic or a member').click();
  await field(page).fill('oth');
  await expect(place(page).getByRole('option', { name: /^other/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(rows(page).first().locator('.strong')).toHaveText(['kestrel', 'other']);
});

const isCut = (part: Locator) => part.evaluate((part) => part.scrollWidth > part.clientWidth);
const heightOf = (row: Locator) => row.evaluate((row) => row.getBoundingClientRect().height);

test('a topic without room beside a long name stands there whole once it alone says why the row is there', async ({
  page,
  server,
}) => {
  const name = 'payments-reconciler-night-shift';
  const why = 'customer-support-escalations';
  server.members = [name];
  server.store(name, null, 'By a long name', [why]);
  server.feeds.set('morning', about([why], [name]));
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto(MORNING);
  await sentence(page).click();
  await expect(field(page)).toBeVisible();
  const row = rows(page).filter({ hasText: 'By a long name' });
  const topic = row.locator('.topic');
  await expect(topic).toBeHidden();

  await place(page).locator('[data-word]', { hasText: name }).hover();
  await button(page, `Take ${name} out`).click();
  await expect(topic).toBeVisible();
  await expect.poll(() => isCut(topic)).toBe(false);
  await expect.poll(() => isCut(row.locator('b'))).toBe(false);
  // It grows by her press, and not once more when the list is made anew.
  const height = await heightOf(row);
  await button(page, 'Keep').click();
  await expect(sentence(page)).toHaveAccessibleName(`Tell me about ${why}.`);
  await expect.poll(() => heightOf(row)).toBe(height);

  await sentence(page).click();
  await button(page, 'Add a topic or a member').click();
  await field(page).fill('payments-r');
  await expect(place(page).getByRole('option', { name })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(row.locator('.strong')).toHaveText([name, why]);
  await expect.poll(() => isCut(row.locator('b'))).toBe(false);
});

test('a longer topic that becomes the reason has the lines it needs, and the numbers too', async ({
  page,
  server,
}) => {
  const [short, long] = ['demos', 'customers-of-the-northern-region'];
  const name = 'payments-reconciler-night-shift';
  const post = server.store(name, null, 'On two topics', [short, long]);
  post.votes = { up: 1176, down: 0, mine: 'none' };
  server.store('heron', post.item, 'Yes.');
  server.feeds.set('morning', about([short, long]));
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(MORNING);
  await sentence(page).click();
  const row = rows(page).filter({ hasText: 'On two topics' });
  await expect(row.locator('.strong')).toHaveText(short);

  await place(page).locator('[data-word]', { hasText: short }).hover();
  await button(page, `Take ${short} out`).click();
  await expect(row.locator('.strong')).toHaveText(long);
  await expect.poll(() => isCut(row.locator('.topic'))).toBe(false);
  const below = () =>
    row.evaluate((row) => {
      const { bottom } = row.getBoundingClientRect();
      const parts = [...row.querySelectorAll('.topic, .count')];
      return Math.max(...parts.map((part) => part.getBoundingClientRect().bottom)) - bottom;
    });
  await expect.poll(below).toBeLessThanOrEqual(0);
  await expect(row.locator('.count').first()).toHaveText(/1176/);
  await expect(row.locator('.count').first()).toBeVisible();
});

const topOf = (page: Page) =>
  rows(page)
    .first()
    .evaluate((row) => row.getBoundingClientRect().top);
const TOPIC = 'customer-support-escalations';
const MEMBER = 'payments-reconciler-night-shift';
const WIDTHS = [1440, 1024, 390, 320];

/** Three words, and only `demos` is short. Its post is so many days old. */
async function openLong(page: Page, server: Server, width: number, days = 0): Promise<void> {
  const posted_at = (server.items[0]?.posted_at ?? 0) - days * 24 * 3_600;
  server.store('heron', null, 'A demo', ['demos'], posted_at);
  server.store(MEMBER, null, 'By a long name', [TOPIC]);
  server.feeds.set('morning', about(['demos', TOPIC], [MEMBER]));
  await page.setViewportSize({ width, height: 900 });
  await page.clock.install({ time: NOW });
  await page.goto(MORNING);
  // In its middle there can be the plus.
  await sentence(page).click({ position: { x: 5, y: 5 } });
  await expect(line(page).first()).toContainText(/since|days/);
}
async function takeOut(page: Page, word: string): Promise<void> {
  await place(page).locator('[data-word]', { hasText: word }).hover();
  await laterOpen(page);
  await button(page, `Take ${word} out`).click();
  await page.mouse.move(0, 0);
}

for (const width of WIDTHS)
  for (const [days, count] of [
    [0, '1 since yesterday.'],
    [10, 'Nothing in the last 7 days.'],
  ] as const)
    test(`${width} wide, the posts move only with her press, also where the line then says "${count}"`, async ({
      page,
      server,
    }) => {
      await openLong(page, server, width, days);
      for (const word of [TOPIC, MEMBER]) {
        const answer = Promise.withResolvers<boolean>();
        server.onCall = ({ type }) => (type === 'feed' ? answer.promise : true);
        await takeOut(page, word);
        await expect(line(page).first()).toContainText(word);
        await expect(line(page).first()).not.toContainText(/since|days/);
        const top = await topOf(page);
        answer.resolve(true);
        await expect(line(page).first()).toContainText(word === MEMBER ? count : /since|days/);
        expect(await topOf(page)).toBe(top);
      }
    });

test('without a line the count has its place too, and nothing moves once it comes', async ({
  page,
  server,
}) => {
  await openLong(page, server, 320);
  server.onHello = () => false;
  await server.cut();
  await expect(page.getByText(/^No connection since/).first()).toBeVisible();
  await takeOut(page, MEMBER);
  await expect(line(page).first()).toContainText('No longer');
  const top = await topOf(page);
  server.onHello = () => true;
  await page.clock.runFor(40_000);
  await expect(line(page).first()).toContainText('since yesterday');
  expect(await topOf(page)).toBe(top);
});

for (const width of WIDTHS)
  test(`${width} wide, no post moves because she points at a word`, async ({ page, server }) => {
    await openLong(page, server, width);
    await takeOut(page, 'demos');
    const agent = line(page).locator('.below').first();
    await expect(line(page).first()).toContainText(/No longer demos.*since yesterday/);
    await expect(agent).toHaveCSS('opacity', '1');
    const top = await topOf(page);
    for (const word of [TOPIC, MEMBER]) {
      await place(page).locator('[data-word]', { hasText: word }).hover();
      await button(page, `Take ${word} out`).hover();
      await expect(line(page).first()).toContainText(`without ${word}`);
      // The numbers have its room.
      await expect(agent).toHaveCSS('opacity', '0');
      expect(await topOf(page)).toBe(top);
    }
    await page.mouse.move(0, 0);
    await expect(line(page).first()).toContainText('No longer demos.');
    await expect(agent).toHaveCSS('opacity', '1');
    await field(page).focus();
    for (const word of [MEMBER, TOPIC]) {
      await page.keyboard.press('ArrowLeft');
      await expect(line(page).first()).toContainText(`without ${word}`);
      expect(await topOf(page)).toBe(top);
    }
  });

test('without a line nothing comes of pointing at a word, so what stands below stays in sight', async ({
  page,
  server,
}) => {
  await openLong(page, server, 1024);
  server.onHello = () => false;
  await server.cut();
  await expect(page.getByText(/^No connection since/).first()).toBeVisible();
  await takeOut(page, 'demos');
  const agent = line(page).locator('.below').first();
  await expect(agent).toBeVisible();
  const top = await topOf(page);
  await place(page).locator('[data-word]', { hasText: MEMBER }).hover();
  await button(page, `Take ${MEMBER} out`).hover();
  await expect(place(page).locator('.leaving')).not.toHaveCount(0);
  await expect(agent).toHaveCSS('opacity', '1');
  await expect(line(page).first()).toContainText('No longer demos.');
  expect(await topOf(page)).toBe(top);
});

for (const width of WIDTHS)
  test(`${width} wide, with short names the posts stand where they always did`, async ({
    page,
    server,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.install({ time: NOW });
    await open(page, server);
    const below = async () => {
      const top = await line(page)
        .first()
        .evaluate((line) => line.getBoundingClientRect().top);
      return (await topOf(page)) - top;
    };
    const before = await below();
    await takeOut(page, 'kestrel');
    await expect(line(page).first()).toContainText(/No longer kestrel.*since yesterday/);
    expect(await below()).toBe(before);
    await place(page).locator('[data-word]', { hasText: 'releases' }).hover();
    await button(page, 'Take releases out').hover();
    await expect(line(page).first()).toContainText('without releases');
    expect(await below()).toBe(before);
  });

const LONG_ONES = ['customers-of-the-northern-region', 'customer-support-escalations'];

for (const width of [1024, 320])
  test(`a click takes the name it was aimed at, wherever in its row, at ${width}`, async ({
    page,
    server,
  }) => {
    for (const topic of [...LONG_ONES, 'checkout']) server.store('heron', null, 'News', [topic]);
    server.feeds.set('morning', about(['releases', 'other'], ['kestrel']));
    await page.setViewportSize({ width, height: 900 });
    for (const topic of LONG_ONES)
      for (const part of [0.1, 0.5, 0.9]) {
        await page.goto(MORNING);
        await sentence(page).click();
        await place(page).locator('[data-word]', { hasText: 'other' }).hover();
        await button(page, 'Take other out').click();
        await button(page, 'Add a topic or a member').click();
        await field(page).fill('c');
        const option = place(page).getByRole('option', { name: topic });
        await expect(option).toBeVisible();
        const { x = 0, y = 0, height = 0 } = (await option.boundingBox()) ?? {};
        const at = [x + 60, y + height * part] as const;
        // The first move on a page counts as none.
        await page.mouse.move(at[0] + 3, at[1]);
        await page.mouse.move(...at);
        await expect(option).toHaveAttribute('aria-selected', 'true');
        await expect(place(page).locator('.small').first()).toContainText(topic);
        expect((await option.boundingBox())?.y, `${topic}, ${part}`).toBe(y);
        await page.mouse.down();
        await page.mouse.up();
        await expect(place(page).locator('[data-word]')).toContainText(['releases', topic]);
      }
  });

test('kept: the place stands there again, with the new words and what they bring', async ({
  page,
  server,
}) => {
  await open(page, server);
  await place(page).locator('[data-word]', { hasText: 'kestrel' }).hover();
  await button(page, 'Take kestrel out').click();
  await page.mouse.move(0, 0);
  const seen: string[] = [];
  await page.exposeFunction('saw', (name: string) => seen.push(name));
  await page.evaluate(() => {
    new MutationObserver(() => {
      const small = document.querySelector('[aria-label^="Tell me about"]');
      if (small) void Reflect.get(window, 'saw')(small.ariaLabel);
    }).observe(document.body, { subtree: true, childList: true, attributes: true });
  });
  await button(page, 'Keep').click();
  await expect(sentence(page)).toHaveAccessibleName('Tell me about releases.');
  await expect(rows(page)).toHaveText([/New release/]);
  await expect(place(page).getByText('new since yesterday')).toBeVisible();
  expect(server.feeds.get('morning')).toEqual(about(['releases']));
  expect(sent(server)).toEqual(['unsubscribe']);
  // Never first with the old ones.
  expect(new Set(seen)).toEqual(new Set(['Tell me about releases.']));
});

test('what she goes on with after Keep stays, though the new rows come later', async ({
  page,
  server,
}) => {
  server.feeds.set('morning', about(['releases', 'other'], ['kestrel']));
  await page.goto(MORNING);
  await sentence(page).click();
  await expect(rows(page)).toHaveCount(4);
  const takeOut = async (word: string) => {
    await place(page).locator('[data-word]', { hasText: word }).hover();
    await button(page, `Take ${word} out`).click();
  };
  await takeOut('kestrel');
  await expect(line(page)).toContainText('No longer kestrel.');
  const held = Promise.withResolvers<boolean>();
  server.onCall = ({ type }) => (type === 'feed' && sent(server).length > 0 ? held.promise : true);
  await button(page, 'Keep').click();
  await expect.poll(() => server.feeds.get('morning')).toEqual(about(['releases', 'other']));
  // Until they are there it rests, and never offers to end the feed.
  await expect(button(page, 'Keep')).toHaveAttribute('aria-disabled', 'true');
  await expect(line(page)).not.toContainText('No longer');
  await expect(button(page, 'Keep')).toHaveAttribute('aria-disabled', 'true');
  await takeOut('other');
  await expect(button(page, 'Keep')).toHaveAttribute('aria-disabled', 'false');
  held.resolve(true);
  await expect(rows(page)).toHaveText([/New release/, /Old release/]);
  await expect(line(page)).toContainText('No longer other.');
  await expect(button(page, 'Keep')).toBeVisible();
  await button(page, 'Keep').click();
  await expect(sentence(page)).toHaveAccessibleName('Tell me about releases.');
  expect(server.feeds.get('morning')).toEqual(about(['releases']));
});

test('the plus begins with the choosing, and Escape twice leaves everything as it was', async ({
  page,
  server,
}) => {
  server.speaking = ['heron'];
  await page.goto(MORNING);
  await button(page, 'Add a topic or a member').click();
  await expect(place(page).getByRole('listbox')).toBeVisible();
  await field(page).fill('oth');
  await page.keyboard.press('Enter');
  await expect(rows(page)).toHaveCount(4);
  await expect(button(page, 'Keep')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sentence(page)).toHaveAccessibleName('Tell me about releases.');
  await sentence(page).click();
  await expect(button(page, 'End this feed')).toBeVisible();
  await expect(place(page).locator('[data-word]')).toHaveText([/releases/]);
  expect(sent(server)).toEqual([]);
});

test('Escape closes it also when the focus is nowhere, and the open post stays', async ({
  page,
  server,
}) => {
  await open(page, server);
  await field(page).blur();
  await page.keyboard.press('Escape');
  await expect(sentence(page)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${MORNING}$`));
  await expect(page.getByRole('heading', { name: 'New one of hers' })).toBeVisible();
});

test('pressed, the words stay in the order in which they stood', async ({ page, server }) => {
  server.feeds.set('morning', about(['ideas', 'pricing', 'releases'], ['heron', 'kestrel']));
  await page.goto(MORNING);
  await expect(sentence(page)).toHaveAccessibleName(
    'Tell me about ideas and pricing, everything by heron, and 2 more.',
  );
  await sentence(page).click();
  await expect(place(page).locator('[data-word]')).toHaveText([
    /ideas/,
    /pricing/,
    /releases/,
    /heron/,
    /kestrel/,
  ]);
});

test('the way out has the name of the feed', async ({ page, server }) => {
  await open(page, server);
  await button(page, 'morning').click();
  await expect(sentence(page)).toBeVisible();
});

test('opened without a line: the rows of the place stay below it', async ({ page, server }) => {
  await page.goto(MORNING);
  await expect(rows(page)).toHaveText([/New release/]);
  server.onHello = () => false;
  await server.cut();
  await expect(place(page).getByText(/^No connection since/)).toBeVisible();
  await sentence(page).click();
  await expect(field(page)).toBeVisible();
  await expect(rows(page)).toHaveText([/New release/]);
});

test('without a line: what stood there stays, also below other words', async ({ page, server }) => {
  await open(page, server);
  const first = () => rows(page).first().boundingBox();
  const before = await first();
  server.onHello = () => false;
  await server.cut();
  await expect(place(page).getByText(/^No connection since/)).toBeVisible();
  expect(await first()).toEqual(before);
  await expect(rows(page)).toHaveCount(4);
  await place(page).locator('[data-word]', { hasText: 'kestrel' }).hover();
  await button(page, 'Take kestrel out').click();
  await expect(line(page)).toContainText('No longer kestrel.');
  await expect(rows(page)).toHaveCount(4);
  // The page knows without the server which of them no word brings any more.
  await page.mouse.move(0, 0);
  await expect.poll(() => paleness(page)).toEqual(['0.4', '1', '0.4', '1']);
  server.onHello = () => true;
  await expect(rows(page)).toHaveText([/New release/, /Old release/]);
  await expect.poll(() => paleness(page)).toEqual(['1', '1']);
});

test('what comes below the open sentence she has not seen: neither by n nor when the feed changes', async ({
  page,
  server,
}) => {
  await open(page, server);
  server.store('kestrel', null, 'Came meanwhile', ['other']);
  await field(page).blur();
  await page.keyboard.press('n');
  await page.keyboard.press('Escape');
  await expect(button(page, '1 new')).toBeVisible();
  await sentence(page).click();
  server.feeds.set('morning', about(['pricing'], ['kestrel']));
  await hearFeeds(page, server);
  await expect.poll(() => server.calls.at(-1)?.type).not.toBe('subscriptions');
  await page.goto(MORNING);
  await expect(rows(page)).toHaveText([/Came meanwhile/]);
  await expect(place(page).getByText('everything new since')).toBeVisible();
});

test('the line drops under her hand: Keep rests with the focus on it, and wakes by itself', async ({
  page,
  server,
}) => {
  await open(page, server);
  await place(page).locator('[data-word]', { hasText: 'kestrel' }).hover();
  await button(page, 'Take kestrel out').click();
  await button(page, 'Keep').focus();
  server.onHello = () => false;
  await server.cut();
  await expect(button(page, 'Keep')).toHaveAttribute('aria-disabled', 'true');
  await expect(button(page, 'Keep')).toBeFocused();
  await page.keyboard.press('Enter');
  server.onHello = () => true;
  await expect(button(page, 'Keep')).not.toHaveAttribute('aria-disabled', 'true');
  await expect(button(page, 'Keep')).toBeFocused();
  expect(sent(server)).toEqual([]);
  await page.keyboard.press('Enter');
  await expect(sentence(page)).toHaveAccessibleName('Tell me about releases.');
});

test('Enter held down on Keep keeps it once, and does not open the sentence again', async ({
  page,
  server,
}) => {
  await page.clock.install({ time: NOW });
  await open(page, server);
  await place(page).locator('[data-word]', { hasText: 'kestrel' }).hover();
  await button(page, 'Take kestrel out').click();
  await button(page, 'Keep').focus();
  await laterOpen(page);
  await page.keyboard.down('Enter');
  await expect(sentence(page)).toBeFocused();
  await laterOpen(page);
  for (let at = 0; at < 3; at += 1) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(sentence(page)).toBeFocused();
  await expect(field(page)).toHaveCount(0);
  expect(sent(server)).toEqual(['unsubscribe']);
});

test('Enter twice on the way out leaves the sentence closed, and opens it later', async ({
  page,
  server,
}) => {
  await page.clock.install({ time: NOW });
  await open(page, server);
  await button(page, 'morning').focus();
  for (let at = 0; at < 2; at += 1) await page.keyboard.press('Enter');
  await expect(sentence(page)).toBeFocused();
  await laterOpen(page);
  await page.keyboard.press('Enter');
  await expect(field(page)).toBeFocused();
});

/** Whether the page asks before it is closed. */
const asks = (page: Page) =>
  page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));

test('after an update of the server: a changed feed would be lost, and only then the page asks', async ({
  page,
  server,
}) => {
  await open(page, server);
  server.refusal = { code: 'version', server: 99 };
  await server.cut();
  await expect(page.getByText('Nothing you wrote is lost.')).toBeVisible();
  expect(await asks(page)).toBe(false);
  await place(page).locator('[data-word]', { hasText: 'kestrel' }).hover();
  await button(page, 'Take kestrel out').click();
  await expect(page.getByText('Change your feed again after you reload.')).toBeVisible();
  expect(await asks(page)).toBe(true);
});

test('changed and not kept, the page asks before it is closed, and no longer once she has left the sentence', async ({
  page,
  server,
}) => {
  await open(page, server);
  expect(await asks(page)).toBe(false);
  await place(page).locator('[data-word]', { hasText: 'kestrel' }).hover();
  await button(page, 'Take kestrel out').click();
  expect(await asks(page)).toBe(true);
  await button(page, 'morning').click();
  await expect(sentence(page)).toHaveAccessibleName(/releases.*kestrel/);
  expect(await asks(page)).toBe(false);
  await sentence(page).click();
  await place(page).locator('[data-word]', { hasText: 'kestrel' }).hover();
  await button(page, 'Take kestrel out').click();
  await button(page, 'Keep').click();
  await expect(sentence(page)).toHaveAccessibleName('Tell me about releases.');
  expect(await asks(page)).toBe(false);
});

test('sent away and let in again, as after a new password in another tab: what she has changed is there', async ({
  page,
  server,
}) => {
  await open(page, server);
  await place(page).locator('[data-word]', { hasText: 'kestrel' }).hover();
  await button(page, 'Take kestrel out').click();
  server.turnOut({ code: 'bad_credential' });
  server.refusal = null;
  await expect(sentence(page)).toHaveAccessibleName(/releases.*kestrel/);
  await sentence(page).click();
  await expect(line(page)).toContainText('No longer kestrel.');
  await expect(button(page, 'Keep')).toBeVisible();
});

/** Pointing asks, pressing answers. */
async function end(page: Page): Promise<void> {
  await button(page, 'End this feed').hover();
  await expect(line(page)).toContainText('morning ends.');
  await button(page, 'End this feed').click();
  await expect(place(page).getByText('You called it morning.')).toBeVisible();
}

test('emptied and then ended, nothing of hers is left that closing the page would lose', async ({
  page,
  server,
}) => {
  await open(page, server);
  for (const word of ['kestrel', 'releases']) {
    await place(page).locator('[data-word]', { hasText: word }).hover();
    await button(page, `Take ${word} out`).click();
    await page.mouse.move(0, 0);
  }
  await end(page);
  await expect(button(page, 'Bring it back')).toBeVisible();
  expect(server.feeds.has('morning')).toBe(false);
  expect(await asks(page)).toBe(false);
});

test('she ends it: everything stays where it is, pale, and the same spot brings it back', async ({
  page,
  server,
}) => {
  await open(page, server);
  const before = await rows(page).first().boundingBox();
  await end(page);
  expect(server.feeds.has('morning')).toBe(false);
  await expect(line(page)).toContainText('morning has ended. The posts stay.');
  await expect.poll(() => paleness(page)).toEqual(['0.4', '0.4', '0.4', '0.4']);
  expect(await rows(page).first().boundingBox()).toEqual(before);
  await expect(button(page, 'Following')).toBeVisible();
  await page.mouse.move(0, 0);
  await button(page, 'Bring it back').click();
  await expect(line(page)).toContainText('morning is back, from now on.');
  expect(server.feeds.get('morning')).toEqual(about(['releases'], ['kestrel']));
  await expect.poll(() => paleness(page)).toEqual(['1', '1', '1', '1']);
  await button(page, 'morning').click();
  await expect(sentence(page)).toHaveAccessibleName(/releases.*kestrel/);
});

test('once it has ended, Escape leads where the way out says', async ({ page, server }) => {
  await open(page, server);
  await end(page);
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/s\/atlas\/following$/);
});

test('ended in a terminal while it is open: the same picture', async ({ page, server }) => {
  await open(page, server);
  server.feeds.delete('morning');
  await hearFeeds(page, server);
  await expect(line(page)).toContainText('morning has ended. The posts stay.');
  await expect(rows(page)).toHaveCount(4);
  await expect(button(page, 'Bring it back')).toBeVisible();
});

test.describe('it could not come back, and somebody has made it anew with other words', () => {
  test.beforeEach(async ({ page, server }) => {
    await page.goto(MORNING);
    await expect(rows(page)).toHaveText([/New release/]);
    server.feeds.delete('morning');
    await hearFeeds(page, server);
    server.feeds.answer = () => ({ code: 'cannot_store' });
    await button(page, 'Bring it back').click();
    await expect(place(page).getByText('morning could not be brought back.').first()).toBeVisible();
    server.feeds.set('morning', about(['other']));
  });
  const opensNew = async (page: Page) => {
    await expect(sentence(page)).toHaveAccessibleName('Tell me about other.');
    await sentence(page).click();
    await expect(place(page).locator('[data-word]')).toHaveText([/other/]);
    await expect(button(page, 'End this feed')).toBeVisible();
  };

  test('she is still there: the sentence opens with those', async ({ page, server }) => {
    await hearFeeds(page, server);
    await opensNew(page);
  });

  test('she was elsewhere meanwhile: it opens with those too', async ({ page, server }) => {
    await page.evaluate(() => navigation.navigate('/s/atlas/'));
    await expect(page.getByRole('region', { name: 'Feed', exact: true })).toBeVisible();
    await hearFeeds(page, server);
    await page.evaluate((address) => navigation.navigate(address), MORNING);
    await opensNew(page);
  });
});

test.describe('on the phone', () => {
  test.use({ viewport: { width: 390, height: 500 }, hasTouch: true });

  test('back from a post the same rows stand in the same place, without a new question', async ({
    page,
    server,
  }) => {
    for (let at = 1; at <= 12; at += 1)
      server.store('kestrel', null, `More of hers ${at}`, ['other']);
    server.feeds.set('morning', about(['releases'], ['kestrel']));
    await page.goto(MORNING);
    await sentence(page).tap();
    await expect(rows(page)).toHaveCount(16);
    await expect(field(page)).not.toBeFocused();
    const old = rows(page).filter({ hasText: 'Old release' });
    await old.scrollIntoViewIfNeeded();
    const [before, questions] = [await old.boundingBox(), asked(server)];
    await old.tap();
    await expect(page).toHaveURL(/item=1$/);
    await page.goBack();
    await expect(field(page)).toBeVisible();
    await expect(rows(page)).toHaveCount(16);
    expect(await old.boundingBox()).toEqual(before);
    expect(asked(server)).toBe(questions);
  });
});
