// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Locator, type Page } from '@playwright/test';
import { NOW, type Server } from '../board/server';
import { laterOpen, loadAnew } from '../press';
import { about, hearFeeds, test } from './morning';

const FOLLOWING = '/s/atlas/following';
const place = (page: Page) => page.getByRole('region', { name: 'Following', exact: true });
const rows = (page: Page) => place(page).locator('.rows a[data-item]');
const button = (page: Page, name: string) => place(page).getByRole('button', { name, exact: true });
const sentence = (page: Page) => place(page).getByRole('button', { name: /^Tell me about/ });
const field = (page: Page) => page.getByRole('combobox', { name: 'What you want to hear about' });
const words = (page: Page) => place(page).locator('[data-word]');
const end = (page: Page) => place(page).getByText('That is everything new since yesterday.');
const paleness = (page: Page) =>
  rows(page)
    .locator('.words')
    .evaluateAll((all) => all.map((words) => getComputedStyle(words).opacity));
const sent = ({ calls }: Server) =>
  calls.map(({ type }) => type).filter((type) => type.endsWith('subscribe'));

/** Yesterday she had read as far as the second one. */
async function open(page: Page, server: Server, follows = about(['releases'], ['kestrel'])) {
  server.feeds.set('following', follows);
  await page.addInitScript(
    ([key, mark]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, mark);
    },
    [
      'of/atlas/dana/opened/subscription/following',
      JSON.stringify({
        item: 2,
        posted_at: server.items[1]?.posted_at,
        looked: NOW - 24 * 3_600_000,
      }),
    ] as const,
  );
  await page.goto(FOLLOWING);
}
const takeOut = async (page: Page, word: string) => {
  await words(page).filter({ hasText: word }).hover();
  await button(page, `Take ${word} out`).click();
  await page.mouse.move(0, 0);
};

test('below the untouched sentence the list stays whole, and her first change makes it a question', async ({
  page,
  server,
}) => {
  await open(page, server);
  await expect(rows(page)).toHaveText([/New one of hers/, /New release/]);
  await sentence(page).click();
  await expect(field(page)).toBeFocused();
  await expect(words(page)).toHaveText([/releases/, /kestrel/]);
  await expect(rows(page)).toHaveText([/New one of hers/, /New release/]);
  await expect(end(page)).toBeVisible();
  // What would leave with a word goes pale in it too.
  await words(page).filter({ hasText: 'kestrel' }).hover();
  await button(page, 'Take kestrel out').hover();
  await expect.poll(() => paleness(page)).toEqual(['0.4', '1']);
  await page.mouse.move(0, 0);
  await expect.poll(() => paleness(page)).toEqual(['1', '1']);
  // It lives.
  server.store('heron', null, 'Newest release', ['releases']);
  await button(page, '1 new').click();
  await expect(rows(page)).toHaveText([/Newest release/, /New one of hers/, /New release/]);
  await takeOut(page, 'kestrel');
  await expect(rows(page)).toHaveText([/Newest release/, /New release/, /Old release/]);
  await expect(end(page)).toHaveCount(0);
  await button(page, 'Add a topic or a member').click();
  await field(page).fill('kes');
  await expect(place(page).getByRole('option', { name: /kestrel/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(end(page)).toBeVisible();
  await expect(rows(page)).toHaveText([/Newest release/, /New one of hers/, /New release/]);
  expect(sent(server)).toEqual([]);
});

test('it opens with what she follows now, and the list becomes the same', async ({
  page,
  server,
}) => {
  await open(page, server, about(['releases']));
  await expect(rows(page)).toHaveText([/New release/]);
  server.feeds.set('following', about(['releases'], ['kestrel']));
  await server.cut();
  await expect(button(page, '1 new')).toBeVisible();
  await expect(sentence(page)).toHaveAccessibleName('Tell me about releases.');
  await sentence(page).click();
  await expect(words(page)).toHaveText([/releases/, /kestrel/]);
  await expect(rows(page)).toHaveText([/New one of hers/, /New release/]);
  await expect(end(page)).toBeVisible();
});

test('untouched, it goes along when the list is made anew with other words', async ({
  page,
  server,
}) => {
  await open(page, server, about(['releases']));
  await expect(rows(page)).toHaveText([/New release/]);
  await sentence(page).click();
  await expect(words(page)).toHaveText([/releases/]);
  server.feeds.set('following', about(['releases'], ['kestrel']));
  await server.cut();
  await button(page, '1 new').click();
  await expect(rows(page)).toHaveText([/New one of hers/, /New release/]);
  await expect(words(page)).toHaveText([/releases/, /kestrel/]);
  await expect(end(page)).toBeVisible();
});

test('nor does it stay behind when she comes back to the tab', async ({ page, server }) => {
  await open(page, server, about(['releases']));
  await sentence(page).click();
  await expect(words(page)).toHaveText([/releases/]);
  for (const [authors, titles] of [
    [['kestrel'], [/New one of hers/, /New release/]],
    [[], [/New release/]],
  ] as const) {
    server.feeds.set('following', about(['releases'], [...authors]));
    await hearFeeds(page, server);
    await expect(rows(page)).toHaveText([...titles]);
    await expect(words(page)).toHaveCount(1 + authors.length);
    await expect(end(page)).toBeVisible();
  }
});

test('without a line the sentence of many things does not wait, and stays as it stood', async ({
  page,
  server,
}) => {
  server.store('pip', null, 'New price', ['pricing']);
  server.feeds.set('following', MANY);
  await page.goto('/s/atlas/topic/releases');
  await expect(page.getByRole('heading', { name: 'releases', exact: true })).toBeVisible();
  await hearFeeds(page, server);
  const held = Promise.withResolvers<boolean>();
  server.onCall = (call) =>
    call.type === 'feed' && call.source.type === 'choices' ? held.promise : true;
  await page.evaluate((address) => navigation.navigate(address), FOLLOWING);
  await expect(place(page).getByRole('heading', { name: 'Following' })).toBeVisible();
  server.onHello = () => false;
  await server.cut();
  await expect(sentence(page)).toBeVisible();
  const stood = (await sentence(page).getAttribute('aria-label')) ?? '';
  expect(stood).not.toBe('');
  server.onHello = () => true;
  held.resolve(true);
  await expect(rows(page).first()).toBeVisible();
  await expect(sentence(page)).toHaveAccessibleName(stood);
});

test('what she has taken out she still follows: the line says so, also when she comes back to it', async ({
  page,
  server,
}) => {
  const line = place(page).locator('.small p');
  await open(page, server);
  await sentence(page).click();
  await expect(line).not.toContainText('You still follow');
  await takeOut(page, 'kestrel');
  await expect(line).toContainText('You still follow kestrel. 2 since yesterday');
  // Followed since, so she has not taken it out.
  server.feeds.set('following', about(['releases', 'other'], ['kestrel']));
  await loadAnew(page);
  await sentence(page).click();
  await expect(words(page)).toHaveText([/releases/]);
  await expect(line).toContainText('You still follow kestrel. 2');
  await button(page, 'kestrel').click();
  await expect(words(page)).toHaveText([/releases/, /other/, /kestrel/]);
  await expect(line).not.toContainText('You still follow');
  await expect(rows(page).filter({ hasText: 'New one of hers' })).toBeVisible();
});

test('beside the strip "/" searches from here too, and Escape leads back to what she has begun', async ({
  page,
  server,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await open(page, server);
  await sentence(page).click();
  await takeOut(page, 'kestrel');
  await page.getByLabel('Call it').fill('ships');
  await page.getByLabel('Call it').blur();
  await page.keyboard.press('/');
  const search = page.locator('section.list').getByRole('combobox', { name: 'Search' });
  await expect(search).toBeFocused();
  await expect(page).toHaveURL('/s/atlas/');
  await page.keyboard.type('new');
  await expect(search).toHaveValue('new');
  await expect(page).toHaveURL(/\?words=new$/);
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(FOLLOWING);
  await expect(rows(page).filter({ hasText: 'New one of hers' })).toBeVisible();
  await sentence(page).click();
  await expect(words(page)).toHaveText([/releases/]);
  await expect(page.getByLabel('Call it')).toHaveValue('ships');
  await expect(place(page).locator('.small p')).toContainText('You still follow kestrel.');
});

test('she stops following it elsewhere: the line says no more of it', async ({ page, server }) => {
  await open(page, server);
  await sentence(page).click();
  await takeOut(page, 'kestrel');
  const still = place(page).locator('.small p').getByText('You still follow');
  await expect(still).toBeVisible();
  server.feeds.set('following', about(['releases']));
  await hearFeeds(page, server);
  await expect(still).toHaveCount(0);
});

test('below her changed sentence nothing moves, whatever comes and whatever she follows by now', async ({
  page,
  server,
}) => {
  await open(page, server, about(['releases', 'other'], ['kestrel']));
  await sentence(page).click();
  await takeOut(page, 'kestrel');
  await expect(place(page).locator('.small p')).toContainText('These would have come.');
  // No list of hers is made of just these.
  const words = JSON.stringify(about(['releases', 'other']));
  const asked = () =>
    server.calls.filter((call) => {
      if (call.type !== 'feed' || call.source.type !== 'choices') return false;
      const { topics, authors } = call.source;
      return JSON.stringify(about(topics, authors)) === words;
    }).length;
  const before = asked();
  expect(before).toBeGreaterThan(0);
  server.store('pip', null, 'Newest release', ['releases']);
  server.feeds.set('following', about(['releases', 'other', 'pricing']));
  await hearFeeds(page, server);
  await expect(place(page).getByText('You still follow')).toHaveCount(0);
  await expect(rows(page).filter({ hasText: 'Newest release' })).toHaveCount(0);
  // By then the list behind it is another one.
  await button(page, 'Following').click();
  await expect(rows(page).first()).toHaveText(/Newest release/);
  expect(asked()).toBe(before);
});

test('what came in while she pointed at a word is there when she takes it out', async ({
  page,
  server,
}) => {
  await open(page, server);
  await sentence(page).click();
  await words(page).filter({ hasText: 'kestrel' }).hover();
  await button(page, 'Take kestrel out').hover();
  await expect.poll(() => paleness(page)).toContain('0.4');
  // The feed becomes another one and then the same again, and its list comes anew each time.
  server.store('pip', null, 'Newest release', ['releases']);
  for (const topics of [['releases', 'other'], ['releases']]) {
    server.feeds.set('following', about(topics, ['kestrel']));
    await hearFeeds(page, server);
    await expect(words(page)).toHaveCount(topics.length + 1);
  }
  await expect(rows(page)).toHaveText([/Newest release/, /New one of hers/, /New release/]);
  await takeOut(page, 'kestrel');
  await expect(rows(page)).toHaveText([/Newest release/, /New release/, /Old release/]);
});

test('she has opened a post since she pressed Keep: she stays there, and the sentence has closed', async ({
  page,
  server,
}) => {
  await open(page, server);
  await sentence(page).click();
  await takeOut(page, 'kestrel');
  await page.getByLabel('Call it').fill('ships');
  await expect(rows(page).filter({ hasText: 'Old release' })).toBeVisible();
  const held = Promise.withResolvers<boolean>();
  server.onCall = ({ type }) => (type === 'subscribe' ? held.promise : true);
  await button(page, 'Keep').click();
  await rows(page).filter({ hasText: 'Old release' }).click();
  await expect(page).toHaveURL(/following\?item=1$/);
  held.resolve(true);
  await expect(sentence(page)).toHaveAccessibleName(/releases.*kestrel/);
  await expect(page).toHaveURL(/following\?item=1$/);
  expect(server.feeds.get('ships')).toEqual(about(['releases']));
});

test('kept under a name: she is led to it, and what she follows is as it was', async ({
  page,
  server,
}) => {
  await open(page, server);
  await sentence(page).click();
  await takeOut(page, 'kestrel');
  await page.getByLabel('Call it').fill('ships');
  await button(page, 'Keep').click();
  await expect(page).toHaveURL(/\/s\/atlas\/feed\/ships$/);
  await expect(page.getByRole('heading', { name: 'ships', exact: true })).toBeVisible();
  expect(server.feeds.get('ships')).toEqual(about(['releases']));
  expect(server.feeds.get('following')).toEqual(about(['releases'], ['kestrel']));
  await page.goBack();
  await sentence(page).click();
  await expect(words(page)).toHaveText([/releases/, /kestrel/]);
});

test('one that she has begun opens again as she left it', async ({ page, server }) => {
  await open(page, server);
  await sentence(page).click();
  await takeOut(page, 'kestrel');
  await button(page, 'Following').click();
  await expect(sentence(page)).toHaveAccessibleName(/releases.*kestrel/);
  await expect(rows(page)).toHaveText([/New one of hers/, /New release/]);
  await loadAnew(page);
  await sentence(page).click();
  await expect(words(page)).toHaveText([/releases/]);
});

const MANY = about(['quiet', 'other', 'pricing', 'releases'], ['heron', 'kestrel']);

test('of many things those heard last stand there, and "more" begins an empty sentence', async ({
  page,
  server,
}) => {
  server.store('pip', null, 'New price', ['pricing']);
  await open(page, server, MANY);
  await expect(sentence(page)).toHaveAccessibleName(
    'Tell me about pricing and other, everything by kestrel, and 3 more.',
  );
  // Never under her eyes.
  server.store('heron', null, 'Newest release', ['releases']);
  await expect(button(page, '1 new')).toBeVisible();
  await expect(sentence(page)).toHaveAccessibleName(/pricing and other, everything by kestrel/);
  await button(page, '1 new').click();
  await expect(sentence(page)).toHaveAccessibleName(/releases and pricing, everything by heron/);
  await button(page, '3 more').click();
  await expect(words(page)).toHaveCount(0);
  await expect(place(page).getByRole('option')).toHaveCount(6);
});

test('pressed, the words stay in the order in which they stood, and new ones come behind them', async ({
  page,
  server,
}) => {
  server.store('pip', null, 'New price', ['pricing']);
  await open(page, server, MANY);
  await expect(sentence(page)).toHaveAccessibleName(/pricing and other, everything by kestrel/);
  // Not on "3 more", which lies in it.
  await sentence(page).click({ position: { x: 4, y: 4 } });
  const topics = [/pricing/, /other/, /releases/, /quiet/];
  const authors = [/kestrel/, /heron/];
  await expect(words(page)).toHaveText([...topics, ...authors]);
  server.feeds.set('following', { ...MANY, topics: ['alpha', ...MANY.topics] });
  await hearFeeds(page, server);
  await expect(words(page)).toHaveText([...topics, /alpha/, ...authors]);
});

test('four things are all named, and those heard last stand first', async ({ page, server }) => {
  server.store('pip', null, 'New price', ['pricing']);
  await open(page, server, { ...MANY, authors: [] });
  await expect(sentence(page)).toHaveAccessibleName(
    'Tell me about pricing, other, releases and quiet.',
  );
  await sentence(page).click();
  await expect(words(page)).toHaveText([/pricing/, /other/, /releases/, /quiet/]);
});

test('Keep is refused while she is at a post: words and reason are there when she comes back', async ({
  page,
  server,
}) => {
  await open(page, server);
  await sentence(page).click();
  await takeOut(page, 'kestrel');
  await page.getByLabel('Call it').fill('ships');
  await expect(rows(page).filter({ hasText: 'Old release' })).toBeVisible();
  const held = Promise.withResolvers<boolean>();
  server.onCall = ({ type }) => (type === 'subscriptions' ? held.promise : true);
  await button(page, 'Keep').click();
  await rows(page).filter({ hasText: 'Old release' }).click();
  await expect(page).toHaveURL(/following\?item=1$/);
  server.onHello = () => false;
  held.resolve(false);
  await server.cut();
  await expect(page.getByText(/^No connection since/).first()).toBeVisible();
  // Another tab was faster with the name.
  server.feeds.set('ships', about(['pricing']));
  server.onCall = () => true;
  server.onHello = () => true;
  await expect(place(page).getByText('There is a ships already.').first()).toBeAttached();
  await page.goBack();
  await expect(page).toHaveURL(/following$/);
  await expect(words(page)).toHaveText([/releases/]);
  await expect(page.getByLabel('Call it')).toHaveValue('ships');
  await expect(place(page).locator('.small')).toContainText('There is a ships already.');
  expect(server.feeds.get('ships')).toEqual(about(['pricing']));
});

test('until it is known who was heard last, the sentence of many things is not seen', async ({
  page,
  server,
}) => {
  server.store('pip', null, 'New price', ['pricing']);
  server.feeds.set('following', MANY);
  await page.goto('/s/atlas/topic/releases');
  await expect(page.getByRole('heading', { name: 'releases', exact: true })).toBeVisible();
  await hearFeeds(page, server);
  const held = Promise.withResolvers<boolean>();
  server.onCall = (call) =>
    call.type === 'feed' && call.source.type === 'choices' ? held.promise : true;
  await page.evaluate((address) => navigation.navigate(address), FOLLOWING);
  await expect(place(page).getByRole('heading', { name: 'Following' })).toBeVisible();
  await expect(place(page).getByText('Tell me about').first()).toBeHidden();
  held.resolve(true);
  await expect(sentence(page)).toHaveAccessibleName(/pricing and other, everything by kestrel/);
});

test('their order stays when more rows come in below', async ({ page, server }) => {
  server.store('pip', null, 'New price', ['pricing']);
  // By the first row nobody of those she follows has been heard yet.
  server.mostRows = 1;
  await open(page, server, MANY);
  await expect(rows(page)).toHaveText([/New price/, /New one of hers/, /New release/]);
  await expect(sentence(page)).toHaveAccessibleName(/pricing and other, everything by heron/);
});

/** What of it stands on each line, and how far the last letter of any of them reaches. */
const linesOf = (word: Locator) =>
  word.evaluate((word) => {
    const lines: string[] = [];
    let [last, right] = [-Infinity, 0];
    const texts = document.createTreeWalker(word, NodeFilter.SHOW_TEXT);
    for (let text = texts.nextNode(); text; text = texts.nextNode())
      for (let at = 0; at < (text.nodeValue ?? '').length; at += 1) {
        const range = new Range();
        range.setStart(text, at);
        range.setEnd(text, at + 1);
        const letter = range.getBoundingClientRect();
        const said = range.toString();
        if (letter.width === 0 || !/[a-z0-9-]/.test(said)) continue;
        if (letter.top > last + 10) lines.push('');
        last = letter.top;
        right = Math.max(right, letter.right);
        lines.push(`${lines.pop() ?? ''}${said}`);
      }
    return { lines, right };
  });

for (const width of [1440, 1024, 820, 360])
  test(`at ${width} a name without a hyphen stays in the column, and breaks at the same letter once it is open`, async ({
    page,
    server,
  }) => {
    const name = 'reconciliationofpaymentsovernigh';
    await page.setViewportSize({ width, height: 800 });
    await open(page, server, about(['releases', name], ['kestrel']));
    const edge = await place(page).evaluate((list) => list.getBoundingClientRect().right);
    const closed = await linesOf(place(page).locator('.sentence b', { hasText: name }));
    expect(closed.lines.join('')).toBe(name);
    expect(closed.right).toBeLessThan(edge);
    await sentence(page).click({ position: { x: 5, y: 5 } });
    await expect(words(page)).toHaveCount(3);
    expect((await linesOf(words(page).filter({ hasText: name }))).lines).toEqual(closed.lines);
  });

test('at nineteen her feeds stand below it, and behind them nothing comes in unseen', async ({
  page,
  server,
}) => {
  for (let at = 2; at <= 19; at += 1) server.feeds.set(`feed-${at}`, about(['quiet']));
  await open(page, server);
  await expect(rows(page)).toHaveText([/New one of hers/, /New release/]);
  await sentence(page).click();
  await expect(place(page).getByRole('list', { name: 'Your feeds' })).toBeVisible();
  server.store('heron', null, 'Newest release', ['releases']);
  await field(page).blur();
  await page.keyboard.press('n');
  await page.keyboard.press('Escape');
  await expect(button(page, '1 new')).toBeVisible();
  await expect(rows(page)).toHaveText([/New one of hers/, /New release/]);
});

for (const [what, count, follows] of [
  ['nineteen', 19, about(['releases'])],
  ['twenty', 20, null],
] as const)
  for (const how of ['by pointer', 'by keyboard', 'its answer lost', 'refused'] as const)
    test(`the last of ${what} feeds ends, ${how}: no row leaves the list for it, and hers stays under her hand`, async ({
      page,
      server,
    }) => {
      await page.clock.install({ time: NOW });
      for (let at = 2; at <= count; at += 1) server.feeds.set(`feed-${at}`, about(['quiet']));
      if (follows) {
        await open(page, server, follows);
        await sentence(page).click({ position: { x: 5, y: 5 } });
      } else await page.goto(FOLLOWING);
      const row = place(page)
        .getByRole('list', { name: 'Your feeds' })
        .getByRole('listitem')
        .filter({ hasText: 'feed-9' });
      await expect(row).toBeVisible();
      await place(page)
        .locator('.rows')
        .evaluate((list) => {
          list.scrollTop = list.scrollHeight;
        });
      const gone = await place(page).evaluateHandle((list) => {
        const gone: string[] = [];
        new MutationObserver((changes) => {
          for (const { removedNodes } of changes)
            for (const node of removedNodes)
              if (node instanceof Element && (node.matches('li') || node.querySelector('li')))
                gone.push(node.textContent);
        }).observe(list, { childList: true, subtree: true });
        return gone;
      });
      let isLost = how === 'its answer lost';
      server.onAnswer = ({ type }) => {
        if (type !== 'unsubscribe' || !isLost) return true;
        isLost = false;
        return false;
      };
      if (how === 'refused') server.feeds.answer = () => ({ code: 'cannot_store' });
      await page.mouse.move(1, 1);
      const ends = row.getByRole('button', { name: 'End it' });
      if (how === 'by keyboard') {
        // By Tab, or it would not count as come by keyboard after a press of the mouse.
        await ends.focus();
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Tab');
      }
      await laterOpen(page);
      if (how !== 'by keyboard') await row.hover();
      const top = (await row.boundingBox())?.y;
      if (how === 'by keyboard') await page.keyboard.press('Enter');
      else await ends.click();
      const said = how === 'refused' ? 'feed-9 is still there.' : 'feed-9 has ended.';
      const line = place(page).locator('.small').first();
      await expect.poll(() => isLost).toBe(false);
      // Without a line the page waits before it looks for one again.
      await expect(async () => {
        if (how === 'its answer lost') await page.clock.runFor(1_000);
        await expect(line).toContainText(said, { timeout: 100 });
      }).toPass();
      const word = how === 'refused' ? 'End it' : 'Bring it back';
      const button = row.getByRole('button', { name: word });
      await expect(button).toBeVisible();
      if (how === 'by keyboard') await expect(button).toBeFocused();
      expect(await gone.evaluate((gone) => gone)).toEqual([]);
      expect((await row.boundingBox())?.y).toBe(top);
    });

test('twenty from the terminal and nothing followed: there are only her feeds, and she can end one', async ({
  page,
  server,
}) => {
  await page.clock.install({ time: NOW });
  server.speaking = ['heron'];
  for (let at = 2; at <= 20; at += 1) server.feeds.set(`feed-${at}`, about(['quiet']));
  await page.goto('/s/atlas/topic/releases');
  await page.getByRole('link', { name: 'Following', exact: true }).click();
  const feeds = place(page).getByRole('list', { name: 'Your feeds' });
  await expect(feeds.getByRole('listitem')).toHaveCount(20);
  await expect(place(page).getByRole('heading', { name: 'Following' })).toBeVisible();
  await expect(place(page).locator('.small').first()).toHaveText(
    /^\s*You have 20 feeds with a name, and there is no room for more\.\s*End one, and there is room to follow\.\s*$/,
  );
  await expect(field(page)).toHaveCount(0);
  const row = feeds.getByRole('listitem').filter({ hasText: 'feed-7' });
  const line = place(page).locator('.small').first();
  const press = async (name: string) => {
    await laterOpen(page);
    await row.hover();
    await row.getByRole('button', { name }).click();
  };
  // The first move on a page counts as none.
  await page.mouse.move(1, 1);
  await press('End it');
  await expect(line).toHaveText(/^\s*feed-7 has ended\. The posts stay\.\s*$/);
  expect(server.feeds.has('feed-7')).toBe(false);
  // She can take that back, and nothing else comes until she has gone.
  await press('Bring it back');
  await expect(line).toContainText('feed-7 is back, from now on.');
  expect(server.feeds.has('feed-7')).toBe(true);
  await page.mouse.move(1, 1);
  await press('End it');
  await expect(line).toContainText('feed-7 has ended.');
  await expect(feeds.getByRole('listitem')).toHaveCount(20);
  await expect(field(page)).toHaveCount(0);
  await page.goBack();
  await page.goForward();
  await expect(place(page).getByRole('listbox')).toBeVisible();
});

test('two of the twenty end in the terminal while she looks: her feeds stay, and only the line goes', async ({
  page,
  server,
}) => {
  for (let at = 2; at <= 20; at += 1) server.feeds.set(`feed-${at}`, about(['quiet']));
  await page.goto(FOLLOWING);
  const feeds = place(page).getByRole('list', { name: 'Your feeds' });
  const line = place(page).locator('.small').first();
  await expect(line).toContainText('there is no room for more.');
  const before = await feeds.boundingBox();
  for (const [name, left] of [
    ['feed-20', 19],
    ['feed-19', 18],
  ] as const) {
    server.feeds.delete(name);
    await hearFeeds(page, server);
    await expect(feeds.getByRole('listitem')).toHaveCount(left);
    await expect(line).toHaveText('');
  }
  expect((await feeds.boundingBox())?.y).toBe(before?.y);
  await expect(field(page)).toHaveCount(0);
});

test('twenty from the terminal after she has begun one: hers stands there, and has its place after two', async ({
  page,
  server,
}) => {
  await page.clock.install({ time: NOW });
  for (let at = 2; at <= 20; at += 1) server.feeds.set(`feed-${at}`, about(['quiet']));
  await page.addInitScript(
    (begun) => {
      if (!localStorage.getItem('was here')) localStorage.setItem('of/atlas/dana/sentence', begun);
      localStorage.setItem('was here', 'yes');
    },
    JSON.stringify({ wants: about(['releases']), called: 'ships', from: about([]) }),
  );
  await page.goto(FOLLOWING);
  await expect(words(page)).toHaveText([/releases/]);
  const line = place(page).locator('.small').first();
  await expect(line).toContainText('End two, and this one has its place.');
  await page.mouse.move(1, 1);
  for (const name of ['feed-7', 'feed-8']) {
    const row = place(page).getByRole('listitem').filter({ hasText: name });
    await laterOpen(page);
    await row.hover();
    await row.getByRole('button', { name: 'End it' }).click();
    await expect(line).toContainText(`${name} has ended.`);
  }
  await expect(page.getByLabel('Call it')).toHaveValue('ships');
  await expect(button(page, 'Keep')).toBeVisible();
});

test('she follows nothing singly: the sentence stands open with the names, and leads out again', async ({
  page,
  server,
}) => {
  server.speaking = ['heron'];
  await page.goto('/s/atlas/topic/releases');
  await expect(page.getByRole('heading', { name: 'releases', exact: true })).toBeVisible();
  await page.evaluate((address) => navigation.navigate(address), FOLLOWING);
  await expect(place(page).getByRole('listbox')).toBeVisible();
  await expect(page.getByText('Nothing at this address')).toHaveCount(0);
  // Its heading leads to where she is.
  await page.getByRole('link', { name: 'Following', exact: true }).click();
  await expect(place(page).getByRole('listbox')).toBeVisible();
  await button(page, 'releases').click();
  await expect(page).toHaveURL(/topic\/releases$/);
});

for (const way of ['by the address', 'by the side', 'by the side with Enter'])
  test(`she follows nothing and comes ${way}: she can type at once`, async ({ page, server }) => {
    server.speaking = ['heron'];
    if (way === 'by the address') await page.goto(FOLLOWING);
    else {
      await page.goto('/s/atlas/topic/releases');
      const lead = page.getByRole('link', { name: 'Following', exact: true });
      if (way === 'by the side') await lead.click();
      else await lead.press('Enter');
    }
    await expect(field(page)).toBeFocused();
    await page.keyboard.type('cus');
    await expect(field(page)).toHaveValue('cus');
    await expect(page).toHaveURL(FOLLOWING);
  });

test('she follows nothing, and types elsewhere before that is known: the caret stays there', async ({
  page,
  server,
}) => {
  server.speaking = ['heron'];
  const held = Promise.withResolvers<boolean>();
  server.onCall = ({ type }) => (type === 'subscriptions' ? held.promise : true);
  await page.goto(FOLLOWING);
  const search = page.getByRole('combobox', { name: 'Search' });
  await search.click();
  held.resolve(true);
  await expect(place(page).getByRole('listbox')).toBeVisible();
  await expect(search).toBeFocused();
});

for (const [what, width] of [
  ['phone', 390],
  ['tablet', 1180],
] as const)
  test.describe(`on a ${what}`, () => {
    test.use({ viewport: { width, height: 820 }, hasTouch: true, isMobile: true });

    test('she follows nothing: no keyboard comes until she asks for it', async ({
      page,
      server,
    }) => {
      server.speaking = ['heron'];
      await page.goto(FOLLOWING);
      await expect(place(page).getByRole('listbox')).toBeVisible();
      await expect(field(page)).not.toBeFocused();
      await place(page).locator('.sentence').tap();
      await expect(field(page)).toBeFocused();
    });
  });

test('the last thing she follows is taken back while she is there: all of it stays', async ({
  page,
  server,
}) => {
  await open(page, server);
  await expect(rows(page)).toHaveText([/New one of hers/, /New release/]);
  server.feeds.delete('following');
  await hearFeeds(page, server);
  await expect(rows(page)).toHaveText([/New one of hers/, /New release/]);
  await expect(sentence(page)).toHaveAccessibleName(/releases.*kestrel/);
  await expect(place(page).getByText('has ended')).toHaveCount(0);
});

test('signing out names a feed only once she has begun one', async ({ page, server }) => {
  await open(page, server);
  await sentence(page).click();
  await expect(words(page)).toHaveCount(2);
  const signOut = async () => {
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByText(/^You need your password/)).toBeVisible();
  };
  const cleared = page.getByText('Signing out clears the feed you have begun.');
  await signOut();
  await expect(cleared).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await takeOut(page, 'kestrel');
  await signOut();
  await expect(cleared).toBeVisible();
});

test('Following is a place, also for who follows nothing singly', async ({ page, server }) => {
  await page.goto(FOLLOWING);
  // By then it has heard that there is no such feed.
  await hearFeeds(page, server);
  await expect.poll(() => server.calls.at(-1)?.type).not.toBe('subscriptions');
  await expect(place(page)).toBeVisible();
  await expect(page.getByText('Nothing at this address')).toHaveCount(0);
});

test('nothing is called a wrong address before the swarm has let her in', async ({
  page,
  server,
}) => {
  const held = Promise.withResolvers<boolean>();
  let isAsked = false;
  server.onHello = () => {
    isAsked = true;
    return held.promise;
  };
  await page.goto('/s/atlas/feed/evening');
  await expect.poll(() => isAsked).toBe(true);
  await expect(page.getByText('/s/atlas/feed/evening')).toHaveCount(0);
  held.resolve(true);
  await expect(page.getByText('/s/atlas/feed/evening')).toBeVisible();
});

test.describe('on the phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  // Above all the others where it is long, or a tap would scroll to it.
  for (const [width, name, other = 'feed-19'] of [
    [390, 'feed-10'],
    [396, 'ammmmmmmmm-mmmmmmmmmm-mmmmmmmmmm'],
    [412, 'amwmwmwmwmwmwmwmwmwmwmwmwmwmwmwm'],
    [320, `a${'m'.repeat(31)}`],
    // The one with the most letters is not the one that needs the most room.
    [320, `a${'m'.repeat(24)}`, 'i'.repeat(32)],
  ] as const)
    test(`at twenty and ${width} none of her feeds moves for the line, whatever it says of ${name} beside ${other}`, async ({
      page,
      server,
    }) => {
      await page.clock.install({ time: NOW });
      await page.setViewportSize({ width, height: 844 });
      const names = new Set([
        name,
        other,
        ...Array.from({ length: 20 }, (_, at) => `feed-${at + 1}`),
      ]);
      for (const one of [...names].slice(0, 19)) server.feeds.set(one, about(['quiet']));
      await page.goto(FOLLOWING);
      const row = place(page).getByRole('listitem').filter({ hasText: name });
      const small = place(page).locator('.small').first();
      const heights: number[] = [];
      const tops: (number | undefined)[] = [];
      const look = async () => {
        const all = await small.locator('p').all();
        const boxes = await Promise.all(all.map((one) => one.boundingBox()));
        heights.push(boxes.reduce((sum, box) => sum + (box?.height ?? 0), 0));
        tops.push((await row.boundingBox())?.y);
      };
      await expect(small).toContainText('there is no room for more.');
      await look();
      await laterOpen(page);
      await row.tap();
      await expect(small).toContainText(`${name} ends.`);
      await look();
      await laterOpen(page);
      await row.getByRole('button', { name: 'End it' }).tap();
      await expect(small).toContainText(`${name} has ended.`);
      await look();
      // Or it would show nothing.
      expect(new Set(heights).size).toBeGreaterThan(1);
      expect(new Set(tops).size).toBe(1);
    });

  for (const [width, name, called] of [
    [390, `a${'m'.repeat(31)}`, ''],
    [320, `a${'m'.repeat(31)}`, ''],
    [390, 'feed-1', 'm'.repeat(32)],
  ] as const)
    test(`at nineteen and ${width} none of her feeds moves when ${name} ends, with ${called || 'nothing'} as the new name`, async ({
      page,
      server,
    }) => {
      await page.clock.install({ time: NOW });
      await page.setViewportSize({ width, height: 844 });
      for (let at = 20; at <= 35; at += 1) server.feeds.set(`feed-${at}`, about(['quiet']));
      server.feeds.set(name, about(['quiet']));
      await open(page, server);
      await sentence(page).tap({ position: { x: 5, y: 5 } });
      if (called) {
        const field = page.getByRole('textbox', { name: 'Call it' });
        await field.fill(called);
        await field.blur();
      }
      server.feeds.set('evening', about(['quiet']));
      await hearFeeds(page, server);
      const small = place(page).locator('.small').first();
      await expect(small).toContainText('there is no room for more.');
      const row = place(page).getByRole('listitem').filter({ hasText: name });
      const top = async () => (await row.boundingBox())?.y;
      const before = await top();
      await laterOpen(page);
      await row.tap();
      await expect(small).toContainText(`${name} ends.`);
      expect(await top()).toBe(before);
      await laterOpen(page);
      await row.getByRole('button', { name: 'End it' }).tap();
      await expect(small).toContainText(`${name} has ended.`);
      await expect(place(page).getByRole('button', { name: 'Keep' })).toBeVisible();
      expect(await top()).toBe(before);
    });

  for (const width of [390, 320])
    test(`nor at ${width} where she opens the page anew with a long name begun`, async ({
      page,
      server,
    }) => {
      const called = `a${'m'.repeat(27)}`;
      await page.clock.install({ time: NOW });
      await page.setViewportSize({ width, height: 844 });
      await open(page, server);
      await sentence(page).tap({ position: { x: 5, y: 5 } });
      await page.getByRole('textbox', { name: 'Call it' }).fill(called);
      for (let at = 20; at <= 37; at += 1) server.feeds.set(`feed-${at}`, about(['quiet']));
      await loadAnew(page);
      await sentence(page).tap({ position: { x: 5, y: 5 } });
      const small = place(page).locator('.small').first();
      await expect(small).toContainText('there is no room for more.');
      const row = place(page).getByRole('listitem').filter({ hasText: 'feed-20' });
      const top = async () => (await row.boundingBox())?.y;
      const before = await top();
      await laterOpen(page);
      await row.tap();
      await laterOpen(page);
      await row.getByRole('button', { name: 'End it' }).tap();
      await expect(small).toContainText('feed-20 has ended.');
      await expect(page.getByRole('textbox', { name: 'Call it' })).toHaveValue(called);
      expect(await top()).toBe(before);
    });

  for (const width of [1024, 320])
    test(`nor at ${width} on her way to them out of the name, whatever has stood there meanwhile`, async ({
      page,
      server,
    }) => {
      await page.clock.install({ time: NOW });
      await page.setViewportSize({ width, height: 844 });
      for (let at = 20; at <= 37; at += 1) server.feeds.set(`feed-${at}`, about(['quiet']));
      await open(page, server);
      await sentence(page).click({ position: { x: 5, y: 5 } });
      const row = (name: string) => place(page).getByRole('listitem').filter({ hasText: name });
      await laterOpen(page);
      await row('feed-20').tap();
      await laterOpen(page);
      await row('feed-20').getByRole('button', { name: 'End it' }).tap();
      const small = place(page).locator('.small').first();
      await expect(small).toContainText('feed-20 has ended.');
      const top = async () => (await row('feed-21').boundingBox())?.y ?? 0;
      const atRest = await top();
      const field = page.getByRole('textbox', { name: 'Call it' });
      await field.fill('payments-of-the-day-now');
      await expect(small).toContainText("You can't rename it later.");
      const before = await top();
      expect(before).toBeGreaterThanOrEqual(atRest);
      await field.blur();
      await expect(small).not.toContainText("You can't rename it later.");
      expect(await top()).toBe(before);
    });

  test('what has come above behind a post leaves the row she comes back to at its height', async ({
    page,
    server,
  }) => {
    for (let at = 1; at <= 16; at += 1)
      server.store('heron', null, `Release of day ${at}`, ['releases']);
    await open(page, server, about(['releases']));
    const row = rows(page).filter({ hasText: 'Release of day 12' });
    await expect(row).toBeVisible();
    const top = async () => Math.round((await row.boundingBox())?.y ?? -1);
    const before = await top();
    await row.tap();
    await expect(page).toHaveURL(/item=/);
    for (const at of [1, 2, 3]) server.store('kestrel', null, `Price ${at}`, ['pricing']);
    server.feeds.set('following', about(['releases', 'pricing']));
    await hearFeeds(page, server);
    await expect(rows(page).filter({ hasText: 'Price 3' })).toBeAttached();
    await page.goBack();
    await expect.poll(top).toBe(before);
  });
});
