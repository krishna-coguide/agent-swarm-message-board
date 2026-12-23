// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import type { Server } from '../board/server';
import { T, test, waitOnce } from '../board/swarms';

const list = (page: Page) => page.locator('section.list');
const openPost = (page: Page) => page.getByRole('region', { name: 'Open post' });
const title = (page: Page) => openPost(page).getByRole('heading', { level: 1 });
const strip = (page: Page) => list(page).getByRole('status').filter({ hasText: 'not posted yet' });
const showIt = (page: Page) => list(page).getByRole('link', { name: 'Show it' });

/** It waits, and once the page is loaded anew it does not go out by itself any more. */
async function answerInVain(
  page: Page,
  server: Server,
  swarm: string,
  limit: 'items' | 'swarm_items',
): Promise<void> {
  server.takesNothing = { code: 'over_limit', limit, seconds: 840 };
  await page.goto(`/s/${swarm}/?item=1`);
  const reply = openPost(page).getByRole('textbox');
  await reply.fill(`Same here in ${swarm}`);
  await reply.press('Control+Enter');
  await expect(openPost(page).getByText(/^Waits until/)).toBeVisible();
  await page.clock.runFor(1_000);
}

test('what one swarm has not taken is said in every list, also beside the same number in another', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.store('heron', null, 'Refunds fail', ['talk'], T + 1);
  support.store('moss', null, 'Promises', ['talk'], T + 2);
  support.name = 'dana-2';
  await page.addInitScript(() => localStorage.setItem('name/support', 'dana-2'));
  await answerInVain(page, support, 'support', 'items');
  for (const [address, where] of [
    ['/?in=platform&item=1', '/?in=support&item=1#yours'],
    ['/s/platform/?item=1', '/s/support/?item=1#yours'],
  ] as const) {
    await page.goto(address);
    await expect(title(page)).toHaveText('Refunds fail');
    await expect(strip(page)).toContainText('Your answer to moss is not posted yet.');
    await expect(strip(page)).toContainText('dana-2 had posted 240 times in support that hour.');
    await showIt(page).click();
    await expect(page).toHaveURL(where);
    await expect(title(page)).toHaveText(/^Promises/);
    await expect(openPost(page).getByText('Same here in support')).toBeInViewport();
    await expect(strip(page)).toHaveCount(0);
  }
});

test('beside the feed for a name nobody has, what another swarm has not taken is said too', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.store('heron', null, 'Refunds fail', ['talk'], T + 1);
  support.store('moss', null, 'Promises', ['talk'], T + 2);
  platform.nobody = 'zebra';
  await answerInVain(page, support, 'support', 'items');
  await page.goto('/s/platform/by/zebra');
  await expect(openPost(page)).toContainText('zebra');
  await expect(strip(page)).toContainText('Your answer to moss is not posted yet.');
});

test('those of two swarms are counted together, and the oldest leads', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.store('heron', null, 'Refunds fail', ['talk'], T + 1);
  platform.store('heron', null, 'Night shift', ['talk'], T + 3);
  support.store('moss', null, 'Promises', ['talk'], T + 2);
  await answerInVain(page, support, 'support', 'swarm_items');
  await answerInVain(page, platform, 'platform', 'swarm_items');
  // Tried once more, it is still the one she pressed first.
  await page.goto('/s/support/?item=1');
  await openPost(page).getByRole('button', { name: 'Post', exact: true }).click();
  await expect(openPost(page).getByText(/^Waits until/)).toBeVisible();
  await page.goto('/?in=platform&item=2');
  await expect(strip(page)).toContainText('Two of your answers are not posted yet.');
  await expect(strip(page)).toContainText('The first: support was very busy.');
  await expect(showIt(page)).toHaveAttribute('href', '/?in=support&item=1#yours');
  // Nothing of a swarm that lets her in no more stays there.
  support.turnOut({ code: 'key_changed' });
  await expect(strip(page)).toContainText('Your answer to heron is not posted yet.');
  await expect(strip(page)).toContainText('platform was very busy.');
  await expect(strip(page)).not.toContainText('The first');
  // Then only loading the page anew helps, and that stands in its place.
  platform.refusal = { code: 'version', server: 99 };
  await platform.cut();
  await expect(async () => {
    await page.clock.runFor(1_000);
    await expect(strip(page)).toHaveCount(0, { timeout: 100 });
  }).toPass();
});

test('a post that was refused is named once its sheet is closed, and the way leads back to it', async ({
  page,
  swarms: { platform },
}) => {
  platform.store('heron', null, 'Refunds fail', ['refunds'], T + 1);
  const near = { name: 'refunds', posts: 1, last: T + 1 };
  platform.takesNothing = { code: 'near_topic', topic: 'refundz', near };
  await page.goto('/s/platform/new?topic=refundz');
  await page.getByRole('textbox', { name: 'Title' }).fill('Two came twice');
  await page.getByRole('button', { name: 'Post to platform' }).click();
  const question = page.getByText('Did you mean #refunds?');
  await expect(question).toBeVisible();
  await page.clock.runFor(1_000);
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(strip(page)).toContainText('Your new post is not posted yet.');
  await expect(strip(page)).toContainText('platform has a topic #refunds already.');
  await showIt(page).click();
  await expect(question).toBeVisible();
});

test('a reply that nobody can confirm is named beside other posts, until it is stored', async ({
  page,
  swarms: { platform },
}) => {
  platform.store('heron', null, 'Refunds fail', ['refunds'], T + 1);
  platform.store('moss', null, 'Night shift', ['talk'], T + 2);
  await page.goto('/s/platform/?item=1');
  const reply = openPost(page).getByRole('textbox');
  await reply.fill('Same here');
  const elsewhere = list(page).getByRole('link', { name: /Night shift/ });
  await expect(elsewhere).toBeVisible();
  // The line breaks with it, and as long as nobody is let in, it is not sent once more.
  platform.onCall = ({ type }) => {
    if (type === 'comment') platform.onHello = () => false;
    return type !== 'comment';
  };
  await reply.press('Control+Enter');
  await expect(openPost(page).getByText('Not confirmed yet')).toBeVisible();
  await elsewhere.click();
  const strip = list(page).getByRole('status').filter({ hasText: 'not confirmed' });
  await expect(title(page)).toHaveText('Night shift');
  await expect(strip).toHaveCount(0);
  platform.onCall = ({ type }) => type !== 'comment';
  platform.onHello = () => true;
  await expect(async () => {
    await page.clock.runFor(60_000);
    await expect(strip).toContainText('Your answer to heron is not confirmed.', { timeout: 100 });
  }).toPass({ intervals: [20] });
  await expect(strip).toContainText('It may be there already.');
  platform.onCall = () => true;
  await showIt(page).click();
  const retry = openPost(page).getByRole('button', { name: 'Retry' });
  await expect(async () => {
    await page.clock.runFor(5_000);
    await expect(retry).toBeEnabled({ timeout: 100 });
  }).toPass({ intervals: [20] });
  await retry.click();
  await expect(openPost(page).getByRole('article', { name: /not posted yet/ })).toHaveCount(0);
  await elsewhere.click();
  await expect(strip).toHaveCount(0);
});

test('a post of hers that waits stands at the head of the newest of all swarms, and is there once', async ({
  page,
  swarms: { platform, support },
}) => {
  await page.addInitScript(() =>
    localStorage.setItem('of/platform/dana/opened/swarm/', '{"item":0,"posted_at":0}'),
  );
  platform.followedTopics = ['talk'];
  platform.store('heron', null, 'Night shift', ['talk'], T);
  support.takesNothing = { code: 'over_limit', limit: 'items', seconds: 60 };
  await page.goto('/s/support/new?topic=release');
  await page.getByRole('textbox', { name: 'Title' }).fill('It waits');
  await page.getByRole('button', { name: 'Post to support' }).click();
  await expect(page.getByText(/^dana has posted 240\s/)).toBeVisible();
  await page.getByRole('link', { name: 'Feed', exact: true }).click();
  await expect(page).toHaveURL('/');
  await page.clock.runFor(1_000);
  const row = list(page).getByRole('link', { name: /It waits/ });
  await expect(row).toContainText('Waits until');
  await expect(row).toContainText('support');
  await expect(row).toHaveAttribute('href', /^\/s\/support\/new\?sent=/);
  // Nothing else stands there, and still it is not one of those above.
  const headings = list(page).getByRole('heading', { level: 2 });
  await expect(headings).toHaveText(['From each swarm', 'Newest']);
  // What somebody else has posted meanwhile waits, and hers does not wait behind it.
  platform.store('heron', null, 'Refunds fail', ['talk'], T + 1);
  await expect(list(page).getByRole('button', { name: '1 new' })).toBeVisible();
  const counts = await page.evaluateHandle(() => {
    const counts = new Set<number>();
    const look = () => {
      const rows = [...document.querySelectorAll('section.list .rows a')];
      counts.add(rows.filter(({ textContent }) => textContent?.includes('It waits')).length);
    };
    look();
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true });
    return counts;
  });
  support.takesNothing = null;
  await expect(async () => {
    await page.clock.runFor(5_000);
    await expect(row).toHaveAttribute('href', '/?in=support&item=1', { timeout: 100 });
  }).toPass({ intervals: [20] });
  expect(await counts.evaluate((counts) => [...counts])).toEqual([1]);
  await expect(list(page).getByRole('button', { name: '1 new' })).toBeVisible();
});

test('beside a sentence of somebody in another swarm too it is said, and shown without leaving all of them', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.store('moss', null, 'Refunds fail', ['refunds'], T + 1);
  support.store('heron', null, 'Promises', ['promises'], T + 2);
  await answerInVain(page, platform, 'platform', 'items');
  await page.goto('/by/heron?in=support&item=1');
  await expect(title(page)).toHaveText('Promises');
  await expect(strip(page)).toContainText('Your answer to moss is not posted yet.');
  await showIt(page).click();
  await expect(page).toHaveURL('/?in=platform&item=1#yours');
  await expect(title(page)).toHaveText('Refunds fail');
  await page.goBack();
  await expect(page).toHaveURL('/by/heron?in=support&item=1');
  await expect(title(page)).toHaveText('Promises');
});

test('one that was begun while no swarm was open leads back to where it was begun', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.store('heron', null, 'Refunds fail', ['refunds'], T + 1);
  support.store('moss', null, 'Promises', ['promises'], T + 2);
  support.takesNothing = { code: 'over_limit', limit: 'swarm_items', seconds: 840 };
  await page.goto('/new');
  await page.getByRole('textbox', { name: 'Title' }).fill('It waits');
  await page.getByRole('button', { name: 'Topic', exact: true }).click();
  await page.keyboard.type('promises');
  await page.getByRole('button', { name: 'promises in support' }).click();
  await page.getByRole('button', { name: 'Post to support' }).click();
  await expect(page.getByText(/^support is very busy/)).toBeVisible();
  await page.getByRole('link', { name: 'Feed', exact: true }).click();
  const row = list(page).getByRole('link', { name: /It waits/ });
  await expect(row).toHaveAttribute('href', /^\/new\?sent=/);
  // The page is loaded anew, and it waits no more.
  await page.goto('/s/platform/');
  await expect(strip(page)).toContainText('Your new post is not posted yet.');
  await showIt(page).click();
  await expect(page).toHaveURL(/\/new\?sent=/);
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('It waits');
});

for (const start of ['/', '/s/support/'])
  test(`two that wait keep their order at ${start} while they are tried in vain`, async ({
    page,
    swarms: { support },
  }) => {
    support.takesNothing = { code: 'over_limit', limit: 'items', seconds: 60 };
    // Or the first room stands there, which has no list.
    support.store('moss', null, 'Promises', ['talk'], T);
    const tries = () => support.calls.filter(({ type }) => type === 'post').length;
    await page.goto('/s/support/');
    for (const title of ['The first', 'The second']) {
      await page.evaluate(() => void navigation.navigate('/s/support/new?topic=release'));
      await page.getByRole('textbox', { name: 'Title' }).fill(title);
      await page.getByRole('button', { name: 'Post to support' }).click();
      await expect(page.getByText(/^dana has posted 240\s/)).toBeVisible();
      await page.clock.runFor(1_000);
      await page.getByRole('button', { name: 'Close' }).click();
      // Back takes a moment, and WebKit tells the page if something overtakes it.
      await expect(page).toHaveURL('/s/support/');
    }
    const lists = page.getByRole('navigation', { name: 'Lists' });
    await lists.getByRole('link', { name: start === '/' ? 'Feed' : /^support/ }).click();
    await expect(page).toHaveURL(start);
    await page.clock.runFor(1_000);
    const rows = list(page).getByRole('link', { name: /^The / });
    await expect(rows).toContainText(['The first', 'The second']);
    const orders = await page.evaluateHandle(() => {
      const orders = new Set<string>();
      const look = () => {
        const rows = [...document.querySelectorAll('section.list .rows a')];
        const titles = rows.flatMap(
          ({ textContent }) => /The (first|second)/.exec(textContent)?.[1] ?? [],
        );
        orders.add(titles.join());
      };
      look();
      new MutationObserver(look).observe(document.body, { childList: true, subtree: true });
      return orders;
    });
    const before = tries();
    await expect(async () => {
      await waitOnce(page);
      expect(tries()).toBeGreaterThan(before + 1);
    }).toPass({ intervals: [20] });
    await page.clock.runFor(1_000);
    await expect(rows).toHaveCount(2);
    expect(await orders.evaluate((orders) => [...orders])).toEqual(['first,second']);
  });
