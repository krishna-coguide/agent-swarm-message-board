import { createHash } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import type { Server } from './server';
import { silent, test } from './swarms';

type Swarms = Record<string, Server>;

/** A tab, once it is in both swarms. */
async function open(page: Page): Promise<Page> {
  await page.goto('/together/');
  await expect(page.getByText(/In: \w+ in platform, \w+ in support/)).toBeVisible();
  return page;
}

async function another(page: Page, swarms: Swarms): Promise<Page> {
  const tab = await page.context().newPage();
  for (const server of Object.values(swarms)) await server.open(tab);
  return open(tab);
}

const write = (page: Page, text: { title?: string; body?: string }) =>
  page.evaluate((text) => void Object.assign(window.together.draft, text), text);
const choose = (page: Page, place: string, ...topics: string[]) =>
  page.evaluate(([place, topics]) => window.together.draft.choose(place, topics, []), [
    place,
    topics,
  ] as const);
const signOut = (page: Page, swarm: string) =>
  page.evaluate((swarm) => {
    const name = localStorage.getItem(`name/${swarm}`) ?? '';
    window.together.forget({ swarm, name });
  }, swarm);

/** No room for a New post without a swarm any more. */
const fill = (page: Page) =>
  page.evaluate(() => {
    const { setItem } = Storage.prototype;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith('anywhere/')) throw new DOMException('full', 'QuotaExceededError');
      setItem.call(this, key, value);
    };
  });

/** What New post shows while no swarm is open. */
const shown = (page: Page) =>
  page.evaluate(() => {
    const { title, body, place, topics } = window.together.draft;
    return { title, body, place, topics: [...topics] };
  });
/** In New post of a swarm. */
const own = (page: Page, swarm: string) =>
  page.evaluate((swarm) => {
    const draft = window.together.session(swarm).board?.draft(null);
    return { body: draft?.body, topics: [...(draft?.topics ?? [])], waits: draft?.awaitsPlace };
  }, swarm);
const lies = (page: Page) =>
  page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('anywhere/')));

const EMPTY = { title: '', body: '', place: null, topics: [] };
const RELEASE_WORDS = { title: 'Release', body: 'It is out.' };
const RELEASE = { title: 'Release', body: 'It is out.', place: null, topics: [] };

test('begun without a swarm, it stands there with its place and without', async ({ page }) => {
  await open(page);
  await write(page, RELEASE_WORDS);
  expect(await shown(page)).toEqual(RELEASE);
  await choose(page, 'support', 'release');
  await page.reload();
  expect(await shown(page)).toEqual({ ...RELEASE, place: 'support', topics: ['release'] });
  await choose(page, 'support');
  await page.reload();
  expect(await shown(page)).toEqual(RELEASE);
  await write(page, { title: '', body: '' });
  expect(await lies(page)).toEqual([]);
});

test('two tabs have one text, also if both were empty', async ({ page, swarms }) => {
  const other = await another(await open(page), swarms);
  await write(page, RELEASE_WORDS);
  await expect.poll(() => shown(other)).toEqual(RELEASE);
  await write(other, { body: 'It is out, all of it.' });
  await choose(other, 'support', 'release');
  await expect.poll(async () => (await shown(page)).place).toBe('support');
  expect((await shown(page)).body).toBe('It is out, all of it.');
  expect(await lies(page)).toHaveLength(1);
  // As after Post.
  await write(page, { title: '', body: '' });
  await choose(page, 'support');
  await expect.poll(() => shown(other)).toEqual(EMPTY);
  await write(other, { body: 'The next' });
  await expect.poll(async () => (await shown(page)).body).toBe('The next');
  expect(await lies(page)).toHaveLength(1);
});

test('signed out of one swarm: her words stay, in each tab', async ({ page, swarms }) => {
  const other = await another(await open(page), swarms);
  await write(page, RELEASE_WORDS);
  await choose(page, 'support', 'release');
  await expect.poll(async () => (await shown(other)).place).toBe('support');
  // The one that has it, and not its place.
  await signOut(page, 'platform');
  const placed = { ...RELEASE, place: 'support', topics: ['release'] };
  expect(await shown(page)).toEqual(placed);
  await expect(other.getByText('In: dana in support')).toBeVisible();
  expect(await shown(other)).toEqual(placed);
  await other.reload();
  expect(await shown(other)).toEqual(placed);
});

test('signed out of its place: only the topics go', async ({ page, swarms }) => {
  const other = await another(await open(page), swarms);
  await write(page, RELEASE_WORDS);
  await choose(page, 'support', 'release');
  await expect.poll(async () => (await shown(other)).place).toBe('support');
  await signOut(page, 'support');
  expect(await shown(page)).toEqual(RELEASE);
  await expect.poll(() => shown(other)).toEqual(RELEASE);
  // In again, she still has to choose it herself.
  await page.evaluate(() => localStorage.setItem('name/support', 'dana'));
  await open(page);
  expect(await shown(page)).toEqual(RELEASE);
});

test('signed out of the last swarm: nothing is left of it', async ({ page, swarms }) => {
  const other = await another(await open(page), swarms);
  await write(page, RELEASE_WORDS);
  await expect.poll(() => shown(other)).toEqual(RELEASE);
  await signOut(page, 'platform');
  expect(await lies(page)).toHaveLength(1);
  await signOut(page, 'support');
  expect(await lies(page)).toEqual([]);
  expect(await shown(page)).toEqual(EMPTY);
  await expect.poll(() => shown(other)).toEqual(EMPTY);
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
});

test('whoever comes in after her does not find it, and she does', async ({ page, swarms }) => {
  const other = await another(await open(page), swarms);
  await write(page, RELEASE_WORDS);
  await expect.poll(() => shown(other)).toEqual(RELEASE);
  await page.evaluate(() => localStorage.setItem('name/platform', 'moss'));
  await expect.poll(() => shown(other)).toEqual(EMPTY);
  await write(other, { body: 'Of moss' });
  await page.reload();
  expect((await shown(page)).body).toBe('Of moss');
  expect(await lies(page)).toHaveLength(2);
  await other.evaluate(() => localStorage.setItem('name/platform', 'dana'));
  await expect.poll(() => shown(page)).toEqual(RELEASE);
});

test('she empties one while another lies there: the next words are a new one', async ({ page }) => {
  await open(page);
  await write(page, RELEASE_WORDS);
  await page.evaluate(() => localStorage.setItem('name/platform', 'moss'));
  await page.reload();
  await page.clock.runFor(1_000);
  await write(page, { title: 'Second', body: 'Of moss' });
  // As if the first were hers too.
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith('anywhere/')) continue;
      const begun = JSON.parse(localStorage.getItem(key) ?? '');
      const owner = { swarm: 'support', name: 'dana' };
      localStorage.setItem(key, JSON.stringify({ ...begun, owner }));
    }
  });
  await page.reload();
  await expect(page.getByText('In: dana in support')).toBeVisible();
  expect((await shown(page)).body).toBe('Of moss');
  // As the fields do it: they say after each change which files are left.
  const type = (body: string) =>
    page.evaluate((body) => {
      const { draft, uploads } = window.together;
      Object.assign(draft, { title: '', body });
      uploads.keep([]);
    }, body);
  await type('');
  expect(await shown(page)).toEqual(EMPTY);
  await type('N');
  expect((await shown(page)).body).toBe('N');
  await write(page, { body: '' });
  await page.evaluate(() => window.together.draft.look());
  expect(await shown(page)).toEqual(RELEASE);
});

test('another name comes in in this tab: what she wrote is gone from it', async ({
  page,
  swarms: { platform },
}) => {
  await open(page);
  await write(page, RELEASE_WORDS);
  platform.name = 'moss';
  // The door does it, and no tab hears of what it has written itself.
  await page.evaluate(() => localStorage.setItem('name/platform', 'moss'));
  await platform.cut();
  await page.clock.runFor(1_000);
  await expect(page.getByText('moss in platform')).toBeVisible();
  await expect.poll(() => shown(page)).toEqual(EMPTY);
});

test('she empties it before the swarms are there: it stays empty when they come', async ({
  page,
  swarms: { platform, support },
}) => {
  await open(page);
  await write(page, RELEASE_WORDS);
  await page.evaluate(() => {
    const [key = ''] = Object.keys(localStorage).filter((key) => key.startsWith('anywhere/'));
    localStorage.setItem('anywhere/other', localStorage.getItem(key) ?? '');
  });
  const { promise, resolve } = Promise.withResolvers<null>();
  for (const server of [platform, support]) server.onHello = () => promise;
  await page.reload();
  expect(await shown(page)).toEqual(RELEASE);
  await write(page, { title: '', body: '' });
  resolve(null);
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  await page.evaluate(() => window.together.session('support').board?.ask({ type: 'topics' }));
  expect(await shown(page)).toEqual(EMPTY);
});

test('another name comes in at its place: it goes nowhere under that one', async ({
  page,
  swarms: { support },
}) => {
  await open(page);
  await write(page, RELEASE_WORDS);
  const board = () => page.evaluate(() => window.together.draftBoard?.swarm ?? null);
  expect(await board()).toBe(null);
  await choose(page, 'support', 'release');
  expect(await board()).toBe('support');
  support.name = 'moss';
  await page.evaluate(() => localStorage.setItem('name/support', 'moss'));
  await support.cut();
  await page.clock.runFor(1_000);
  await expect(page.getByText('moss in support')).toBeVisible();
  await expect.poll(() => shown(page)).toEqual(RELEASE);
  expect(await board()).toBe(null);
});

for (const isHere of [true, false])
  test(`no room, signed out ${isHere ? 'here' : 'in another tab'} of a swarm that never let her in`, async ({
    page,
    swarms,
  }) => {
    swarms.platform.refusal = { code: 'key_changed' };
    await page.goto('/together/');
    await expect(page.getByText('In: dana in support')).toBeVisible();
    await fill(page);
    await write(page, RELEASE_WORDS);
    if (isHere) await signOut(page, 'platform');
    else {
      const other = await page.context().newPage();
      await other.goto('/together/index.html');
      await other.evaluate(() => localStorage.removeItem('name/platform'));
      await expect(silent(page)).toHaveCount(0);
    }
    await page.evaluate(() => window.together.draft.look());
    expect(await shown(page)).toEqual(RELEASE);
  });

test('no room, signed out of its place and in again: she chooses it anew', async ({ page }) => {
  await open(page);
  await fill(page);
  await write(page, RELEASE_WORDS);
  await choose(page, 'support', 'release');
  await signOut(page, 'support');
  await page.evaluate(() => {
    localStorage.setItem('name/support', 'dana');
    window.together.draft.look();
  });
  expect(await shown(page)).toEqual(RELEASE);
});

test('no room, and another name comes in: he does not see it, and she does again', async ({
  page,
}) => {
  await open(page);
  await fill(page);
  await write(page, RELEASE_WORDS);
  const comeIn = (name: string) =>
    page.evaluate((name) => {
      localStorage.setItem('name/platform', name);
      window.together.draft.look();
    }, name);
  await comeIn('moss');
  expect(await shown(page)).toEqual(EMPTY);
  expect(await page.evaluate(() => window.together.hasUnkept)).toBe(true);
  await comeIn('dana');
  expect(await shown(page)).toEqual(RELEASE);
});

test('the post it is about is one of its place, and does not go along to another', async ({
  page,
}) => {
  await open(page);
  await write(page, RELEASE_WORDS);
  await choose(page, 'support', 'release');
  const about = () => page.evaluate(() => window.together.draft.about);
  await page.evaluate(() => void (window.together.draft.about = 7));
  await choose(page, 'support', 'builds');
  expect(await about()).toBe(7);
  await choose(page, 'platform', 'builds');
  expect(await about()).toBe(null);
});

test('no room, signed out of all: whoever comes in then does not see it', async ({ page }) => {
  await open(page);
  await fill(page);
  await write(page, RELEASE_WORDS);
  await signOut(page, 'platform');
  expect(await shown(page)).toEqual(RELEASE);
  await signOut(page, 'support');
  expect(await shown(page)).toEqual(EMPTY);
  await page.evaluate(() => {
    localStorage.setItem('name/support', 'moss');
    window.together.draft.look();
  });
  expect(await shown(page)).toEqual(EMPTY);
  expect(await page.evaluate(() => window.together.hasUnkept)).toBe(false);
});

test('what signing out would lose: this one only with the last, also from both at once', async ({
  page,
}) => {
  await open(page);
  const stake = (...swarms: string[]) =>
    page.evaluate((swarms) => window.together.stake(swarms).stake, swarms);
  expect(await stake('platform', 'support')).toBe('nothing');
  await write(page, RELEASE_WORDS);
  expect(await stake('platform')).toBe('nothing');
  expect(await stake('support')).toBe('nothing');
  expect(await stake('platform', 'support')).toBe('begun');
  await write(page, { title: '', body: '' });
  await page.evaluate(() => localStorage.setItem('anywhere/a', 'of a page that nobody knows'));
  expect(await stake('platform', 'support')).toBe('begun');
  await page.evaluate(() => localStorage.removeItem('anywhere/a'));
  await fill(page);
  await write(page, RELEASE_WORDS);
  expect(await lies(page)).toEqual([]);
  expect(await stake('platform', 'support')).toBe('begun');
  await page.evaluate(() => {
    const draft = window.together.session('support').board?.draft(null);
    if (draft) draft.body = 'In support';
  });
  expect(await stake('platform')).toBe('nothing');
  expect(await stake('support')).toBe('begun');
});

test('the last swarm is closed: signing out at its door would lose it', async ({
  page,
  swarms: { support },
}) => {
  await open(page);
  await write(page, RELEASE_WORDS);
  support.turnOut({ code: 'key_changed' });
  await expect(silent(page)).toHaveText(/^support/);
  await expect(silent(page)).not.toContainText('with words of hers');
  await signOut(page, 'platform');
  await expect(silent(page)).toContainText('with words of hers');
});

test('the browser is full: nothing goes', async ({ page }) => {
  await open(page);
  await write(page, RELEASE_WORDS);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  const [before] = await lies(page);
  const text = await page.evaluate((key) => localStorage.getItem(key), before ?? '');
  await signOut(page, 'platform');
  expect(await lies(page)).toEqual([before]);
  expect(await page.evaluate((key) => localStorage.getItem(key), before ?? '')).toBe(text);
  await write(page, { body: 'More than there is room for' });
  expect(await page.evaluate(() => window.together.hasUnkept)).toBe(true);
  expect((await shown(page)).body).toBe('More than there is room for');
  // It stands only on this page, and does not go with one swarm either.
  await choose(page, 'support', 'release');
  expect((await shown(page)).topics).toEqual(['release']);
});

test.describe('only one swarm is left', () => {
  test('its New post takes it over once, and only she chooses the topic', async ({
    page,
    swarms,
  }) => {
    const other = await another(await open(page), swarms);
    await write(page, RELEASE_WORDS);
    await choose(page, 'support', 'release');
    await expect.poll(async () => (await shown(other)).place).toBe('support');
    await page.evaluate(() => window.together.takeOver());
    expect((await own(page, 'platform')).body).toBe('');
    await signOut(page, 'support');
    for (const tab of [page, other]) {
      await expect.poll(() => shown(tab)).toEqual(RELEASE);
    }
    for (const tab of [page, other]) await tab.evaluate(() => window.together.takeOver());
    const taken = { body: 'It is out.', topics: [], waits: true };
    for (const tab of [page, other]) {
      await expect.poll(() => own(tab, 'platform')).toEqual(taken);
      expect(await shown(tab)).toEqual(EMPTY);
    }
    expect(await lies(page)).toEqual([]);
    await page.evaluate(() => {
      const draft = window.together.session('platform').board?.draft(null);
      if (draft) draft.topics = ['release'];
    });
    expect(await own(page, 'platform')).toEqual({ ...taken, topics: ['release'], waits: false });
  });

  test('its topic stays if it was chosen in this one', async ({ page }) => {
    await open(page);
    await write(page, RELEASE_WORDS);
    await choose(page, 'platform', 'release');
    await signOut(page, 'support');
    await page.evaluate(() => window.together.takeOver());
    const taken = { body: 'It is out.', topics: ['release'], waits: false };
    expect(await own(page, 'platform')).toEqual(taken);
    expect(await lies(page)).toEqual([]);
  });

  test('its own New post is begun: the other waits', async ({ page }) => {
    await open(page);
    await write(page, RELEASE_WORDS);
    const setOwn = (body: string) =>
      page.evaluate((body) => {
        const draft = window.together.session('platform').board?.draft(null);
        if (draft) draft.body = body;
      }, body);
    await setOwn('Her own');
    await signOut(page, 'support');
    await page.evaluate(() => window.together.takeOver());
    expect((await own(page, 'platform')).body).toBe('Her own');
    expect(await shown(page)).toEqual(RELEASE);
    await setOwn('');
    await page.evaluate(() => window.together.takeOver());
    expect((await own(page, 'platform')).body).toBe('It is out.');
  });

  test('the page was closed between the two steps: it is there only once', async ({ page }) => {
    await open(page);
    await write(page, RELEASE_WORDS);
    await signOut(page, 'support');
    const left = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((key) => key.startsWith('anywhere/')) ?? '';
      const text = localStorage.getItem(key) ?? '';
      window.together.takeOver();
      localStorage.setItem(key, text);
      return key;
    });
    await page.reload();
    expect(await lies(page)).toEqual([left]);
    await expect(page.getByText('In: dana in platform')).toBeVisible();
    await page.evaluate(() => window.together.takeOver());
    expect(await lies(page)).toEqual([]);
    expect((await own(page, 'platform')).body).toBe('It is out.');
  });

  test('one with the same body, begun in the same moment, is no copy', async ({ page }) => {
    await open(page);
    // The clock stands still.
    await write(page, { title: 'Release' });
    await page.evaluate(() => {
      const draft = window.together.session('platform').board?.draft(null);
      if (draft) draft.title = 'Her own';
    });
    await signOut(page, 'support');
    await page.evaluate(() => window.together.takeOver());
    expect(await shown(page)).toEqual({ ...EMPTY, title: 'Release' });
  });

  test('no room for it twice: it stays where it is', async ({ page }) => {
    await open(page);
    await write(page, RELEASE_WORDS);
    await signOut(page, 'support');
    await page.evaluate(() => {
      const { setItem } = Storage.prototype;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key.includes('/draft/')) throw new DOMException('full', 'QuotaExceededError');
        setItem.call(this, key, value);
      };
      window.together.takeOver();
    });
    expect(await shown(page)).toEqual(RELEASE);
    expect((await own(page, 'platform')).body).toBe('');
    expect(await lies(page)).toHaveLength(1);
  });
});

test.describe('its files', () => {
  const HOURS = 'Opening hours\n';
  const HASH = createHash('sha256').update(HOURS).digest('hex');

  /** Into the text, with a line of its own. */
  const add = (page: Page) =>
    page.evaluate(async (text) => {
      const { draft, uploads } = window.together;
      await uploads.add([new File([text], 'hours.txt')]);
      draft.body = 'See\n\n[hours.txt](<hours.txt>)';
      uploads.keep(['hours.txt']);
    }, HOURS);
  const states = (page: Page) =>
    page.evaluate(() => window.together.uploads.list.map(({ state }) => state).join());
  const sent = ({ calls }: Server) =>
    calls.filter((call) => call.type === 'send_part' && call.bytes).length;
  const onlyIn = (page: Page, swarm: string) =>
    page.evaluate((swarm) => window.together.stake([swarm]).files, swarm);

  test.beforeEach(async ({ page, swarms }) => {
    for (const [swarm, server] of Object.entries(swarms))
      await page.context().route(`**/s/${swarm}/files/*`, (route) => {
        const isThere = server.files.has(route.request().url().split('/').at(-1) ?? '');
        return route.fulfill(isThere ? { body: HOURS } : { status: 404 });
      });
    await open(page);
  });

  test('one waits for a place, and goes up once, whichever tab chooses it', async ({
    page,
    swarms,
  }) => {
    const { platform, support } = swarms;
    const other = await another(page, swarms);
    await add(page);
    expect(await states(page)).toBe('waiting');
    expect(await page.evaluate(() => window.together.hasUnkept)).toBe(true);
    await expect.poll(() => states(other)).toBe('waiting');
    // It is in no swarm yet, so signing out takes nothing from it.
    expect(await onlyIn(other, 'support')).toEqual([]);
    await choose(other, 'support', 'release');
    for (const tab of [page, other]) await expect.poll(() => states(tab)).toBe('there');
    expect([...support.files]).toEqual([HASH]);
    expect([sent(support), sent(platform)]).toEqual([1, 0]);
    expect(await page.evaluate(() => window.together.hasUnkept)).toBe(false);
  });

  test('the tab that has it is slow to hear of the place: the other does not call it gone', async ({
    page,
    swarms,
  }) => {
    const other = await another(page, swarms);
    await add(page);
    await expect.poll(() => states(other)).toBe('waiting');
    await page.evaluate(() => Object.assign(window.together.uploads, { goTo: () => {} }));
    await choose(other, 'support', 'release');
    await other.evaluate(() =>
      window.together.session('support').board?.ask({ type: 'subscriptions' }),
    );
    expect(await states(other)).toBe('waiting');
    await page.evaluate(() => {
      Reflect.deleteProperty(window.together.uploads, 'goTo');
      window.dispatchEvent(new Event('focus'));
    });
    await expect.poll(() => states(other)).toBe('there');
  });

  test('another place: it goes up there too, also after the page was loaded anew', async ({
    page,
    swarms: { platform, support },
  }) => {
    await add(page);
    await choose(page, 'support', 'release');
    await expect.poll(() => states(page)).toBe('there');
    await page.reload();
    await expect.poll(() => states(page)).toBe('there');
    await choose(page, 'platform', 'release');
    await expect.poll(() => states(page)).toBe('there');
    expect([...platform.files]).toEqual([HASH]);
    expect(sent(support)).toBe(1);
  });

  test('signed out of its place, and the page has it: it goes to the next', async ({
    page,
    swarms,
  }) => {
    await add(page);
    await choose(page, 'support', 'release');
    await expect.poll(() => states(page)).toBe('there');
    expect(await onlyIn(page, 'support')).toEqual([]);
    await signOut(page, 'support');
    expect(await states(page)).toBe('waiting');
    await choose(page, 'platform', 'release');
    await expect.poll(() => states(page)).toBe('there');
    expect([...swarms.platform.files]).toEqual([HASH]);
  });

  test('signed out of the only swarm that has it: it is named before, and gone after', async ({
    page,
  }) => {
    await add(page);
    await choose(page, 'support', 'release');
    await expect.poll(() => states(page)).toBe('there');
    await page.reload();
    await expect.poll(() => states(page)).toBe('there');
    expect(await onlyIn(page, 'support')).toEqual(['hours.txt']);
    expect(await onlyIn(page, 'platform')).toEqual([]);
    await signOut(page, 'support');
    await expect.poll(() => states(page)).toBe('gone');
    expect((await shown(page)).body).toBe('See\n\n[hours.txt](<hours.txt>)');
    // With the last one everything goes, and nobody asks about a file alone.
    expect(await onlyIn(page, 'platform')).toEqual([]);
  });

  test('signing out of its place holds it before any other tab can hear of that', async ({
    page,
  }) => {
    await add(page);
    await choose(page, 'support', 'release');
    await expect.poll(() => states(page)).toBe('there');
    const order = await page.evaluate(() => {
      const order: string[] = [];
      const { request } = navigator.locks;
      const { setItem } = Storage.prototype;
      navigator.locks.request = (...args: unknown[]) => {
        order.push(String(args[0]).replace(/[^/]*$/, ''));
        return Reflect.apply(request, navigator.locks, args);
      };
      Storage.prototype.setItem = function (key: string, value: string) {
        order.push(key.replace(/[^/]*$/, ''));
        setItem.call(this, key, value);
      };
      window.together.forget({ swarm: 'support', name: 'dana' });
      return order;
    });
    expect(order.slice(0, 2)).toEqual(['up/anywhere/', 'anywhere/']);
  });

  test('the last swarm has it: it is not named, because everything goes', async ({ page }) => {
    await add(page);
    await choose(page, 'platform', 'release');
    await expect.poll(() => states(page)).toBe('there');
    await page.reload();
    await expect.poll(() => states(page)).toBe('there');
    expect(await onlyIn(page, 'platform')).toEqual(['hours.txt']);
    await signOut(page, 'support');
    expect(await onlyIn(page, 'platform')).toEqual([]);
  });

  test('it does not go up on the line of the name before', async ({
    page,
    swarms: { support },
  }) => {
    await add(page);
    // Another tab has signed in there as moss, and this one has not heard of it yet.
    await page.evaluate(() => localStorage.setItem('name/support', 'moss'));
    await choose(page, 'support', 'release');
    await page.evaluate(() =>
      window.together.session('platform').board?.ask({ type: 'subscriptions' }),
    );
    expect(await states(page)).toBe('waiting');
    expect(sent(support)).toBe(0);
    support.name = 'moss';
    await support.cut();
    await page.clock.runFor(1_000);
    await expect.poll(() => states(page)).toBe('there');
  });

  test('two lie there: the other one is asked too, by the servers that have its files', async ({
    page,
  }) => {
    await add(page);
    await choose(page, 'support', 'release');
    await expect.poll(() => states(page)).toBe('there');
    await page.evaluate((hash) => {
      const [key = ''] = Object.keys(localStorage).filter((key) => key.startsWith('anywhere/'));
      const text = (localStorage.getItem(key) ?? '').replaceAll('hours.txt', 'later.txt');
      const begun = JSON.parse(text);
      begun.text.changedAt += 5;
      begun.homes = { [hash]: ['platform'] };
      localStorage.setItem('anywhere/later', JSON.stringify(begun));
    }, HASH);
    // On view is the first, and this page has its bytes.
    expect(await onlyIn(page, 'support')).toEqual([]);
    expect(await onlyIn(page, 'platform')).toEqual(['later.txt']);
    await page.reload();
    // Now it is the later one, and by now both swarms have its file.
    await expect.poll(() => states(page)).toBe('there');
    expect(await onlyIn(page, 'support')).toEqual(['hours.txt']);
    expect(await onlyIn(page, 'platform')).toEqual([]);
  });

  test('three lie there with a file of one name: it is named once', async ({ page }) => {
    await add(page);
    await choose(page, 'support', 'release');
    await expect.poll(() => states(page)).toBe('there');
    await page.evaluate(() => {
      const [key = ''] = Object.keys(localStorage).filter((key) => key.startsWith('anywhere/'));
      const text = localStorage.getItem(key) ?? '';
      for (const other of ['one', 'two']) localStorage.setItem(`anywhere/${other}`, text);
    });
    expect(await onlyIn(page, 'support')).toEqual(['hours.txt']);
  });

  test('two lie there: each is taken over with its own', async ({ page, swarms }) => {
    await add(page);
    await page.evaluate(() => {
      const [key = ''] = Object.keys(localStorage).filter((key) => key.startsWith('anywhere/'));
      const begun = JSON.parse(localStorage.getItem(key) ?? '');
      const { body, changedAt } = begun.text;
      const text = { ...begun.text, body: body.replace('See', 'Later'), changedAt: changedAt + 5 };
      localStorage.setItem('anywhere/later', JSON.stringify({ ...begun, text }));
    });
    await signOut(page, 'support');
    await page.evaluate(() => window.together.takeOver());
    expect((await own(page, 'platform')).body).toMatch(/^See/);
    await expect.poll(() => sent(swarms.platform)).toBe(1);
    expect((await shown(page)).body).toMatch(/^Later/);
  });

  test('another tab knows of a server too: both stay known', async ({ page, swarms }) => {
    let answer = () => {};
    swarms.support.onCall = ({ type }) =>
      type !== 'send_part' || new Promise((resolve) => (answer = () => resolve(true)));
    await add(page);
    await choose(page, 'support', 'release');
    await expect.poll(() => states(page)).toBe('sending');
    const homes = (more: object) =>
      page.evaluate((more) => {
        const [key = ''] = Object.keys(localStorage).filter((key) => key.startsWith('anywhere/'));
        const begun = JSON.parse(localStorage.getItem(key) ?? '');
        Object.assign(begun.homes, more);
        localStorage.setItem(key, JSON.stringify(begun));
        return begun.homes;
      }, more);
    await homes({ other: ['platform'] });
    swarms.support.onCall = () => true;
    answer();
    await expect.poll(() => states(page)).toBe('there');
    expect(await homes({})).toEqual({ other: ['platform'], [HASH]: ['support'] });
  });

  test('one is gone, another is still to go up: both are said', async ({ page }) => {
    await add(page);
    await choose(page, 'support', 'release');
    await expect.poll(() => states(page)).toBe('there');
    await page.reload();
    await expect.poll(() => states(page)).toBe('there');
    await page.evaluate(async () => {
      const { draft, uploads } = window.together;
      await uploads.add([new File(['b'], 'b.txt')]);
      draft.body += '\n\n[b.txt](<b.txt>)';
      uploads.keep(['hours.txt', 'b.txt']);
    });
    await expect.poll(() => states(page)).toBe('there,there');
    await signOut(page, 'support');
    await expect.poll(() => states(page)).toBe('gone,waiting');
  });

  test('two swarms have it: signing out of one loses nothing', async ({ page }) => {
    await add(page);
    for (const place of ['platform', 'support']) {
      await choose(page, place, 'release');
      await expect.poll(() => states(page)).toBe('there');
    }
    await page.reload();
    await expect.poll(() => states(page)).toBe('there');
    expect(await onlyIn(page, 'support')).toEqual([]);
    await signOut(page, 'support');
    await choose(page, 'platform', 'release');
    await expect.poll(() => states(page)).toBe('there');
  });

  test('the only tab that had it is closed: the other one says so', async ({ page, swarms }) => {
    const other = await another(page, swarms);
    await add(page);
    await expect.poll(() => states(other)).toBe('waiting');
    await page.close();
    await expect.poll(() => states(other)).toBe('gone');
  });

  test('taken over, it goes up in the swarm that is left', async ({ page, swarms }) => {
    await add(page);
    await signOut(page, 'support');
    await page.evaluate(() => window.together.takeOver());
    const taken = () =>
      page.evaluate(() => {
        const uploads = window.together.session('platform').board?.uploads(null);
        return uploads?.list.map(({ state }) => state).join();
      });
    await expect.poll(taken).toBe('there');
    expect([...swarms.platform.files]).toEqual([HASH]);
  });
});
