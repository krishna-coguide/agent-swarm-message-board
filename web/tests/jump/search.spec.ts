// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Locator, type Page } from '@playwright/test';
import type { AnyCall } from '../../src/board/checks';
import type { LiveTogether } from '../../src/board/together.svelte';
import { Server, settled } from '../board/server';
import { test } from '../board/swarms';

const field = (page: Page) => page.getByLabel('Search', { exact: true });
const lit = (page: Page) => page.getByRole('status');
/** In a swarm, or in all of them. */
async function open(page: Page, swarm = 'platform', more = '') {
  await page.goto(`/jump/?asks=${swarm}${more}`);
  await page.getByRole('button', { name: 'Show' }).click();
}
const asked = ({ calls }: Server, type: AnyCall['type']) =>
  calls.filter((call) => call.type === type).length;
/** It never answers these. */
const keepsSilent = (server: Server, type: AnyCall['type']) => {
  server.onCall = (call) => (call.type === type ? new Promise<boolean>(() => {}) : true);
};

test.beforeEach(async ({ page, swarms: { platform, support } }) => {
  support.name = 'dana-2';
  await page.addInitScript(() => localStorage.setItem('name/support', 'dana-2'));
  platform.store('heron', null, 'Out', ['releases']);
  platform.store('heron', null, 'Back', ['refunds']);
  support.store('moss', null, 'Hello', ['recipes']);
  platform.followedTopics = ['refunds'];
  platform.members = ['kestrel-care', 'kestrel-db'];
  support.members = ['dana-2', 'kestrel', 'moss'];
});

test('nothing is asked before somebody looks where the letters lead', async ({ page, swarms }) => {
  await page.goto('/jump/?asks=platform');
  await field(page).fill('kes');
  await expect(page).toHaveURL('/?words=kes');
  const { support } = swarms;
  // It has said all that it was asked for.
  await expect.poll(() => asked(support, 'subscriptions')).toBe(1);
  expect(asked(support, 'topics') + asked(support, 'names')).toBe(0);
  await page.getByRole('button', { name: 'Show' }).click();
  await expect(lit(page)).toHaveText('kestrel-care in platform');
  expect(asked(support, 'topics')).toBe(1);
});

test('an Enter waits for each swarm, and Back lights what she left', async ({ page, swarms }) => {
  const { support } = swarms;
  const { promise, resolve } = Promise.withResolvers<boolean>();
  support.onCall = (call) => (call.type === 'names' ? promise : true);
  await open(page);
  await field(page).pressSequentially('kestrel');
  await field(page).press('Enter');
  await expect(lit(page)).toHaveText('nothing');
  resolve(true);
  await expect(page).toHaveURL('/s/support/by/kestrel');
  await expect(field(page)).not.toBeFocused();

  await page.goBack();
  await field(page).fill('re');
  await expect(lit(page)).toHaveText('refunds in platform');
  await field(page).press('ArrowDown');
  await field(page).press('Enter');
  await expect(page).toHaveURL('/s/platform/topic/releases');
  await page.goBack();
  await expect(page).toHaveURL('/?words=re');
  await expect(lit(page)).toHaveText('releases in platform');

  // Another search in between takes nothing away.
  await page.goForward();
  await field(page).fill('kes');
  await expect(lit(page)).toHaveText('kestrel-care in platform');
  await page.goBack();
  await page.goBack();
  await expect(lit(page)).toHaveText('releases in platform');
  // Typed anew, the letters lead where they always do.
  await field(page).fill('r');
  await field(page).fill('re');
  await expect(lit(page)).toHaveText('refunds in platform');
});

test('a swarm that says nothing holds nobody up once it cannot answer any more', async ({
  page,
  swarms: { support },
}) => {
  keepsSilent(support, 'names');
  await open(page);
  await field(page).fill('kes');
  await field(page).press('Enter');
  await expect(lit(page)).toHaveText('nothing');
  support.away = page;
  await support.cut();
  await expect(lit(page)).toHaveText('kestrel-care in platform');
  await expect(page).toHaveURL('/?words=kes');
});

test('nor does one that is newer than the page, which is in no list', async ({
  page,
  swarms: { support },
}) => {
  support.refusal = { code: 'version', server: 99 };
  await open(page);
  await field(page).fill('kes');
  await expect(lit(page)).toHaveText('kestrel-care in platform');
});

test('a topic too old for the list is asked for by its whole name', async ({
  page,
  swarms: { platform, support },
}) => {
  platform.store('heron', null, 'Long ago', ['kestrel']);
  platform.oldTopics = ['kestrel'];
  await open(page);
  await field(page).fill('kestrel');
  await expect.poll(() => asked(platform, 'names')).toBe(1);
  await settled(page, platform, support);
  await expect(lit(page)).toHaveText('nothing');
  await page.clock.runFor(300);
  await expect(lit(page)).toHaveText('kestrel in platform');
  await field(page).press('Enter');
  await expect(page).toHaveURL('/s/platform/topic/kestrel');
});

test('in no swarm all of hers count, and the pages lead where the side does', async ({ page }) => {
  await open(page, '');
  for (const [typed, says, address] of [
    ['rec', 'recipes in support', '/s/support/topic/recipes'],
    ['fo', 'Following in platform', '/s/platform/following'],
    ['in', 'Inbox in platform', '/inbox'],
    ['fe', 'Feed in platform', '/'],
    ['dana', 'dana in platform', '/s/platform/by/dana'],
    ['dana-2', 'dana-2 in support', '/s/support/by/dana-2'],
    ['kestrel-c', 'kestrel-care in platform', '/by/kestrel-care?in=platform'],
    ['supp', 'support in support', '/s/support/'],
  ] as const) {
    await field(page).fill(typed);
    await expect(lit(page)).toHaveText(says);
    await field(page).press('Enter');
    await expect(page).toHaveURL(address);
  }
});

test('whoever looks again begins anew: nothing is waited for in vain, and no Enter leads twice', async ({
  page,
  swarms: { support },
}) => {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  support.onCall = (call) => (call.type === 'names' ? promise : true);
  await open(page);
  const show = page.getByRole('button', { name: 'Show' });
  await field(page).fill('kes');
  await expect(lit(page)).toHaveText('nothing');
  await show.click();
  await expect(lit(page)).toHaveCount(0);
  await show.click();
  resolve(true);
  await expect(lit(page)).toHaveText('kestrel-care in platform');

  await field(page).fill('invoice');
  await expect(lit(page)).toHaveText('post');
  await field(page).press('Enter');
  await expect(page).toHaveURL('/?words=invoice&in=platform&item=7');
  // She reads on.
  const next = '/?words=invoice&in=platform&item=8';
  await page.evaluate((next) => navigation.navigate(next).finished, next);
  await show.click();
  await expect(lit(page)).toHaveCount(0);
  await show.click();
  // Without the caret Enter is for what she reads.
  await expect(lit(page)).toHaveText('nothing');
  await field(page).focus();
  await expect(lit(page)).toHaveText('post');
  await expect(page).toHaveURL(next);
});

test('each time she comes into the field the others are asked for their topics once more', async ({
  page,
  swarms: { support },
}) => {
  await open(page);
  await field(page).fill('rec');
  await expect(lit(page)).toHaveText('recipes in support');
  await field(page).fill('recipe');
  await expect(lit(page)).toHaveText('recipes in support');
  expect(asked(support, 'topics')).toBe(1);
  await field(page).fill('');
  await field(page).blur();
  support.store('moss', null, 'Late', ['kettles']);
  await field(page).fill('ket');
  // What it said before holds meanwhile.
  await expect.poll(() => asked(support, 'topics')).toBe(2);
  await field(page).fill('kett');
  await expect(lit(page)).toHaveText('kettles in support');
});

/** What is kept of each search that she has left by Enter. */
const kept = (page: Page) =>
  page.evaluate(() => {
    const { together } = window as unknown as { together: Pick<LiveTogether, 'lit'> };
    return JSON.stringify(together.lit);
  });

const WAYS = {
  'she signs out here': (page) =>
    page.evaluate(() => {
      const { together } = window as unknown as { together: LiveTogether };
      together.forget({ swarm: 'support', name: 'dana-2' });
    }),
  'she signs out in another tab': async (page) => {
    const other = await page.context().newPage();
    await other.goto('/jump/?name=re');
    await other.evaluate(() => localStorage.removeItem('name/support'));
  },
  'it refuses her': async (_, support) => support.turnOut({ code: 'key_changed' }),
  'it lets in somebody else': async (page, support) => {
    support.name = 'moss';
    await page.evaluate(() => {
      const { together } = window as unknown as { together: LiveTogether };
      localStorage.setItem('name/support', 'moss');
      together.letIn('support');
    });
  },
} satisfies Record<string, (page: Page, support: Server) => Promise<void>>;

for (const [way, go] of Object.entries(WAYS))
  test(`nothing is kept of a swarm that has gone: ${way}`, async ({
    page,
    swarms: { support },
  }) => {
    await open(page);
    await field(page).fill('rec');
    await expect(lit(page)).toHaveText('recipes in support');
    await field(page).press('Enter');
    await expect(page).toHaveURL('/s/support/topic/recipes');
    expect(await kept(page)).toContain('recipes');
    await go(page, support);
    await expect.poll(() => kept(page)).toBe('{}');
  });

test('nor of one that refuses her before it has let her in', async ({
  page,
  swarms: { support },
}) => {
  support.away = page;
  await open(page);
  await field(page).fill('sup');
  await expect(lit(page)).toHaveText('support in support');
  await field(page).press('Enter');
  await expect.poll(() => kept(page)).toContain('support');
  support.refusal = { code: 'key_changed' };
  support.away = null;
  await expect(async () => {
    await page.clock.runFor(30_000);
    expect(await kept(page)).toBe('{}');
  }).toPass();
});

test('one that comes late, or whose line breaks, takes nothing of it', async ({
  page,
  swarms: { support },
}) => {
  support.away = page;
  await open(page);
  await field(page).fill('re');
  await expect(lit(page)).toHaveText('refunds in platform');
  await field(page).press('ArrowDown');
  await field(page).press('Enter');
  await expect(page).toHaveURL('/s/platform/topic/releases');
  support.away = null;
  // The browser tells of a line that has closed when it likes, and only then is the next try set.
  await expect(async () => {
    await page.clock.runFor(30_000);
    await settled(page, support);
    expect(support.visitors).toBe(1);
  }).toPass();
  await expect.poll(() => asked(support, 'subscriptions')).toBe(1);
  await support.cut();
  await expect.poll(() => support.visitors).toBe(0);
  await page.goBack();
  await expect(lit(page)).toHaveText('releases in platform');
});

const caret = (page: Page) =>
  field(page).evaluate((field: HTMLInputElement) => [field.selectionStart, field.selectionEnd]);

for (const width of [1440, 820])
  test(`${width} wide, Back after an Enter puts the caret at the end of her word, and once`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 });
    await open(page);
    await field(page).fill('re');
    await expect(lit(page)).toHaveText('refunds in platform');
    await field(page).press('ArrowDown');
    await field(page).press('Home');
    await field(page).press('Enter');
    await expect(page).toHaveURL('/s/platform/topic/releases');
    await expect(page).toHaveTitle('/s/platform/topic/releases');
    await page.goBack();
    await expect(field(page)).toBeFocused();
    expect(await caret(page)).toEqual([2, 2]);
    await expect(lit(page)).toHaveText('releases in platform');

    // Now she leaves by a link.
    await page.getByRole('option', { name: 'refunds' }).click();
    await expect(page).toHaveURL('/s/platform/topic/refunds');
    await field(page).blur();
    await page.goBack();
    await expect(page).toHaveURL('/?words=re');
    await expect(field(page)).not.toBeFocused();
    await expect(lit(page)).toHaveText('nothing');

    // A post leaves her words as they are.
    await field(page).fill('invoice');
    await expect(lit(page)).toHaveText('post');
    await field(page).press('Home');
    await field(page).press('Enter');
    await expect(page).toHaveURL('/?words=invoice&in=platform&item=7');
    await expect(field(page)).not.toBeFocused();
    await page.goBack();
    await expect(field(page)).toBeFocused();
    expect(await caret(page)).toEqual([7, 7]);
    await expect(lit(page)).toHaveText('post');
  });

test('on the phone Back leaves the keyboard away, and the row is lit once she is in the field', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await open(page);
  await field(page).fill('re');
  await expect(lit(page)).toHaveText('refunds in platform');
  await field(page).press('ArrowDown');
  await field(page).press('Enter');
  await expect(page).toHaveURL('/s/platform/topic/releases');
  await page.goBack();
  await expect(page.getByRole('link', { name: 'releases' })).toBeVisible();
  await expect(field(page)).not.toBeFocused();
  await expect(lit(page)).toHaveText('nothing');
  await field(page).focus();
  await expect(lit(page)).toHaveText('releases in platform');
});

test('Tab leads from the field to what was found, which is a link like any other then', async ({
  page,
}) => {
  await open(page);
  await field(page).fill('re');
  await expect(page.getByRole('option', { name: 'refunds' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await field(page).press('Tab');
  await expect(page.getByRole('link', { name: 'refunds' })).toBeFocused();
  await expect(page.getByRole('option')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/s/platform/topic/refunds');
});

test('in the empty field a key is not for the list', async ({ page }) => {
  await open(page);
  await field(page).focus();
  const isLeft = await field(page).evaluate((field) =>
    field.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
    ),
  );
  expect(isLeft).toBe(true);
});

const shown = (page: Page) => page.getByRole('option');

test('in no swarm one that says nothing holds up what the others have only for a moment', async ({
  page,
  swarms: { platform, support },
}) => {
  support.onCall = ({ type }) =>
    type === 'topics' || type === 'names' ? new Promise<boolean>(() => {}) : true;
  await open(page, '');
  await field(page).fill('kes');
  await expect.poll(() => asked(platform, 'names')).toBe(1);
  await page.clock.runFor(900);
  await expect(shown(page)).toHaveCount(0);
  await page.clock.runFor(200);
  await expect(shown(page)).toHaveText([/kestrel-care/, /kestrel-db/]);
  await expect(lit(page)).toHaveText('kestrel-care in platform');
  // With other letters all have their moment again.
  await field(page).fill('kest');
  await expect(shown(page)).toHaveCount(0);
  await page.clock.runFor(1_100);
  await expect(shown(page)).toHaveCount(2);
  // Whom platform has it has said already.
  expect(asked(platform, 'names')).toBe(1);
});

test('nor does the one she is in', async ({ page, swarms: { platform, support } }) => {
  platform.onCall = ({ type }) => (type === 'names' ? new Promise<boolean>(() => {}) : true);
  await open(page);
  await field(page).fill('kes');
  await expect.poll(() => asked(support, 'names')).toBe(1);
  await page.clock.runFor(900);
  await expect(shown(page)).toHaveCount(0);
  await page.clock.runFor(200);
  await expect(shown(page)).toHaveText([/kestrel Member.*support/]);
  await expect(lit(page)).toHaveText('kestrel in support');
});

test('a second one that answers does not make the others wait longer', async ({
  page,
  swarms: { platform, support },
}) => {
  const office = new Server('office');
  await office.open(page);
  await page.addInitScript(() => localStorage.setItem('name/office', 'dana'));
  office.members = ['kestrel-ops'];
  const { promise, resolve } = Promise.withResolvers<boolean>();
  office.onCall = ({ type }) => (type === 'names' ? promise : true);
  support.onCall = ({ type }) => (type === 'names' ? new Promise<boolean>(() => {}) : true);
  await open(page, '');
  await field(page).fill('kes');
  await expect.poll(() => asked(platform, 'names')).toBe(1);
  await settled(page, platform);
  await page.clock.runFor(700);
  resolve(true);
  await expect.poll(() => asked(office, 'names')).toBe(1);
  await settled(page, office);
  await page.clock.runFor(400);
  await expect(shown(page)).toHaveCount(3);
});

test('nobody is late before one has answered', async ({ page, swarms }) => {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  for (const server of Object.values(swarms))
    server.onCall = (call) => (call.type === 'names' ? promise : true);
  await open(page, '');
  // One call after the other: behind the names it would not come to these.
  await field(page).focus();
  await expect.poll(() => asked(swarms.platform, 'topics')).toBeGreaterThan(0);
  await field(page).fill('kestrel');
  for (let seconds = 0; seconds < 3; seconds += 1) await page.clock.runFor(1_000);
  await expect(shown(page)).toHaveCount(0);
  resolve(true);
  await expect(shown(page)).toHaveText([/kestrel Member.*support/, /kestrel-care/, /kestrel-db/]);
  await expect(lit(page)).toHaveText('kestrel in support');
});

test('nothing is decided anew for a swarm that is only asked again, or whose line is back', async ({
  page,
  swarms: { platform, support },
}) => {
  await open(page);
  await field(page).fill('rec');
  await expect(lit(page)).toHaveText('recipes in support');
  await field(page).fill('re');
  await field(page).press('ArrowDown');
  await expect(lit(page)).toHaveText('releases in platform');
  const { promise, resolve } = Promise.withResolvers<boolean>();
  for (const server of [platform, support])
    server.onCall = (call) => (call.type === 'topics' ? promise : true);
  await field(page).blur();
  await field(page).focus();
  await expect(lit(page)).toHaveText('releases in platform');
  resolve(true);
  await expect.poll(() => asked(support, 'topics')).toBe(2);
  for (const server of [platform, support]) {
    await server.cut();
    await expect(async () => {
      await page.clock.runFor(30_000);
      await settled(page, server);
      expect(server.visitors).toBe(1);
    }).toPass();
    await expect(shown(page)).toHaveText([/refunds/, /releases/, /recipes/]);
    await expect(lit(page)).toHaveText('releases in platform');
  }
  // It lets her in no more.
  support.turnOut({ code: 'key_changed' });
  await expect(shown(page)).toHaveText([/refunds/, /releases/]);
});

const HANDS = ['mouse', 'finger'] as const;
/** Over the middle of a row, wherever that goes. */
async function over(page: Page, hand: (typeof HANDS)[number], row: Locator) {
  const cdp = await page.context().newCDPSession(page);
  const finger = (type: 'touchStart' | 'touchEnd', touchPoints: { x: number; y: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const stood = await row.boundingBox();
  const at = { x: 100, y: (stood?.y ?? 0) + (stood?.height ?? 0) / 2 };
  await page.mouse.move(at.x, at.y);
  return {
    down: () => (hand === 'mouse' ? page.mouse.down() : finger('touchStart', [at])),
    up: () => (hand === 'mouse' ? page.mouse.up() : finger('touchEnd', [])),
  };
}

for (const hand of HANDS) {
  test(`by ${hand}, a press opens the row that stood there, whatever comes in under it`, async ({
    page,
    swarms: { support },
  }) => {
    support.store('moss', null, 'Birds', ['kestrels']);
    let calls = 0;
    for (const more of ['', '&bare'])
      for (const isDown of [false, true]) {
        const { promise, resolve } = Promise.withResolvers<boolean>();
        support.onCall = ({ type }) => (type === 'topics' || type === 'names' ? promise : true);
        await open(page, '', more);
        await field(page).fill('kes');
        await expect(async () => {
          await page.clock.runFor(1_100);
          await expect(shown(page)).toHaveText([/kestrel-care/, /kestrel-db/], { timeout: 100 });
        }).toPass();
        const { down, up } = await over(page, hand, shown(page).first());
        if (isDown) await down();
        resolve(true);
        await expect.poll(() => asked(support, 'names')).toBe((calls += 1));
        // Its rows, if there is no post.
        const late = page.locator('a').filter({ hasText: /^kestrels?$/ });
        await expect(late).toHaveCount(more ? 2 : 0);
        if (!isDown) await down();
        await up();
        await expect(page).toHaveURL('/by/kestrel-care?in=platform');
      }
  });

  test(`by ${hand}, also if that is a third swarm's topic to which Enter leads`, async ({
    page,
    swarms: { support },
  }) => {
    support.store('moss', null, 'Notes', ['kes-notes']);
    // Or kestrel would come late, now and then before the press.
    support.members = ['dana-2', 'moss'];
    const office = new Server('office');
    await office.open(page);
    await page.addInitScript(() => localStorage.setItem('name/office', 'dana'));
    for (const title of ['One', 'Two']) office.store('moss', null, title, ['kestrels']);
    for (const isDown of [false, true]) {
      const { promise, resolve } = Promise.withResolvers<boolean>();
      office.onCall = ({ type }) => (type === 'topics' || type === 'names' ? promise : true);
      await open(page, 'platform', '&bare');
      await field(page).fill('kes');
      await expect(shown(page)).toHaveText([/kes-notes/, /kestrel-care/, /kestrel-db/]);
      const { down, up } = await over(page, hand, shown(page).nth(1));
      if (isDown) await down();
      resolve(true);
      await expect(page.locator('a').last()).toHaveText('kestrels');
      if (!isDown) {
        await expect(lit(page)).toHaveText('kestrels in office');
        await down();
      }
      await up();
      await expect(page).toHaveURL('/s/platform/by/kestrel-care');
    }
  });
}

test('after Back nothing is drawn before the row she left can stand in its place', async ({
  page,
  swarms: { platform, support },
}) => {
  // Too old for the list, so it is asked for each time.
  platform.store('heron', null, 'Long ago', ['kestrel']);
  platform.oldTopics = ['kestrel'];
  support.members = ['dana-2', 'moss'];
  await open(page, 'platform', '&bare');
  await field(page).fill('kestrel');
  const rows = [/^\s*kestrel\s*$/, /kestrel-care/, /kestrel-db/];
  await expect(async () => {
    await page.clock.runFor(300);
    await expect(lit(page)).toHaveText('kestrel in platform', { timeout: 100 });
  }).toPass();
  for (const isSlow of [false, true]) {
    await field(page).press('Enter');
    await expect(page).toHaveURL('/s/platform/topic/kestrel');
    const { promise, resolve } = Promise.withResolvers<boolean>();
    platform.onCall = ({ type }) => (type === 'feed' ? promise : true);
    await page.goBack();
    await expect(field(page)).toBeFocused();
    await page.clock.runFor(300);
    await expect(shown(page)).toHaveCount(0);
    if (isSlow) {
      // It is not waited for much longer. It stands at the end of what is there, and takes no light.
      await expect(async () => {
        await page.clock.runFor(1_100);
        await expect(shown(page)).toHaveText(rows.slice(1), { timeout: 100 });
      }).toPass();
    }
    resolve(true);
    await expect(shown(page)).toHaveText(isSlow ? [...rows.slice(1), ...rows.slice(0, 1)] : rows);
    await expect(lit(page)).toHaveText(`${isSlow ? 'kestrel-care' : 'kestrel'} in platform`);
  }
});

test('what comes after the wait takes no light, and below posts no row', async ({
  page,
  swarms: { support },
}) => {
  support.store('moss', null, 'Birds', ['kestrels']);
  const { promise, resolve } = Promise.withResolvers<boolean>();
  support.onCall = ({ type }) => (type === 'topics' || type === 'names' ? promise : true);
  await open(page, '');
  await field(page).fill('kes');
  await expect(async () => {
    await page.clock.runFor(1_100);
    await expect(shown(page)).toHaveCount(2, { timeout: 100 });
  }).toPass();
  await expect(lit(page)).toHaveText('kestrel-care in platform');
  resolve(true);
  await expect.poll(() => asked(support, 'names')).toBe(1);
  await page.clock.runFor(1_100);
  await expect(shown(page)).toHaveText([/kestrel-care/, /kestrel-db/]);
  await expect(lit(page)).toHaveText('kestrel-care in platform');
  await expect(field(page)).toHaveAttribute('aria-activedescendant', /kestrel-care/);
});
