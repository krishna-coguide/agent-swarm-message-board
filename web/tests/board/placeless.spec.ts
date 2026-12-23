// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { createHash } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { type Laid, layAnywhere } from './laid';
import { Server } from './server';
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
  await layAnywhere(tab);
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

/** Before this page writes a New post without a swarm once, `act` is done. */
async function meanwhile(page: Page, act: () => Promise<unknown>): Promise<void> {
  await page.route('**/meanwhile', async (route) => {
    await act();
    await route.fulfill();
  });
  await page.evaluate(() => {
    const { setItem } = Storage.prototype;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.includes('anywhere/')) {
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

/** Everything that one tab has written until now has come to the other. */
async function hasHeard(from: Page, to: Page): Promise<void> {
  const mark = crypto.randomUUID();
  await to.evaluate(() =>
    window.addEventListener('storage', ({ key, newValue }) => {
      if (key === 'mark') document.title = newValue ?? '';
    }),
  );
  await from.evaluate((mark) => localStorage.setItem('mark', mark), mark);
  await expect(to).toHaveTitle(mark);
}

/** The page stands still until `act` is done. Before it hears of that, it signs out of `leaves`. */
async function stopped(page: Page, act: () => Promise<unknown>, leaves?: string): Promise<void> {
  await page.route('**/stopped', async (route) => {
    await act();
    await route.fulfill();
  });
  await page.evaluate((leaves) => {
    const request = new XMLHttpRequest();
    request.open('GET', '/stopped', false);
    request.send();
    if (leaves) window.together.forget({ swarm: leaves, name: 'dana' });
  }, leaves);
}
/** What the browser keeps with this word in it, in its name or in itself. */
const left = (page: Page, word: string) =>
  page.evaluate((word) => {
    const all = Object.entries(localStorage).map((one) => one.join(' '));
    return all.filter((one) => one.includes(word));
  }, word);
const stakeOf = (page: Page, swarm: string) =>
  page.evaluate((swarm) => window.together.stake([swarm]).stakes, swarm);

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
    const owner = { swarm: 'support', name: 'dana' };
    const all = window.lying();
    for (const key of Object.keys(localStorage))
      if (key.includes('/anywhere/')) localStorage.removeItem(key);
    for (const one of all) window.lay({ ...one, owner });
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
  await page.evaluate(() => window.lying().forEach((one) => window.lay({ ...one, id: 'other' })));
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
  expect(await page.evaluate(() => window.together.unkept)).not.toBe(null);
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
  expect(await page.evaluate(() => window.together.unkept)).toBe(null);
});

test.describe('a post that was begun without a swarm, and that support does not take', () => {
  const NEAR = {
    code: 'near_topic',
    topic: 'release',
    near: { name: 'releases', posts: 3, last: 1 },
  } as const;

  /** As New post does it: the text is on its way, and the next one begins. */
  const post = (page: Page) =>
    page.evaluate(() => {
      const { draft, draftBoard } = window.together;
      const { id, place, title, body, topics, new_topics, files, about } = draft;
      const call = { type: 'post', title: title.trim(), body } as const;
      const rest = { topics: [...topics], new_topics: [...new_topics], files };
      draftBoard?.send({ ...call, ...rest }, null, about, id);
      Object.assign(draft, { title: '', body: '', files: [] });
      if (place) draft.choose(place, [], []);
      return id;
    });
  const refused = (page: Page) =>
    page.evaluate(() => {
      const sents = window.together.session('support').board?.unsettled ?? [];
      return sents.filter(({ state }) => state.type === 'refused').length;
    });
  const takeBack = (page: Page) =>
    page.evaluate(() => window.together.session('support').board?.unsettled[0]?.takeBack());
  const stake = (page: Page, ...swarms: string[]) =>
    page.evaluate((swarms) => window.together.stake(swarms), swarms);
  const texts = (page: Page) =>
    page.evaluate(() =>
      window
        .lying()
        .map(({ text, place }) => [text.body, place?.swarm ?? null])
        .sort(),
    );
  const PLACED = { ...RELEASE, place: 'support', topics: ['release'] };

  /** Its ID. */
  async function send(page: Page, support: Server): Promise<string> {
    support.takesNothing = NEAR;
    await write(page, { title: 'Release ', body: 'It is out.' });
    await choose(page, 'support', 'release');
    const id = await post(page);
    await expect.poll(() => refused(page)).toBe(1);
    return id;
  }

  test.beforeEach(async ({ page }) => {
    await open(page);
  });

  test("it joins neither support's own New post nor the next one, also loaded anew", async ({
    page,
    swarms: { support },
  }) => {
    const id = await send(page, support);
    await page.evaluate(() => {
      const draft = window.together.session('support').board?.draft(null);
      if (draft) draft.body = 'Only for support';
    });
    await write(page, { body: 'The next' });
    await page.reload();
    await expect.poll(() => refused(page)).toBe(1);
    expect((await shown(page)).body).toBe('The next');
    await takeBack(page);
    expect(await shown(page)).toEqual(PLACED);
    expect(await page.evaluate(() => window.together.draft.id)).toBe(id);
    expect((await own(page, 'support')).body).toBe('Only for support');
    expect(await refused(page)).toBe(0);
    await page.reload();
    expect(await shown(page)).toEqual(PLACED);
    expect(await texts(page)).toEqual([
      ['It is out.', 'support'],
      ['The next', null],
    ]);
  });

  test('a crash left the draft too: it is one again, but with other words both stay', async ({
    page,
    swarms: { support },
  }) => {
    const id = await send(page, support);
    const lay = (body: string) =>
      page.evaluate(
        ([id, body]) => {
          const who = { swarm: 'support', name: 'dana' };
          const text = { title: 'Release ', body, topics: ['release'], new_topics: [], files: [] };
          const rest = { to: null, about: null, awaitsPlace: false, changedAt: 1 };
          window.lay({ id, owner: who, place: who, text: { ...text, ...rest } });
        },
        [id, body] as const,
      );
    await lay('It is out.');
    await takeBack(page);
    expect(await texts(page)).toEqual([['It is out.', 'support']]);
    await post(page);
    await expect.poll(() => refused(page)).toBe(1);
    await lay('It is not out.');
    await takeBack(page);
    expect((await shown(page)).body).toBe('It is out.');
    expect(await texts(page)).toEqual([
      ['It is not out.', 'support'],
      ['It is out.', 'support'],
    ]);
  });

  test('another tab takes it back while this one is away: it goes out from neither, and lies there once', async ({
    page,
    swarms,
  }) => {
    const { support } = swarms;
    support.onCall = ({ type }) => {
      if (type !== 'post') return true;
      support.away = page;
      return false;
    };
    await write(page, RELEASE_WORDS);
    await choose(page, 'support', 'release');
    await post(page);
    await expect.poll(() => support.away).toBe(page);
    support.onCall = () => true;
    support.takesNothing = NEAR;
    // Opened while it is on its way, a tab brings it too.
    const other = await another(page, swarms);
    await expect.poll(() => refused(other)).toBe(1);
    await takeBack(other);
    support.takesNothing = null;

    const before = support.calls.length;
    support.away = null;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    // What was on its way would go before this.
    const since = () => support.calls.slice(before).map(({ type }) => type);
    await expect.poll(since).toContain('subscriptions');
    expect(since()).not.toContain('post');
    expect(support.items).toEqual([]);
    for (const tab of [page, other]) expect(await shown(tab)).toEqual(PLACED);
    expect(await texts(page)).toEqual([['It is out.', 'support']]);
    await page.reload();
    await expect.poll(() => shown(page)).toEqual(PLACED);
    expect(since()).not.toContain('post');
  });

  test("somebody else's draft lies under its ID: his is not written over", async ({
    page,
    swarms: { support },
  }) => {
    const id = await send(page, support);
    const his = '{"text":"of another page"}';
    await page.evaluate(
      ([id, his]) => {
        localStorage.setItem(`of/support/moss/anywhere/${id}`, '{}');
        localStorage.setItem(`anywhere/${id}`, his);
      },
      [id, his] as const,
    );
    await takeBack(page);
    expect(await shown(page)).toEqual(PLACED);
    expect(await page.evaluate((key) => localStorage.getItem(key), `anywhere/${id}`)).toBe(his);
  });

  test('another tab signs moss in there: she still finds it, without a place', async ({
    page,
    swarms: { support },
  }) => {
    await send(page, support);
    await page.evaluate(() => localStorage.setItem('name/support', 'moss'));
    await takeBack(page);
    expect(await shown(page)).toEqual(RELEASE);
  });

  test('no room for it: it stands on this page, and closing would lose it', async ({
    page,
    swarms: { support },
  }) => {
    await send(page, support);
    await fill(page);
    await takeBack(page);
    expect(await shown(page)).toEqual(PLACED);
    expect(await lies(page)).toEqual([]);
    expect(await page.evaluate(() => window.together.unkept)).toBe('words');
    await signOut(page, 'support');
    expect(await shown(page)).toEqual(RELEASE);
  });

  test('signed out of support: it stays, behind what she is writing now', async ({
    page,
    swarms: { support },
  }) => {
    await send(page, support);
    await write(page, { body: 'The next' });
    await page.evaluate(async () => {
      const { draft, uploads } = window.together;
      await uploads.add([new File(['open'], 'hours.txt')]);
      draft.body = 'The next\n\n[hours.txt](<hours.txt>)';
      uploads.keep(['hours.txt']);
    });
    const files = () =>
      page.evaluate(() => window.together.uploads.list.map(({ upload }) => upload.source?.size));
    expect((await stake(page, 'support')).stakes).toEqual([]);
    expect((await stake(page, 'platform', 'support')).stakes).toEqual(['begun']);
    await signOut(page, 'support');
    expect((await shown(page)).body).toMatch(/^The next/);
    expect(await files()).toEqual([4]);
    expect(await texts(page)).toEqual([
      ['It is out.', null],
      [expect.stringMatching(/^The next/), null],
    ]);
  });

  test('she has written on before the refusal came: signed out, that stays in front, also loaded anew', async ({
    page,
    swarms: { support },
  }) => {
    const { promise, resolve } = Promise.withResolvers<boolean>();
    support.onCall = ({ type }) => type !== 'post' || promise;
    support.takesNothing = NEAR;
    await write(page, RELEASE_WORDS);
    await choose(page, 'support', 'release');
    await post(page);
    await page.clock.runFor(1_000);
    await write(page, { body: 'The next' });
    await page.clock.runFor(1_000);
    resolve(true);
    await expect.poll(() => refused(page)).toBe(1);
    await signOut(page, 'support');
    await page.reload();
    expect((await shown(page)).body).toBe('The next');
    expect(await texts(page)).toHaveLength(2);
  });

  test('signed out of support: what it sent is gone from the page, and her words stay', async ({
    page,
    swarms: { support },
  }) => {
    support.store('mail-desk', null, 'Promises');
    await expect(page.getByText('Promises in support')).toBeVisible();
    await send(page, support);
    await write(page, { body: 'The next' });
    // As whoever remembers what was open there.
    const board = await page.evaluateHandle(() => window.together.session('support').board);
    const title = () => board.evaluate((board) => board?.row(1)?.listed.kind);
    expect(await title()).toMatchObject({ title: 'Promises' });
    await signOut(page, 'support');
    expect(await title()).toBeUndefined();
    expect((await shown(page)).body).toBe('The next');
    expect(await texts(page)).toEqual([
      ['It is out.', null],
      ['The next', null],
    ]);
  });

  test.describe('it waits in the queue', () => {
    test.beforeEach(async ({ page, swarms: { support } }) => {
      support.takesNothing = { code: 'over_limit', limit: 'items', seconds: 600 };
      await write(page, RELEASE_WORDS);
      await choose(page, 'support', 'release');
      await post(page);
      const states = () =>
        page.evaluate(() => {
          const sents = window.together.session('support').board?.unsettled ?? [];
          return sents.map(({ state }) => state.type);
        });
      await expect.poll(states).toEqual(['queued']);
      support.takesNothing = null;
    });
    test.afterEach(async ({ page, swarms: { support } }) => {
      await page.clock.runFor(700_000);
      expect(support.calls.filter(({ type }) => type === 'post')).toHaveLength(1);
    });

    test('signed out of support it stays, and does not go out any more', async ({ page }) => {
      expect((await stake(page, 'support')).stakes).toEqual([]);
      await signOut(page, 'support');
      expect(await shown(page)).toEqual(RELEASE);
    });

    test('her press takes it back, and it does not go out any more', async ({ page }) => {
      await takeBack(page);
      expect(await shown(page)).toEqual(PLACED);
    });
  });

  test('it stands only on this page, and another tab signs out of support: it stays', async ({
    page,
    swarms,
  }) => {
    const other = await another(page, swarms);
    await page.evaluate(() => {
      const { setItem } = Storage.prototype;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key.includes('/sent/')) throw new DOMException('full', 'QuotaExceededError');
        setItem.call(this, key, value);
      };
    });
    await send(page, swarms.support);
    await signOut(other, 'support');
    await expect.poll(() => shown(page)).toEqual(RELEASE);
    expect(await texts(page)).toEqual([['It is out.', null]]);
  });

  /** She is out of support and in again in `tab`, as the door does it. */
  async function outAndIn(tab: Page): Promise<void> {
    await signOut(tab, 'support');
    await tab.evaluate(() => {
      localStorage.setItem('of/support/dana/in', '');
      localStorage.setItem('name/support', 'dana');
      window.together.letIn('support');
    });
    await expect(tab.getByText('dana in support')).toBeVisible();
  }
  const statesIn = (tab: Page) =>
    tab.evaluate(() => {
      const sents = window.together.session('support').board?.unsettled ?? [];
      return sents.map(({ state }) => state.type);
    });
  const OVER = { code: 'over_limit', limit: 'items', seconds: 60 } as const;

  for (const [what, refusal, state] of [
    ['waits', OVER, 'queued'],
    ['was refused', NEAR, 'refused'],
  ] as const)
    test(`out of support and in again before this tab hears of it: what ${what} there since stays there`, async ({
      page,
      swarms,
    }) => {
      const { support } = swarms;
      const other = await another(page, swarms);
      await stopped(page, async () => {
        await outAndIn(other);
        support.takesNothing = refusal;
        await write(other, RELEASE_WORDS);
        await choose(other, 'support', 'release');
        await post(other);
        await expect.poll(() => statesIn(other)).toEqual([state]);
      });
      await hasHeard(other, page);
      await hasHeard(page, other);
      expect(await left(page, 'It is out.')).toEqual([
        expect.stringMatching(/^of\/support\/dana\/sent\//),
      ]);
      expect(await statesIn(other)).toEqual([state]);
      expect(await statesIn(page)).toEqual(['refused']);
      if (refusal !== OVER) return;
      support.takesNothing = null;
      const posts = () => support.calls.filter(({ type }) => type === 'post').length;
      const before = posts();
      await expect(async () => {
        await page.clock.runFor(5_000);
        expect(await statesIn(other)).toEqual([]);
      }).toPass({ intervals: [20] });
      await expect.poll(() => statesIn(page)).toEqual([]);
      expect(posts()).toBe(before + 1);
    });

  test('no room, out of support and in again before this tab hears of it: what stands only here stays', async ({
    page,
    swarms,
  }) => {
    const other = await another(page, swarms);
    await page.evaluate(() => {
      const { setItem } = Storage.prototype;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key.includes('/sent/')) throw new DOMException('full', 'QuotaExceededError');
        setItem.call(this, key, value);
      };
    });
    await send(page, swarms.support);
    await stopped(page, () => outAndIn(other));
    await hasHeard(other, page);
    expect(await statesIn(page)).toEqual(['refused']);
    expect(await texts(page)).toEqual([]);
  });

  /** Of the words that one tab empties step by step the other still sees `seen` when she signs out of
   * support there, and it goes on only once they are gone. */
  for (const [seen, isTaken] of [
    ['Release It is out.', true],
    [' It is out.', false],
    [' ', false],
  ] as const)
    test(`another tab signs out and still sees "${seen}": ${isTaken ? 'what is posted' : 'half of it'} does not come back`, async ({
      page,
      swarms,
    }) => {
      const { support } = swarms;
      const other = await another(page, swarms);
      if (!isTaken) support.takesNothing = NEAR;
      await write(page, RELEASE_WORDS);
      await choose(page, 'support', 'release');
      await hasHeard(page, other);
      const wouldWrite = Promise.withResolvers<boolean>();
      const isEmptied = Promise.withResolvers<boolean>();
      await meanwhile(other, async () => {
        wouldWrite.resolve(true);
        await isEmptied.promise;
      });
      let isOut: Promise<unknown> | undefined;
      const words = (tab: Page) =>
        tab.evaluate(() => {
          const key = Object.keys(localStorage).find((key) => key.startsWith('anywhere/')) ?? '';
          const { text } = JSON.parse(localStorage.getItem(key) ?? '{}');
          return text && `${text.title} ${text.body}`;
        });
      await page.route('**/step', async (route) => {
        await expect.poll(() => words(other)).toBe(seen);
        isOut = signOut(other, 'support');
        await Promise.race([wouldWrite.promise, isOut]);
        await route.fulfill();
      });
      await page.evaluate((seen) => {
        const { setItem, removeItem } = Storage.prototype;
        let isDone = false;
        const step = (key: string) => {
          const { text } = JSON.parse(localStorage.getItem(key) ?? '{}');
          if (isDone || !key.startsWith('anywhere/') || `${text.title} ${text.body}` !== seen)
            return;
          isDone = true;
          const request = new XMLHttpRequest();
          request.open('GET', '/step', false);
          request.send();
        };
        Storage.prototype.setItem = function (key: string, value: string) {
          step(key);
          setItem.call(this, key, value);
        };
        Storage.prototype.removeItem = function (key: string) {
          step(key);
          removeItem.call(this, key);
        };
      }, seen);
      await post(page);
      isEmptied.resolve(true);
      await isOut;
      await hasHeard(other, page);
      const left = isTaken ? EMPTY : RELEASE;
      for (const isAnew of [false, true]) {
        if (isAnew) await page.reload();
        await expect.poll(() => shown(page)).toEqual(left);
        expect(await lies(page)).toHaveLength(isTaken ? 0 : 1);
      }
    });

  test('another tab signs out and brings it back before this one hears of it: it stays', async ({
    page,
    swarms,
  }) => {
    const other = await another(page, swarms);
    await send(page, swarms.support);
    await hasHeard(page, other);
    await stopped(page, () => signOut(other, 'support'));
    await hasHeard(other, page);
    for (const isAnew of [false, true]) {
      if (isAnew) await page.reload();
      await expect.poll(() => shown(page)).toEqual(RELEASE);
      expect(await lies(page)).toHaveLength(1);
    }
  });

  for (const isTaken of [false, true])
    test(`moss has come in at platform: ${isTaken ? 'taken back' : 'signed out of support'} he does not see it`, async ({
      page,
      swarms: { support },
    }) => {
      await send(page, support);
      await page.evaluate(() => localStorage.setItem('name/platform', 'moss'));
      if (isTaken) await takeBack(page);
      await signOut(page, 'support');
      expect(await shown(page)).toEqual(EMPTY);
      await page.evaluate(() => {
        localStorage.setItem('name/platform', 'dana');
        window.together.draft.look();
      });
      expect(await shown(page)).toEqual(RELEASE);
    });

  test('stored or thrown away, nothing says any more whose it was', async ({
    page,
    swarms: { support },
  }) => {
    const left = () =>
      page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes('anywhere/')));
    await write(page, RELEASE_WORDS);
    await choose(page, 'support', 'release');
    await post(page);
    await expect.poll(() => support.items.length).toBe(1);
    await expect.poll(left).toEqual([]);
    await send(page, support);
    expect(await left()).toHaveLength(2);
    await page.evaluate(() => window.together.session('support').board?.unsettled[0]?.throwAway());
    expect(await left()).toEqual([]);
  });

  test('begun in support alone, it goes with that, and she is asked', async ({
    page,
    swarms: { support },
  }) => {
    const id = await send(page, support);
    // As if she had come into platform only since.
    await page.evaluate((id) => localStorage.removeItem(`of/platform/dana/anywhere/${id}`), id);
    expect((await stake(page, 'support')).stakes).toEqual(['begun']);
    await signOut(page, 'support');
    expect(await shown(page)).toEqual(EMPTY);
    expect(await page.evaluate(() => Object.values(localStorage).join())).not.toContain('Release');
  });

  test('support lets nobody in on this page: signing out keeps it all the same', async ({
    page,
    swarms: { support },
  }) => {
    await send(page, support);
    support.refusal = { code: 'swarm_closed' };
    await page.reload();
    await expect(silent(page)).toHaveText(/swarm_closed.*with words of hers/s);
    expect((await stake(page, 'support')).stakes).toEqual([]);
    await signOut(page, 'support');
    expect(await shown(page)).toEqual(RELEASE);
  });

  test.describe('its file is only in support', () => {
    const states = (page: Page) =>
      page.evaluate(() => window.together.uploads.list.map(({ state }) => state));
    const isReady = (page: Page) => page.evaluate(() => window.together.uploads.isReady);

    test.beforeEach(async ({ page, swarms: { support } }) => {
      await write(page, { title: 'Hours' });
      await choose(page, 'support', 'release');
      await page.evaluate(async () => {
        const { draft, uploads } = window.together;
        await uploads.add([new File(['open'], 'hours.txt')]);
        draft.body = '[hours.txt](<hours.txt>)';
        uploads.keep(['hours.txt']);
      });
      await expect.poll(() => states(page)).toEqual(['there']);
      support.takesNothing = NEAR;
      await post(page);
      await expect.poll(() => refused(page)).toBe(1);
      await page.reload();
      await expect.poll(() => refused(page)).toBe(1);
      expect(await stake(page, 'support')).toMatchObject({
        stakes: [],
        files: ['hours.txt'],
      });
    });

    test('taken back it is there again', async ({ page }) => {
      await takeBack(page);
      expect((await shown(page)).place).toBe('support');
      await expect.poll(() => states(page)).toEqual(['there']);
    });

    test('signed out of support she has to add it again before she can post', async ({ page }) => {
      await signOut(page, 'support');
      expect((await shown(page)).title).toBe('Hours');
      await expect.poll(() => states(page)).toEqual(['gone']);
      expect(await isReady(page)).toBe(false);
    });
  });
});

test('signed out of its place: nothing of that swarm is left, neither by name nor by its files', async ({
  page,
  swarms,
}) => {
  const other = await another(await open(page), swarms);
  await write(page, { title: 'Release' });
  await choose(page, 'support', 'builds');
  await page.evaluate(async () => {
    const { draft, uploads } = window.together;
    await uploads.add([new File(['open'], 'hours.txt')]);
    draft.body = '[hours.txt](<hours.txt>)';
    uploads.keep(['hours.txt']);
  });
  await expect
    .poll(() => page.evaluate(() => window.together.uploads.list.map(({ state }) => state)))
    .toEqual(['there']);
  await hasHeard(page, other);
  await signOut(other, 'support');
  await hasHeard(other, page);
  await expect.poll(() => shown(page)).toMatchObject({ title: 'Release', place: null, topics: [] });
  for (const word of ['support', 'builds']) expect(await left(page, word)).toEqual([]);
});

test('a topic is chosen in support while another tab signs out there: nothing of it is left', async ({
  page,
  swarms,
}) => {
  const other = await another(await open(page), swarms);
  await write(page, RELEASE_WORDS);
  await hasHeard(page, other);
  await meanwhile(page, () => signOut(other, 'support'));
  await choose(page, 'support', 'builds');
  await hasHeard(other, page);
  await expect.poll(() => shown(page)).toEqual(RELEASE);
  for (const word of ['support', 'builds']) expect(await left(page, word)).toEqual([]);
});

test('two tabs choose at the same moment: both show the same, and no topic without its swarm', async ({
  page,
  swarms,
}) => {
  const other = await another(await open(page), swarms);
  await write(page, RELEASE_WORDS);
  await hasHeard(page, other);
  await meanwhile(page, () => choose(other, 'platform', 'builds'));
  await choose(page, 'support', 'release');
  await hasHeard(page, other);
  await hasHeard(other, page);
  const seen = await shown(page);
  const of = { platform: ['builds'], support: ['release'] }[seen.place ?? ''] ?? [];
  expect(seen).toEqual({ ...RELEASE, place: seen.place, topics: of });
  expect(await shown(other)).toEqual(seen);
  await page.reload();
  expect(await shown(page)).toEqual(seen);
});

test('two tabs leave two of three swarms at the same moment: it stays until she leaves the third', async ({
  page,
  swarms,
}) => {
  await open(page);
  const works = new Server('works');
  await page.evaluate(() => localStorage.setItem('name/works', 'dana'));
  const tabs = [
    await another(page, { ...swarms, works }),
    await another(page, { ...swarms, works }),
  ];
  const [one, two] = tabs as [Page, Page];
  await page.close();
  await write(one, RELEASE_WORDS);
  await choose(one, 'support', 'release');
  await hasHeard(one, two);
  await stopped(one, () => signOut(two, 'platform'), 'support');
  await hasHeard(one, two);
  await hasHeard(two, one);
  for (const tab of [one, two]) await expect.poll(() => shown(tab)).toEqual(RELEASE);
  expect(await lies(one)).toHaveLength(1);
  expect(await stakeOf(one, 'works')).toEqual(['begun']);
  await signOut(one, 'works');
  await expect.poll(() => shown(two)).toEqual(EMPTY);
  await two.evaluate(() => localStorage.removeItem('mark'));
  expect(await one.evaluate(() => Object.keys(localStorage))).toEqual([]);
});

test('two tabs leave the last two swarms at the same moment: nothing stays', async ({
  page,
  swarms,
}) => {
  const other = await another(await open(page), swarms);
  await write(page, RELEASE_WORDS);
  await choose(page, 'support', 'release');
  await hasHeard(page, other);
  await stopped(page, () => signOut(other, 'platform'), 'support');
  await hasHeard(page, other);
  await hasHeard(other, page);
  for (const tab of [page, other]) await expect.poll(() => shown(tab)).toEqual(EMPTY);
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['mark']);
});

test('moss comes in where she has left: he never sees it, and before it goes she is asked', async ({
  page,
}) => {
  await open(page);
  await write(page, RELEASE_WORDS);
  await signOut(page, 'support');
  await page.evaluate(() => localStorage.setItem('name/support', 'moss'));
  expect(await stakeOf(page, 'support')).toEqual([]);
  expect(await stakeOf(page, 'platform')).toEqual(['begun']);
  await signOut(page, 'platform');
  expect(await shown(page)).toEqual(EMPTY);
  expect(await left(page, 'Release')).toEqual([]);
});

test('out of support and in again before this tab hears of it: what she has begun there since stays', async ({
  page,
  swarms,
}) => {
  const other = await another(await open(page), swarms);
  await write(page, RELEASE_WORDS);
  await hasHeard(page, other);
  await stopped(page, async () => {
    await signOut(other, 'support');
    await other.evaluate(() => {
      localStorage.setItem('of/support/dana/in', '');
      localStorage.setItem('name/support', 'dana');
      localStorage.setItem('of/support/dana/anywhere/new', '{}');
      localStorage.setItem('anywhere/new', JSON.stringify({ text: { body: 'Begun since' } }));
    });
  });
  await hasHeard(other, page);
  expect(await left(page, 'Begun since')).toHaveLength(1);
  expect(await left(page, 'It is out.')).toHaveLength(1);
});

test('out of support, and in again in a tab from before an update: what she has begun there since stays', async ({
  page,
  swarms,
}) => {
  const other = await another(await open(page), swarms);
  await stopped(page, async () => {
    await signOut(other, 'support');
    await other.evaluate(() => {
      // It knows nothing of a mark.
      localStorage.setItem('name/support', 'dana');
      localStorage.setItem('of/support/dana/draft/new', JSON.stringify({ body: 'Begun since' }));
    });
  });
  await hasHeard(other, page);
  expect(await left(page, 'Begun since')).toHaveLength(1);
  await signOut(other, 'support');
  await hasHeard(other, page);
  expect(await left(page, 'of/support/dana/')).toEqual([]);
});

for (const [what, isOut, isMossOut] of [
  ['out of support and in again, then moss is in', true, false],
  ['out of support and in again, then moss was in', true, true],
  ['the browser has had no room for the name of moss', false, true],
] as const)
  test(`${what}, before this tab hears of it: what is only hers there stays`, async ({
    page,
    swarms,
  }) => {
    const other = await another(await open(page), swarms);
    await stopped(page, async () => {
      if (isOut) await signOut(other, 'support');
      await other.evaluate((isMossOut) => {
        // As `remember` does it.
        localStorage.setItem('of/support/dana/in', '');
        localStorage.setItem('name/support', 'dana');
        localStorage.setItem('of/support/dana/anywhere/new', '{}');
        localStorage.setItem('anywhere/new', JSON.stringify({ text: { body: 'Begun since' } }));
        if (isMossOut) localStorage.removeItem('name/support');
        else localStorage.setItem('name/support', 'moss');
      }, isMossOut);
    });
    await hasHeard(other, page);
    expect(await left(page, 'Begun since')).toHaveLength(1);
  });

test('this tab writes something of support while another one signs out there: nothing of it stays', async ({
  page,
  swarms,
}) => {
  const other = await another(await open(page), swarms);
  await write(page, RELEASE_WORDS);
  await hasHeard(page, other);
  await other.route('**/between', async (route) => {
    // As when the server throws this tab out.
    await page.evaluate(() => localStorage.setItem('of/support/dana/refused', '1'));
    await route.fulfill();
  });
  await other.evaluate(() => {
    const { removeItem } = Storage.prototype;
    Storage.prototype.removeItem = function (key: string) {
      if (key === 'name/support') {
        const request = new XMLHttpRequest();
        request.open('GET', '/between', false);
        request.send();
      }
      removeItem.call(this, key);
    };
  });
  await signOut(other, 'support');
  await hasHeard(other, page);
  await hasHeard(page, other);
  for (const tab of [page, other]) expect(await left(tab, 'of/support/dana/')).toEqual([]);
  expect(await shown(page)).toEqual(RELEASE);
});

test('she has left its place, and what is kept is older than what stands here: nothing of it comes back', async ({
  page,
}) => {
  await open(page);
  await write(page, RELEASE_WORDS);
  await choose(page, 'support', 'builds');
  // Another tab did it, and this one has not heard of it.
  await page.evaluate(() => {
    for (const { id, text } of window.lying()) {
      const { title, body } = text;
      const older = { title, body, changedAt: Number(text.changedAt) - 1 };
      localStorage.removeItem(`of/support/dana/anywhere/${id}`);
      localStorage.setItem(`anywhere/${id}`, JSON.stringify({ text: older }));
    }
    localStorage.removeItem('name/support');
  });
  await write(page, { body: 'It is out, all of it.' });
  const now = { ...RELEASE, body: 'It is out, all of it.' };
  expect(await shown(page)).toEqual(now);
  for (const word of ['builds', 'of/support/dana/anywhere'])
    expect(await left(page, word)).toEqual([]);
  await page.reload();
  expect(await shown(page)).toEqual(now);
});

test("another tab leaves every swarm between two letters: nothing is written that is nobody's", async ({
  page,
  swarms,
}) => {
  const other = await another(await open(page), swarms);
  await write(page, RELEASE_WORDS);
  await hasHeard(page, other);
  await meanwhile(page, async () => {
    await signOut(other, 'platform');
    await signOut(other, 'support');
  });
  await write(page, { body: 'It is out, all of it.' });
  await hasHeard(other, page);
  expect(await lies(page)).toEqual([]);
  // Nobody is in, and no message has come yet.
  await write(page, { body: 'More' });
  expect(await lies(page)).toEqual([]);
  expect(await left(page, 'It is out')).toEqual([]);
});

test('moss is in where she was, and this tab has not heard of it: her next letter gives him nothing', async ({
  page,
}) => {
  await open(page);
  await write(page, RELEASE_WORDS);
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) if (key !== 'last') localStorage.removeItem(key);
    localStorage.setItem('name/platform', 'moss');
  });
  await write(page, { body: 'It is out. N' });
  expect(await shown(page)).toEqual(EMPTY);
  expect(await left(page, 'It is out')).toEqual([]);
});

test('what signing out would lose: this one only with the last, also from both at once', async ({
  page,
}) => {
  await open(page);
  const stake = (...swarms: string[]) =>
    page.evaluate((swarms) => window.together.stake(swarms).stakes, swarms);
  expect(await stake('platform', 'support')).toEqual([]);
  await write(page, RELEASE_WORDS);
  expect(await stake('platform')).toEqual([]);
  expect(await stake('support')).toEqual([]);
  expect(await stake('platform', 'support')).toEqual(['begun']);
  await write(page, { title: '', body: '' });
  await page.evaluate(() => localStorage.setItem('anywhere/a', 'of a page that nobody knows'));
  expect(await stake('platform', 'support')).toEqual(['begun']);
  await page.evaluate(() => localStorage.removeItem('anywhere/a'));
  await fill(page);
  await write(page, RELEASE_WORDS);
  expect(await lies(page)).toEqual([]);
  expect(await stake('platform', 'support')).toEqual(['begun']);
  await page.evaluate(() => {
    const draft = window.together.session('support').board?.draft(null);
    if (draft) draft.body = 'In support';
  });
  expect(await stake('platform')).toEqual([]);
  expect(await stake('support')).toEqual(['begun']);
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
  expect(await page.evaluate(() => window.together.unkept)).not.toBe(null);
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
      const [one] = window.lying();
      window.together.takeOver();
      if (one) window.lay(one);
      return `anywhere/${one?.id}`;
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

test.describe('a photo that is still being read', () => {
  /** She has chosen it, and the page is not done with it before `read`. */
  const choosePhoto = async (page: Page) => {
    const gate = await page.evaluateHandle(async () => {
      const canvas = new OffscreenCanvas(1, 1);
      canvas.getContext('2d');
      const photo = new File([await canvas.convertToBlob()], 'photo.png', { type: 'image/png' });
      const look = window.createImageBitmap;
      const { promise, resolve } = Promise.withResolvers<null>();
      window.createImageBitmap = async (file: ImageBitmapSource) => {
        await promise;
        return look(file);
      };
      const { uploads } = window.together;
      const done = uploads.add([photo]).then((added) => uploads.append(added));
      return { resolve, done };
    });
    return () =>
      gate.evaluate(async ({ resolve, done }) => {
        resolve(null);
        await done;
      });
  };
  /** This tab has heard of nothing when it goes on. */
  const signIn = (page: Page, names: Record<string, string>) =>
    page.evaluate((names) => {
      for (const key of Object.keys(localStorage)) if (key !== 'last') localStorage.removeItem(key);
      for (const [swarm, name] of Object.entries(names))
        localStorage.setItem(`name/${swarm}`, name);
    }, names);
  const LINE = '![](<photo.png>)';

  test('moss is in where she was, and this tab has not heard of it: he gets nothing of it', async ({
    page,
  }) => {
    await open(page);
    const read = await choosePhoto(page);
    await signIn(page, { platform: 'moss', support: 'moss' });
    await read();
    expect(await shown(page)).toEqual(EMPTY);
    expect(await left(page, 'photo.png')).toEqual([]);
    expect(await lies(page)).toEqual([]);
  });

  test('moss is in at support by then: it is hers alone, and goes with her', async ({ page }) => {
    await open(page);
    const read = await choosePhoto(page);
    await signIn(page, { platform: 'dana', support: 'moss' });
    await read();
    expect((await shown(page)).body).toBe(LINE);
    expect(await left(page, 'of/support/moss/anywhere')).toEqual([]);
    expect(await left(page, 'of/platform/dana/anywhere')).toHaveLength(1);
    await signOut(page, 'platform');
    expect(await shown(page)).toEqual(EMPTY);
    expect(await left(page, 'photo.png')).toEqual([]);
  });

  test('only one swarm is left: its New post takes it over once it is read', async ({ page }) => {
    await open(page);
    await write(page, RELEASE_WORDS);
    const read = await choosePhoto(page);
    await signOut(page, 'support');
    await page.evaluate(() => window.together.takeOver());
    await read();
    const body = `It is out.\n\n${LINE}`;
    expect((await shown(page)).body).toBe(body);
    await page.evaluate(() => window.together.takeOver());
    expect((await own(page, 'platform')).body).toBe(body);
    expect(await lies(page)).toEqual([]);
  });

  test('signing out of the last swarm would lose it', async ({ page }) => {
    await open(page);
    const read = await choosePhoto(page);
    expect(await stakeOf(page, 'support')).toEqual([]);
    await signOut(page, 'support');
    expect(await stakeOf(page, 'platform')).toEqual(['begun']);
    await signOut(page, 'platform');
    await read();
    expect(await left(page, 'photo.png')).toEqual([]);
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

  for (const next of ['', 'Another title'])
    test(`she takes it out and empties the title${next && ', and writes another one'}: undo brings it back`, async ({
      page,
      swarms: { support },
    }) => {
      await write(page, { title: 'Hours' });
      await add(page);
      await page.evaluate(() => {
        const { draft, uploads } = window.together;
        draft.body = '';
        uploads.keep([]);
      });
      await write(page, { title: '' });
      if (next) await write(page, { title: next });
      await page.evaluate(() => {
        window.dispatchEvent(new Event('focus'));
        const { draft, uploads } = window.together;
        draft.body = '[hours.txt](<hours.txt>)';
        uploads.keep(['hours.txt']);
      });
      expect(await states(page)).toBe('waiting');
      await choose(page, 'support', 'release');
      await expect.poll(() => states(page)).toBe('there');
      expect([...support.files]).toEqual([HASH]);
    });

  test.describe('for undo it stays after she has emptied the text', () => {
    const empty = async (page: Page) => {
      await write(page, { title: 'Hours' });
      await add(page);
      await page.evaluate(() => {
        const { draft, uploads } = window.together;
        draft.body = '';
        uploads.keep([]);
        draft.title = '';
      });
    };
    const sheet = (page: Page) => page.evaluate(() => window.together.draft.sheet);
    /** With each letter the field does this. */
    const pasteLine = (page: Page) =>
      page.evaluate(() => {
        const { draft, uploads } = window.together;
        draft.body = '[hours.txt](<hours.txt>)';
        uploads.keep(uploads.names);
        return uploads.list.length;
      });
    const letIn = async (page: Page, swarms: Swarms, name: string) => {
      for (const server of Object.values(swarms)) server.name = name;
      await page.evaluate((name) => {
        for (const swarm of ['platform', 'support']) {
          localStorage.setItem(`name/${swarm}`, name);
          window.together.letIn(swarm);
        }
      }, name);
      await expect(page.getByText(`In: ${name} in platform, ${name} in support`)).toBeVisible();
    };

    for (const name of ['moss', 'dana'])
      test(`she signs out everywhere, and ${name} comes in: it is gone`, async ({
        page,
        swarms,
      }) => {
        await empty(page);
        for (const swarm of ['platform', 'support']) await signOut(page, swarm);
        await letIn(page, swarms, name);
        expect(await pasteLine(page)).toBe(0);
      });

    test('moss comes in over her: it is gone', async ({ page, swarms }) => {
      await empty(page);
      await letIn(page, swarms, 'moss');
      expect(await pasteLine(page)).toBe(0);
    });

    test('moss is in, and this tab has not heard of it: he does not get it', async ({ page }) => {
      await empty(page);
      await page.evaluate(() => {
        for (const swarm of ['platform', 'support']) localStorage.setItem(`name/${swarm}`, 'moss');
      });
      expect(await pasteLine(page)).toBe(0);
    });

    test('she goes on in a swarm that she has come into since: what she adds there stays', async ({
      page,
    }) => {
      await signOut(page, 'support');
      await empty(page);
      await page.evaluate(() => {
        localStorage.setItem('name/support', 'dana');
        window.together.letIn('support');
      });
      await expect(page.getByText('dana in support')).toBeVisible();
      await write(page, { title: 'More hours' });
      await add(page);
      const before = await sheet(page);
      await signOut(page, 'platform');
      expect((await shown(page)).title).toBe('More hours');
      expect(await states(page)).toBe('waiting');
      expect(await sheet(page)).toBe(before);
    });

    test('moss is in at platform, and she empties a text of support that she has only opened: it goes with support', async ({
      page,
      swarms: { platform },
    }) => {
      platform.name = 'moss';
      await page.evaluate(() => {
        localStorage.setItem('name/platform', 'moss');
        const owner = { swarm: 'support', name: 'dana' };
        window.lay({ id: 'hers', owner, text: { title: 'Hours', body: '', changedAt: 2 } });
      });
      await page.reload();
      await expect(page.getByText('In: moss in platform, dana in support')).toBeVisible();
      expect((await shown(page)).title).toBe('Hours');
      await write(page, { title: '' });
      const before = await sheet(page);
      await signOut(page, 'support');
      expect(await sheet(page)).toBe(before + 1);
    });

    test('moss was in, and she is again before this tab hears of it: nothing goes', async ({
      page,
    }) => {
      await empty(page);
      for (const name of ['moss', 'dana'])
        await page.evaluate((name) => {
          for (const swarm of ['platform', 'support']) localStorage.setItem(`name/${swarm}`, name);
        }, name);
      const before = await sheet(page);
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      expect(await sheet(page)).toBe(before);
      expect(await pasteLine(page)).toBe(1);
    });

    test('moss is in, and this tab has not heard of it: her undo gives him no words either', async ({
      page,
    }) => {
      await empty(page);
      await page.evaluate(() => {
        for (const swarm of ['platform', 'support']) localStorage.setItem(`name/${swarm}`, 'moss');
      });
      await write(page, { title: 'Hours' });
      expect(await shown(page)).toEqual(EMPTY);
      expect(await lies(page)).toEqual([]);
      await write(page, { title: 'His own' });
      expect((await shown(page)).title).toBe('His own');
    });

    test('moss was in at support for a while, and she leaves platform: her file stays', async ({
      page,
    }) => {
      await add(page);
      await page.evaluate(() => localStorage.setItem('name/support', 'moss'));
      await write(page, { title: 'Hours' });
      await page.evaluate(() => localStorage.setItem('name/support', 'dana'));
      await signOut(page, 'platform');
      expect((await shown(page)).title).toBe('Hours');
      expect(await states(page)).toBe('waiting');
    });

    test('she signs out of one: undo still brings it back', async ({ page }) => {
      await empty(page);
      await signOut(page, 'platform');
      expect(await pasteLine(page)).toBe(1);
      expect(await states(page)).toBe('waiting');
    });
  });

  test.describe('one that support did not take comes back in front of it', () => {
    const NEAR = { name: 'releases', posts: 3, last: 1 };
    const hashOf = (text: string) => createHash('sha256').update(text).digest('hex');
    const unkept = (page: Page) => page.evaluate(() => window.together.unkept);

    const enclose = (page: Page, text: string) =>
      page.evaluate(async (text) => {
        const { uploads } = window.together;
        uploads.append(await uploads.add([new File([text], 'hours.txt')]));
      }, text);
    const goOn = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('focus')));

    /** As New post does it. */
    const post = (page: Page) =>
      page.evaluate(() => {
        const { draft, draftBoard, uploads } = window.together;
        const { id, title, body, topics } = draft;
        const files = uploads.attached;
        const words = { type: 'post', title, body } as const;
        draftBoard?.send({ ...words, topics: [...topics], new_topics: [], files }, null, null, id);
        Object.assign(draft, { title: '', body: '', topics: [] });
        uploads.startAnew();
      });

    /** It was refused, and she has begun another one with a file that only this page has. */
    async function begin(page: Page, support: Server, words: { body?: string; file?: string }) {
      support.takesNothing = { code: 'near_topic', topic: 'release', near: NEAR };
      await write(page, { title: 'Refused', body: words.body ?? '' });
      await choose(page, 'support', 'release');
      if (words.file) await enclose(page, words.file);
      if (words.file) await expect.poll(() => states(page)).toBe('there');
      await post(page);
      await expect
        .poll(() =>
          page.evaluate(() => window.together.boards.flatMap((b) => b.unsettled)[0]?.state.type),
        )
        .toBe('refused');
      // Emptied, it is another text from then on.
      await write(page, { title: 'Some' });
      await write(page, { title: '' });
      await write(page, { title: 'The next', body: 'Its words' });
      await enclose(page, HOURS);
      expect(await unkept(page)).toBe('file');
    }
    const takeBack = (page: Page) =>
      page.evaluate(() => {
        window.together.boards.flatMap((board) => board.unsettled)[0]?.takeBack();
        return window.together.draft.title;
      });
    const throwAway = (page: Page) =>
      page.evaluate(() => {
        const { draft, uploads } = window.together;
        uploads.drop();
        Object.assign(draft, { title: '', body: '', topics: [], new_topics: [] });
        uploads.keep([]);
      });

    for (const [what, words] of [
      ['only a title', {}],
      ['words', { body: 'Its own' }],
      ['a file of the same name', { file: 'Another file' }],
    ] as const)
      test(`with ${what}: the file of the next one is there again after it`, async ({
        page,
        swarms: { support },
      }) => {
        await begin(page, support, words);
        expect(await takeBack(page)).toBe('Refused');
        // Closing the page would lose it.
        await expect.poll(() => unkept(page)).toBe('file');
        expect(support.files.has(HASH)).toBe(false);
        await throwAway(page);
        await goOn(page);
        expect((await shown(page)).title).toBe('The next');
        expect(await states(page)).toBe('waiting');
        await choose(page, 'support', 'release');
        await expect.poll(() => states(page)).toBe('there');
        expect(support.files.has(HASH)).toBe(true);
        expect(await unkept(page)).toBe(null);
      });

    test('posted, the next one still has its file', async ({ page, swarms: { support } }) => {
      await begin(page, support, { file: 'Another file' });
      await takeBack(page);
      support.takesNothing = null;
      await post(page);
      await expect.poll(() => support.items.length).toBe(1);
      expect(support.files.has(hashOf('Another file'))).toBe(true);
      await goOn(page);
      expect((await shown(page)).title).toBe('The next');
      expect(await states(page)).toBe('waiting');
    });

    test('it was going up: it begins anew, and gets there', async ({
      page,
      swarms: { support },
    }) => {
      await begin(page, support, { body: 'Its own' });
      const { promise, resolve } = Promise.withResolvers<boolean>();
      const asked = Promise.withResolvers<null>();
      support.onCall = (call) => {
        if (call.type !== 'send_part') return true;
        asked.resolve(null);
        return promise;
      };
      await choose(page, 'support', 'release');
      await asked.promise;
      await takeBack(page);
      expect(await unkept(page)).not.toBe(null);
      support.onCall = () => true;
      resolve(true);
      // What was still going up says nothing any more, also not of the one on view.
      await expect.poll(() => unkept(page)).toBe('file');
      expect(await page.evaluate((hash) => window.together.draft.homesOf(hash), HASH)).toEqual([]);
      await throwAway(page);
      await goOn(page);
      expect((await shown(page)).title).toBe('The next');
      await expect.poll(() => states(page)).toBe('there');
      expect(await unkept(page)).toBe(null);
    });

    test('she signs out everywhere, and moss comes in: nothing of the file is left', async ({
      page,
      swarms,
    }) => {
      await begin(page, swarms.support, { body: 'Its own' });
      await takeBack(page);
      for (const swarm of ['platform', 'support']) await signOut(page, swarm);
      expect(await page.evaluate(() => window.together.unkept)).toBe(null);
      for (const server of Object.values(swarms)) server.name = 'moss';
      await page.evaluate(() => {
        for (const swarm of ['platform', 'support']) {
          localStorage.setItem(`name/${swarm}`, 'moss');
          window.together.letIn(swarm);
        }
      });
      await expect(page.getByText('In: moss in platform, moss in support')).toBeVisible();
      await goOn(page);
      expect(await shown(page)).toEqual(EMPTY);
      expect(await states(page)).toBe('');
      expect(await page.evaluate(() => window.together.unkept)).toBe(null);
    });

    test('moss comes in on this page: nothing of the file is left', async ({ page, swarms }) => {
      await begin(page, swarms.support, { body: 'Its own' });
      await takeBack(page);
      for (const server of Object.values(swarms)) server.name = 'moss';
      await page.evaluate(() => {
        for (const swarm of ['platform', 'support']) {
          localStorage.setItem(`name/${swarm}`, 'moss');
          window.together.letIn(swarm);
        }
      });
      await expect(page.getByText('In: moss in platform, moss in support')).toBeVisible();
      await expect.poll(() => unkept(page)).toBe(null);
    });

    test('the next one is thrown away in another tab: its file does not hold the page', async ({
      page,
      swarms,
    }) => {
      await begin(page, swarms.support, { body: 'Its own' });
      await takeBack(page);
      const other = await another(page, swarms);
      await other.evaluate(() => {
        for (const { id, text } of window.lying())
          if (text.title === 'The next') localStorage.removeItem(`anywhere/${id}`);
      });
      await hasHeard(other, page);
      expect(await unkept(page)).toBe(null);
    });

    test('taken back while the file of the next one is being read to go up: that begins anew', async ({
      page,
      swarms: { support },
    }) => {
      await begin(page, support, { body: 'Its own' });
      const gate = await page.evaluateHandle(() => {
        const { arrayBuffer } = Blob.prototype;
        const [asked, read] = [Promise.withResolvers<null>(), Promise.withResolvers<null>()];
        Blob.prototype.arrayBuffer = async function () {
          asked.resolve(null);
          await read.promise;
          return arrayBuffer.call(this);
        };
        return { asked: asked.promise, read };
      });
      await choose(page, 'support', 'release');
      await gate.evaluate(({ asked }) => asked);
      const hashed = page.evaluate(async () => {
        const upload = window.together.uploads.list[0]?.upload;
        while (upload && !upload.hash) await new Promise((done) => setTimeout(done));
      });
      await takeBack(page);
      await gate.evaluate(({ read }) => read.resolve(null));
      await page.clock.runFor(100);
      await hashed;
      expect((await shown(page)).title).toBe('Refused');
      await throwAway(page);
      await goOn(page);
      await expect.poll(() => states(page)).toBe('there');
      expect(support.files.has(HASH)).toBe(true);
    });

    test('while this tab slept it was thrown away, and the next one got another place: its file goes up there', async ({
      page,
      swarms: { platform, support },
    }) => {
      await begin(page, support, { body: 'Its own' });
      await choose(page, 'support', 'release');
      await expect.poll(() => states(page)).toBe('there');
      await takeBack(page);
      await choose(page, 'platform', 'release');
      await page.evaluate(() => {
        for (const { id, text } of window.lying()) {
          if (text.title === 'Refused') localStorage.removeItem(`anywhere/${id}`);
          if (text.title !== 'The next') continue;
          const [from, to] = [`of/support/dana/anywhere/${id}`, `of/platform/dana/anywhere/${id}`];
          localStorage.setItem(to, localStorage.getItem(from) ?? '');
          localStorage.setItem(from, JSON.stringify({ since: 1 }));
        }
      });
      await goOn(page);
      expect(await shown(page)).toMatchObject({ title: 'The next', place: 'platform' });
      await expect.poll(() => platform.files.has(HASH)).toBe(true);
      await expect.poll(() => states(page)).toBe('there');
    });

    for (const place of [null, 'platform'] as const)
      test(`it is gone from support, and the next one comes on view ${place ? `for ${place}` : 'without a place'}: support hears nothing of its file`, async ({
        page,
        swarms: { platform, support },
      }) => {
        await begin(page, support, { body: 'Its own' });
        const { promise, resolve } = Promise.withResolvers<boolean>();
        platform.onCall = ({ type }) => type !== 'send_part' || promise;
        if (place) await choose(page, place, 'release');
        await takeBack(page);
        expect(await shown(page)).toMatchObject({ title: 'Refused', place: 'support' });
        // As New post does it when it opens.
        await page.evaluate(() => {
          for (const { id, text } of window.lying())
            if (text.title === 'Refused') localStorage.removeItem(`anywhere/${id}`);
          window.together.draft.look();
        });
        expect(await shown(page)).toMatchObject({ title: 'The next', place });
        await page.clock.runFor(1_000);
        resolve(true);
        await expect.poll(() => states(page)).toBe(place ? 'there' : 'waiting');
        expect([...platform.files]).toEqual(place ? [HASH] : []);
        expect(support.calls.filter(({ type }) => type === 'send_part')).toEqual([]);
      });

    test('only support is left: each comes into its New post with its own file', async ({
      page,
      swarms: { support },
    }) => {
      await begin(page, support, { file: 'Another file' });
      await takeBack(page);
      await signOut(page, 'platform');
      await page.evaluate(() => window.together.takeOver());
      expect((await own(page, 'support')).body).toBe('[hours.txt](<hours.txt>)');
      expect((await shown(page)).title).toBe('The next');
      expect(await states(page)).toBe('waiting');
      await page.evaluate(() => {
        const board = window.together.session('support').board;
        Object.assign(board?.draft(null) ?? {}, { title: '', body: '', topics: [] });
        board?.uploads(null).keep([]);
        window.together.takeOver();
      });
      expect((await own(page, 'support')).body).toContain('Its words');
      await expect.poll(() => support.files.has(HASH)).toBe(true);
    });

    test('its own file is still on this page when she signs out of support', async ({
      page,
      swarms: { support },
    }) => {
      await begin(page, support, { file: 'Another file' });
      await choose(page, 'platform', 'release');
      await expect.poll(() => states(page)).toBe('there');
      await takeBack(page);
      await expect.poll(() => states(page)).toBe('there');
      // That of the next one is in platform.
      expect(await unkept(page)).toBe(null);
      expect(await onlyIn(page, 'support')).toEqual([]);
      await signOut(page, 'support');
      expect((await shown(page)).title).toBe('Refused');
      expect(await states(page)).toBe('waiting');
    });

    test('the file of the next one cannot be read any more: it does not hold the page', async ({
      page,
      swarms: { support },
    }) => {
      await begin(page, support, { body: 'Its own' });
      const source = await page.evaluateHandle(
        () => window.together.uploads.list[0]?.upload.source ?? new Blob(),
      );
      await takeBack(page);
      await page.evaluate((source) => window.together.forgetBytes(source), source);
      expect(await unkept(page)).toBe(null);
    });

    test('support is closed, and has the file of the next one: closing the page would lose it', async ({
      page,
      swarms: { support },
    }) => {
      await begin(page, support, { body: 'Its own' });
      await choose(page, 'support', 'release');
      await expect.poll(() => states(page)).toBe('there');
      await takeBack(page);
      expect(await unkept(page)).toBe(null);
      support.turnOut({ code: 'swarm_closed' });
      await expect.poll(() => unkept(page)).toBe('file');
    });

    test('signing out of support takes nothing from it', async ({ page, swarms: { support } }) => {
      await begin(page, support, { body: 'Its own' });
      await choose(page, 'support', 'release');
      await expect.poll(() => states(page)).toBe('there');
      await takeBack(page);
      expect(await unkept(page)).toBe(null);
      expect(await onlyIn(page, 'support')).toEqual([]);
      await signOut(page, 'support');
      expect(await unkept(page)).toBe('file');
    });
  });

  test('one waits for a place, and goes up once, whichever tab chooses it', async ({
    page,
    swarms,
  }) => {
    const { platform, support } = swarms;
    const other = await another(page, swarms);
    await add(page);
    expect(await states(page)).toBe('waiting');
    expect(await page.evaluate(() => window.together.unkept)).not.toBe(null);
    await expect.poll(() => states(other)).toBe('waiting');
    // It is in no swarm yet, so signing out takes nothing from it.
    expect(await onlyIn(other, 'support')).toEqual([]);
    await choose(other, 'support', 'release');
    for (const tab of [page, other]) await expect.poll(() => states(tab)).toBe('there');
    expect([...support.files]).toEqual([HASH]);
    expect([sent(support), sent(platform)]).toEqual([1, 0]);
    expect(await page.evaluate(() => window.together.unkept)).toBe(null);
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
      const { removeItem } = Storage.prototype;
      navigator.locks.request = (...args: unknown[]) => {
        order.push(String(args[0]).replace(/[^/]*$/, ''));
        return Reflect.apply(request, navigator.locks, args);
      };
      Storage.prototype.removeItem = function (key: string) {
        order.push(key.replace(/[^/]*$/, ''));
        removeItem.call(this, key);
      };
      window.together.forget({ swarm: 'support', name: 'dana' });
      return order;
    });
    expect(order[0]).toBe('up/anywhere/');
    expect(order.indexOf('of/support/dana/anywhere/')).toBeGreaterThan(0);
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
      const begun = JSON.parse(
        JSON.stringify(window.lying()[0]).replaceAll('hours.txt', 'later.txt'),
      );
      begun.text.changedAt += 5;
      window.lay({ ...begun, id: 'later', homes: { [hash]: ['platform'] } });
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
      for (const one of window.lying()) for (const id of ['one', 'two']) window.lay({ ...one, id });
    });
    expect(await onlyIn(page, 'support')).toEqual(['hours.txt']);
  });

  test('two lie there: each is taken over with its own', async ({ page, swarms }) => {
    await add(page);
    await page.evaluate(() => {
      for (const one of window.lying()) {
        const body = String(one.text.body).replace('See', 'Later');
        const changedAt = Number(one.text.changedAt) + 5;
        window.lay({ ...one, id: 'later', text: { ...one.text, body, changedAt } });
      }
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
    const homes = () => page.evaluate(() => window.lying()[0]?.homes);
    await page.evaluate(() => {
      for (const { id } of window.lying())
        localStorage.setItem(
          `of/platform/dana/anywhere/${id}/files`,
          JSON.stringify({ files: ['other'] }),
        );
    });
    swarms.support.onCall = () => true;
    answer();
    await expect.poll(() => states(page)).toBe('there');
    expect(await homes()).toEqual({ other: ['platform'], [HASH]: ['support'] });
  });

  for (const last of ['the hash', 'her words'])
    test(`two tabs write at the same moment, ${last} last: her later words, their place, and every swarm that has the file`, async ({
      page,
      swarms,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'Elsewhere the held request does not hold the page.');
      const other = await another(page, swarms);
      const gone = Promise.withResolvers<boolean>();
      swarms.support.onCall = ({ type }) => type !== 'send_part' || gone.promise;
      await add(page);
      await choose(page, 'support', 'release');
      await expect.poll(() => states(page)).toBe('sending');
      await expect.poll(async () => (await shown(other)).place).toBe('support');
      const later = () =>
        other.evaluate(() => {
          const { draft } = window.together;
          draft.choose('platform', ['later'], []);
          draft.title = 'Later';
        });
      const homes = () => page.evaluate(() => window.lying()[0]?.homes);
      if (last === 'the hash') {
        await meanwhile(page, later);
        gone.resolve(true);
      } else {
        await meanwhile(other, async () => {
          gone.resolve(true);
          await expect.poll(homes).toEqual({ [HASH]: ['support'] });
        });
        await later();
      }
      for (const tab of [page, other]) {
        await expect.poll(() => shown(tab)).toMatchObject({ title: 'Later', place: 'platform' });
        expect((await shown(tab)).topics).toEqual(['later']);
        await expect.poll(() => states(tab)).toBe('there');
      }
      await expect
        .poll(async () => (await homes())?.[HASH]?.sort())
        .toEqual(['platform', 'support']);
      await other.close();
      await page.reload();
      await expect.poll(() => states(page)).toBe('there');
    });

  test('a tab writes an older text and closes: hers is there again, and where its file is', async ({
    page,
    swarms,
  }) => {
    await add(page);
    await choose(page, 'support', 'release');
    await expect.poll(() => states(page)).toBe('there');
    const begun = () => page.evaluate(() => window.lying()[0]);
    const older = (await begun()) as Laid;
    const other = await another(page, swarms);
    await write(page, { title: 'Later' });
    await other.evaluate((slow) => window.lay(slow), { ...older, homes: {} });
    await other.close();
    await expect.poll(async () => (await begun())?.text.title).toBe('Later');
    expect((await begun())?.homes).toEqual({ [HASH]: ['support'] });
  });

  test('each tab has another text: what one of them writes stays out of the other', async ({
    page,
    swarms,
  }) => {
    const gone = Promise.withResolvers<boolean>();
    swarms.support.onCall = ({ type }) => type !== 'send_part' || gone.promise;
    await add(page);
    await choose(page, 'support', 'release');
    await expect.poll(() => states(page)).toBe('sending');
    // Its file has the same name, and is another one.
    await page.evaluate(() => {
      for (const { owner, text } of window.lying()) {
        const files = (text.files as object[]).map((file) => ({ ...file, file: '' }));
        const changedAt = Number(text.changedAt) + 5;
        window.lay({ id: 'second', owner, text: { ...text, title: 'Second', files, changedAt } });
      }
    });
    const other = await another(page, swarms);
    const kept = () =>
      page.evaluate(() => {
        return window
          .lying()
          .map(({ place, homes = {}, text: { title, topics, files } }) => {
            const hashes = (files as { file: string }[]).map(({ file }) => file);
            return {
              title: String(title),
              topics,
              place: place?.swarm ?? null,
              homes: Object.keys(homes),
              hashes,
            };
          })
          .sort((a, b) => a.title.localeCompare(b.title));
      });
    await write(page, { title: 'First, longer' });
    await write(other, { title: 'Second, longer' });
    const first = { body: 'See\n\n[hours.txt](<hours.txt>)', title: 'First, longer' };
    const second = { ...first, title: 'Second, longer', place: null, topics: [] };
    gone.resolve(true);
    await expect.poll(() => states(page)).toBe('there');
    for (const [from, to] of [
      [page, other],
      [other, page],
    ] as const)
      await hasHeard(from, to);
    expect(await shown(page)).toEqual({ ...first, place: 'support', topics: ['release'] });
    expect(await shown(other)).toEqual(second);
    expect(await kept()).toEqual([
      {
        title: 'First, longer',
        topics: ['release'],
        place: 'support',
        homes: [HASH],
        hashes: [HASH],
      },
      { title: 'Second, longer', topics: [], place: null, homes: [], hashes: [''] },
    ]);
  });

  for (const isHeard of [true, false])
    test(`a file is still being read, and another tab throws the text away, ${isHeard ? 'heard' : 'not heard'} of: it goes too, and into none that lies there`, async ({
      page,
      swarms,
    }) => {
      await write(page, { body: 'Another one' });
      await page.evaluate(() =>
        window.lying().forEach((one) => window.lay({ ...one, id: 'other' })),
      );
      await write(page, RELEASE_WORDS);
      const other = await another(page, swarms);
      expect((await shown(other)).title).toBe('Release');
      const chosen = await page.evaluateHandle((isHeard) => {
        const { uploads } = window.together;
        const { slice } = Blob.prototype;
        const read = Promise.withResolvers<null>();
        if (!isHeard) window.addEventListener('storage', (e) => e.stopImmediatePropagation(), true);
        Blob.prototype.slice = function (...part) {
          const some = slice.apply(this, part);
          some.arrayBuffer = () => read.promise.then(() => new ArrayBuffer());
          return some;
        };
        const done = uploads.add([new File(['b'], 'b.txt')]).then((added) => uploads.append(added));
        return { read, done };
      }, isHeard);
      await write(other, { title: '', body: '' });
      if (isHeard) await expect.poll(async () => (await shown(page)).title).toBe('');
      await chosen.evaluate(({ read, done }) => {
        read.resolve(null);
        return done;
      });
      expect((await shown(page)).body).not.toContain('b.txt');
      const bodies = await page.evaluate(() =>
        Object.keys(localStorage)
          .filter((key) => key.startsWith('anywhere/'))
          .map((key) => JSON.parse(localStorage.getItem(key) ?? '').text.body),
      );
      expect(bodies).toEqual(['Another one']);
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
