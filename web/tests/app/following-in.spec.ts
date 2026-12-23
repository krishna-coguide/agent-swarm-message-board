// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import { Server } from '../board/server';
import { T, test, waitOnce } from '../board/swarms';
import { later } from '../press';
import { about, hearFeeds } from './morning';

// Following, for whoever is in several swarms.

const FOLLOWING = '/s/platform/following';
const LONG = 'communication-warmup-models-team';

const list = (page: Page) => page.locator('section.list');
const heading = (page: Page) => list(page).getByRole('heading', { level: 1 });
const arrow = (page: Page) => page.getByRole('button', { name: 'Other swarms' });
const yours = (page: Page) => page.getByRole('navigation', { name: 'Following in your swarms' });
const rows = (page: Page) => list(page).locator('.rows a');
const field = (page: Page) => page.getByRole('combobox', { name: 'What you want to hear about' });

function fill(servers: Record<string, Server>): void {
  for (const [swarm, server] of Object.entries(servers)) {
    server.speaking = ['heron'];
    server.feeds.set('following', about(['releases']));
    for (const at of [1, 2])
      server.store('heron', null, `Release ${at} in ${swarm}`, ['releases'], T + at);
  }
}

test('the head says whose it is, and its list leads to Following of another swarm', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  await page.goto(FOLLOWING);
  await expect(heading(page)).toHaveAccessibleName('Following in platform');
  await expect(rows(page)).toHaveCount(2);
  const first = () => rows(page).first().boundingBox();
  const before = await first();
  for (const way of ['Escape', 'Back']) {
    await arrow(page).click();
    await expect(yours(page).getByRole('link')).toHaveText(['platform', 'support']);
    await expect(yours(page).locator('[aria-current]')).toHaveText('platform');
    expect(await first()).toEqual(before);
    if (way === 'Escape') await page.keyboard.press('Escape');
    else await page.goBack();
    await expect(yours(page)).toBeHidden();
    await expect(arrow(page)).toBeFocused();
    await expect(page).toHaveURL(FOLLOWING);
    await later(page);
  }
  await arrow(page).click();
  await yours(page).getByRole('link', { name: 'support' }).click();
  await expect(page).toHaveURL('/s/support/following');
  await expect(heading(page)).toHaveAccessibleName('Following in support');
  await expect(rows(page)).toHaveText([/Release 2 in support/, /Release 1 in support/]);
  await expect(yours(page)).toBeHidden();
});

test('on the phone: to another swarm and Back, the way back above her Following does not lead to itself', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  await page.setViewportSize({ width: 390, height: 760 });
  await page.goto(FOLLOWING);
  await expect(rows(page)).toHaveCount(2);
  const way = list(page).getByRole('button', { name: 'platform', exact: true });
  await expect(way).toBeVisible();
  await arrow(page).click();
  await yours(page).getByRole('link', { name: 'support' }).click();
  await expect(heading(page)).toHaveAccessibleName('Following in support');
  await page.goBack();
  await expect(heading(page)).toHaveAccessibleName('Following in platform');
  await expect(way).toBeVisible();
  await page.reload();
  await expect(way).toBeVisible();
  await later(page);
  await way.click();
  await expect(page).toHaveURL('/s/platform/');
});

test('the window gets narrower while the list is open: it closes, and opens anew at its place', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  await page.setViewportSize({ width: 1440, height: 760 });
  await page.goto(FOLLOWING);
  await expect(rows(page)).toHaveCount(2);
  await arrow(page).click();
  await expect(yours(page)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 760 });
  await expect(yours(page)).toBeHidden();
  await later(page);
  await arrow(page).click();
  await expect(yours(page).getByRole('link', { name: 'support' })).toBeInViewport({ ratio: 1 });
});

test('a swarm that shuts her out says so in the open list, which stays where it is', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  await page.goto(FOLLOWING);
  await expect(rows(page)).toHaveCount(2);
  await arrow(page).click();
  const before = await yours(page).boundingBox();
  swarms.support.onHello = () => false;
  await swarms.support.cut();
  await waitOnce(page);
  await expect(yours(page).getByRole('link')).toHaveText(['platform']);
  await expect(yours(page)).toContainText('support');
  const after = await yours(page).boundingBox();
  expect([after?.x, after?.y]).toEqual([before?.x, before?.y]);
});

// Its lines, and New post without its words.
for (const [width, swarm, lines, isSign] of [
  [1440, 'platform', 1, false],
  [1440, LONG, 2, true],
  [1024, 'customer-support', 2, false],
  [1024, LONG, 3, true],
  [820, 'platform', 1, true],
  [360, 'communication-warmup-models', 2, true],
] as const)
  test(`${width} wide "Following in ${swarm}" takes ${lines}, from the start and whatever comes`, async ({
    page,
    swarms,
  }) => {
    const server = swarm === 'platform' ? swarms.platform : new Server(swarm);
    if (server !== swarms.platform) await server.open(page);
    fill({ [swarm]: server });
    await page.addInitScript((swarm) => localStorage.setItem(`name/${swarm}`, 'dana'), swarm);
    await page.setViewportSize({ width, height: 760 });
    // Each height it has had.
    await page.addInitScript(() => {
      const tops = new Set<number>();
      Object.assign(window, { tops });
      new MutationObserver(() => {
        const head = document.querySelector('section.list .top')?.getBoundingClientRect();
        if (head?.height) tops.add(Math.round(head.height));
      }).observe(document, { childList: true, subtree: true, characterData: true });
    });
    await page.goto(`/s/${swarm}/following`);
    await expect(rows(page)).toHaveCount(2);
    const parts = await heading(page).evaluate((name) => {
      const range = new Range();
      range.selectNodeContents(name);
      return new Set([...range.getClientRects()].filter(({ width }) => width).map(({ y }) => y))
        .size;
    });
    expect(parts).toBe(lines);
    const words = page.locator('section.list a[data-key="c"] span');
    await expect(words).toBeVisible({ visible: !isSign });
    const [name, at] = [await heading(page).boundingBox(), await arrow(page).boundingBox()];
    expect((at?.y ?? 0) + (at?.height ?? 0)).toBeLessThanOrEqual(
      (name?.y ?? 0) + (name?.height ?? 0) + 3,
    );
    const before = [name, at];
    for (let nth = 3; nth < 60; nth += 1)
      server.store('heron', null, `Release ${nth}`, ['releases'], T + nth);
    const fresh = list(page).getByRole('button', { name: '57 new' });
    await expect(fresh).toBeVisible();
    expect([await heading(page).boundingBox(), await arrow(page).boundingBox()]).toEqual(before);
    const pill = await fresh.boundingBox();
    if (!pill) throw new Error('It has no place.');
    for (const beside of before) {
      const isRight = pill.x >= (beside?.x ?? 0) + (beside?.width ?? 0);
      expect(isRight || pill.y >= (beside?.y ?? 0) + (beside?.height ?? 0)).toBe(true);
    }
    expect(
      await page.evaluate(() => [...(window as unknown as { tops: Set<number> }).tops]),
    ).toHaveLength(1);
    await arrow(page).click();
    const under = (name?.y ?? 0) + (name?.height ?? 0);
    const top = (await yours(page).boundingBox())?.y ?? 0;
    expect(top).toBeGreaterThan(under);
    expect(top).toBeLessThan(under + 20);
  });

for (const follows of [true, false])
  test(`only platform is out, and she follows ${follows ? 'something' : 'nothing'} there: the foot names it, and nothing moves`, async ({
    page,
    swarms,
  }) => {
    fill(follows ? swarms : { support: swarms.support });
    await page.goto(FOLLOWING);
    if (follows) await expect(rows(page)).toHaveCount(2);
    else await expect(field(page)).toBeFocused();
    const places = () =>
      Promise.all(
        [heading(page), arrow(page), list(page).locator('.rows').first()].map((one) =>
          one.boundingBox(),
        ),
      );
    const before = await places();
    swarms.platform.onHello = () => false;
    await swarms.platform.cut();
    await expect(
      list(page)
        .getByRole('status')
        .filter({ hasText: /^platform can't be reached, since/ }),
    ).toBeVisible();
    expect(await places()).toEqual(before);
  });

test('the arrow never begins a line, however closely the name fits', async ({ page, swarms }) => {
  const server = new Server(LONG);
  await server.open(page);
  fill({ platform: swarms.platform, [LONG]: server });
  await page.addInitScript((swarm) => localStorage.setItem(`name/${swarm}`, 'dana'), LONG);
  await page.setViewportSize({ width: 370, height: 760 });
  await page.goto(`/s/${LONG}/following`);
  await expect(rows(page)).toHaveCount(2);
  const isBeside = async () => {
    const [name, at] = [await heading(page).boundingBox(), await arrow(page).boundingBox()];
    return name !== null && at !== null && at.y < name.y + name.height;
  };
  for (let width = 370; width > 350; width -= 1) {
    await page.setViewportSize({ width, height: 760 });
    await expect.poll(isBeside, { message: `at ${width}` }).toBe(true);
  }
});

test('on the phone "200+ new" does not lie on the arrow, however closely the name fits', async ({
  page,
  swarms,
}) => {
  const swarm = 'customer-support';
  const server = new Server(swarm);
  server.mostRows = 2;
  await server.open(page);
  fill({ platform: swarms.platform, [swarm]: server });
  await page.addInitScript((swarm) => localStorage.setItem(`name/${swarm}`, 'dana'), swarm);
  await page.setViewportSize({ width: 410, height: 760 });
  await page.goto(`/s/${swarm}/following`);
  await expect(rows(page)).toHaveCount(2);
  await server.cut();
  for (let nth = 3; nth < 13; nth += 1)
    server.store('heron', null, `Release ${nth}`, ['releases'], T + nth);
  const fresh = list(page).getByRole('button', { name: '200+ new' });
  await expect(async () => {
    await waitOnce(page);
    await expect(fresh).toBeVisible({ timeout: 100 });
  }).toPass();
  const isClear = async () => {
    const [pill, at] = [await fresh.boundingBox(), await arrow(page).boundingBox()];
    return (
      pill !== null && at !== null && (pill.x >= at.x + at.width || pill.y >= at.y + at.height)
    );
  };
  for (let width = 410; width > 385; width -= 1) {
    await page.setViewportSize({ width, height: 760 });
    await expect.poll(isClear, { message: `at ${width}` }).toBe(true);
  }
});

test('she follows nothing in support: its head stands above the open sentence, and what she begins stays there', async ({
  page,
  swarms,
}) => {
  fill({ platform: swarms.platform });
  swarms.support.speaking = ['moss'];
  swarms.support.store('moss', null, 'It takes nine days', ['promises'], T);
  const to = async (name: string) => {
    await arrow(page).click();
    await yours(page).getByRole('link', { name }).click();
    await expect(heading(page)).toHaveAccessibleName(`Following in ${name}`);
    await later(page);
  };
  await page.goto(FOLLOWING);
  await expect(rows(page)).toHaveCount(2);
  await to('support');
  await expect(field(page)).toBeFocused();
  await expect(list(page).getByRole('link', { name: 'New post' })).toHaveCount(0);
  await page.getByRole('option', { name: /promises/ }).click();
  await page.getByLabel('Call it').fill('ships');
  await expect(heading(page)).toHaveAccessibleName('Following in support');
  await to('platform');
  await expect(list(page).getByRole('button', { name: 'Tell me about releases.' })).toBeVisible();
  await expect(page.getByLabel('Call it')).toHaveCount(0);
  await to('support');
  await expect(list(page).locator('[data-word]')).toHaveText([/promises/]);
  await expect(page.getByLabel('Call it')).toHaveValue('ships');
});

test('Keep is still on its way when she goes to another swarm: the feed is made where she wrote it, and she stays', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  await page.goto('/s/support/following');
  await expect(rows(page)).toHaveCount(2);
  await list(page)
    .getByRole('button', { name: 'Tell me about releases.' })
    .click({ position: { x: 5, y: 5 } });
  await page.getByLabel('Call it').fill('ships');
  const held = Promise.withResolvers<boolean>();
  swarms.support.onCall = ({ type }) => (type === 'subscribe' ? held.promise : true);
  await later(page);
  await list(page).getByRole('button', { name: 'Keep' }).click();
  await list(page).getByRole('button', { name: 'Following', exact: true }).click();
  await later(page);
  await arrow(page).click();
  await yours(page).getByRole('link', { name: 'platform' }).click();
  await expect(heading(page)).toHaveAccessibleName('Following in platform');
  held.resolve(true);
  await expect.poll(() => swarms.support.feeds.has('ships')).toBe(true);
  await waitOnce(page);
  await expect(page).toHaveURL(FOLLOWING);
  await expect(heading(page)).toHaveAccessibleName('Following in platform');
  expect(swarms.platform.feeds.has('ships')).toBe(false);
});

test('a feed says its swarm only if the other one has one of that name', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  for (const server of Object.values(swarms)) server.feeds.set('morning', about(['releases']));
  swarms.platform.feeds.set('evening', about(['releases']));
  await page.goto('/s/platform/feed/morning');
  await expect(heading(page)).toHaveAccessibleName('morning in platform');
  await page.goto('/s/platform/feed/evening');
  await expect(heading(page)).toHaveAccessibleName('evening');
  // One of that name is made in the other swarm while she reads.
  await expect(rows(page)).toHaveCount(2);
  const before = await rows(page).first().boundingBox();
  swarms.support.feeds.set('evening', about(['releases']));
  await hearFeeds(page, swarms.support);
  await waitOnce(page);
  await expect(heading(page)).toHaveAccessibleName('evening');
  expect(await rows(page).first().boundingBox()).toEqual(before);
  await expect(arrow(page)).toHaveCount(0);
  await page.reload();
  await expect(heading(page)).toHaveAccessibleName('evening in platform');
});

test('a feed says its swarm also if the other one answers only after hers', async ({
  page,
  swarms,
}) => {
  fill(swarms);
  for (const server of Object.values(swarms)) server.feeds.set('morning', about(['releases']));
  const held = Promise.withResolvers<boolean>();
  swarms.support.onCall = () => held.promise;
  await page.goto('/s/platform/feed/morning');
  await expect(rows(page)).toHaveCount(2);
  await expect(heading(page)).toHaveAccessibleName('morning');
  held.resolve(true);
  await expect(heading(page)).toHaveAccessibleName('morning in platform');
});

test.describe('by finger', () => {
  test.use({ viewport: { width: 390, height: 792 }, hasTouch: true });
  for (const [on, below] of [
    ['the name', false],
    ['4 px below it', true],
  ] as const)
    test(`a tap on ${on} opens the list, and a second quick one leaves it open`, async ({
      page,
      swarms,
    }) => {
      fill(swarms);
      await page.goto(FOLLOWING);
      await expect(rows(page)).toHaveCount(2);
      const name = await heading(page).boundingBox();
      if (!name) throw new Error('It has no place.');
      const at = [name.x + name.width / 2, name.y + (below ? name.height + 4 : 10)] as const;
      await page.touchscreen.tap(...at);
      await expect(yours(page)).toBeVisible();
      await page.clock.runFor(180);
      await page.touchscreen.tap(...at);
      await page.clock.runFor(180);
      await expect(yours(page)).toBeVisible();
      await expect(page).toHaveURL(FOLLOWING);
    });
});
