// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import { post, silent, T, test } from './swarms';

const words = (page: Page) =>
  page.evaluate(() =>
    window.together.wordsIn('support').map(({ isReply, title, body, files, isUnconfirmed }) => {
      const kept = files.map(({ name, size, source }) => [name, size, source?.size ?? null]);
      return { isReply, title, body, files: kept, isUnconfirmed };
    }),
  );
const unkept = (page: Page) => page.evaluate(() => window.together.unkept);
const REPLY = {
  isReply: true,
  title: '',
  body: 'I can call the hotel',
  files: [],
  isUnconfirmed: false,
};

/** With a file that support has. */
async function begin(page: Page): Promise<void> {
  await page.goto('/together/');
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  await page.evaluate(async () => {
    const board = window.together.session('support').board;
    if (!board) throw new Error('nobody is in');
    const [draft, uploads] = [board.draft(null), board.uploads(null)];
    await uploads.add([new File(['open'], 'hours.txt')]);
    draft.title = 'Hours';
    draft.topics = ['release'];
    draft.body = '[hours.txt](<hours.txt>)';
    uploads.keep(['hours.txt']);
  });
  const isReady = () =>
    page.evaluate(() => window.together.session('support').board?.uploads(null).isReady);
  await expect.poll(isReady).toBe(true);
}

const HOURS = {
  isReply: false,
  title: 'Hours',
  body: '[hours.txt](<hours.txt>)',
  isUnconfirmed: false,
};

test('closed: what she had begun and what was refused, the latest first, also loaded anew', async ({
  page,
  swarms: { support },
}) => {
  post(support, 'heron', 'Refunds fail', T);
  await begin(page);
  support.takesNothing = { code: 'near_topic', topic: 'x', near: { name: 'y', posts: 1, last: 1 } };
  await page.clock.runFor(1_000);
  await page.evaluate(() => {
    const call = { type: 'post', title: 'Out', body: 'It is.', topics: ['x'] } as const;
    const all = { ...call, topics: ['x'], new_topics: [], files: [] };
    window.together.session('support').board?.send(all, null);
  });
  const out = { isReply: false, title: 'Out', body: 'It is.', files: [], isUnconfirmed: false };
  // Until it is refused it may have been posted.
  await expect.poll(() => words(page)).toContainEqual(out);
  await page.clock.runFor(1_000);
  await page.evaluate(() => {
    const draft = window.together.session('support').board?.draft(1);
    if (draft) draft.body = 'I can call the hotel';
  });
  const all = (source: number | null) => [
    REPLY,
    out,
    { ...HOURS, files: [['hours.txt', 4, source]] },
  ];
  support.turnOut({ code: 'swarm_closed' });
  await expect(silent(page)).toHaveText(/swarm_closed.*with words of hers/s);
  expect(await words(page)).toEqual(all(4));
  await page.reload();
  await expect(silent(page)).toHaveText(/swarm_closed.*with words of hers/s);
  expect(await words(page)).toEqual(all(null));
});

test('a file that a closed swarm has is only on this page: closing it asks', async ({
  page,
  swarms: { support },
}) => {
  await begin(page);
  expect(await unkept(page)).toBeNull();
  support.turnOut({ code: 'swarm_closed' });
  await expect(silent(page)).toHaveText(/swarm_closed/);
  expect(await unkept(page)).toBe('file');
  await page.reload();
  await expect(silent(page)).toHaveText(/swarm_closed/);
  expect(await unkept(page)).toBeNull();
});

test('what an update costs her: every file of a text that is not posted, in whatever swarm or in none, also one that this page never had', async ({
  page,
}) => {
  const lost = () =>
    page.evaluate(() => {
      const { board } = window.together.session('platform');
      return [window.together.unkept, window.together.unkeptByUpdate, board?.unkeptByUpdate];
    });
  await begin(page);
  expect(await lost()).toEqual([null, 'file', 'file']);
  await page.reload();
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  expect(await lost()).toEqual([null, 'file', 'file']);
  await page.evaluate(async () => {
    const { draft, uploads } = window.together;
    draft.choose('support', ['release'], []);
    await uploads.add([new File(['shut'], 'days.txt')]);
    draft.body = '[days.txt](<days.txt>)';
    uploads.keep(['days.txt']);
  });
  await expect.poll(() => page.evaluate(() => window.together.uploads.isReady)).toBe(true);
  expect(await lost()).toEqual([null, 'files', 'files']);
});

test('begun without a swarm and meant for a closed one that has its file: closing the page asks', async ({
  page,
  swarms: { support },
}) => {
  await page.goto('/together/');
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  await page.evaluate(async () => {
    const { draft, uploads } = window.together;
    draft.title = 'Hours';
    draft.choose('support', ['release'], []);
    await uploads.add([new File(['open'], 'hours.txt')]);
    draft.body = '[hours.txt](<hours.txt>)';
    uploads.keep(['hours.txt']);
  });
  await expect.poll(() => page.evaluate(() => window.together.uploads.isReady)).toBe(true);
  expect(await unkept(page)).toBeNull();
  support.turnOut({ code: 'swarm_closed' });
  await expect(silent(page)).toHaveText(/swarm_closed/);
  expect(await unkept(page)).toBe('file');
});

for (const isOwn of [true, false])
  test(`closed while a file goes up, ${isOwn ? 'in its New post' : 'in one without a swarm'}: closing the page asks for it, and for nothing once it is out or cannot be read`, async ({
    page,
    swarms: { support },
  }) => {
    await page.goto('/together/');
    await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
    const { promise: isSent, resolve: sent } = Promise.withResolvers<null>();
    support.onCall = ({ type }) => {
      if (type !== 'send_part') return true;
      sent(null);
      return new Promise(() => {});
    };
    const hers = await page.evaluateHandle((isOwn) => {
      const { board } = window.together.session('support');
      if (!board) throw new Error('nobody is in');
      if (isOwn) return { draft: board.draft(null), uploads: board.uploads(null) };
      window.together.draft.choose('support', ['release'], []);
      return { draft: window.together.draft, uploads: window.together.uploads };
    }, isOwn);
    await hers.evaluate(async ({ draft, uploads }) => {
      await uploads.add([new File(['open'], 'hours.txt')]);
      Object.assign(draft, { title: 'Hours', body: '[hours.txt](<hours.txt>)' });
      uploads.keep(['hours.txt']);
    });
    await isSent;
    support.turnOut({ code: 'swarm_closed' });
    await expect(silent(page)).toHaveText(/swarm_closed/);
    expect(await unkept(page)).toBe('file');
    await hers.evaluate(({ uploads }) => uploads.keep([]));
    expect(await unkept(page)).toBeNull();
    await hers.evaluate(({ uploads }) => uploads.keep(['hours.txt']));
    expect(await unkept(page)).toBe('file');
    await hers.evaluate(({ uploads }) => {
      const source = uploads.list[0]?.upload.source;
      if (source) window.together.forgetBytes(source);
    });
    expect(await unkept(page)).toBeNull();
  });

test('a reply with a file and one without an answer are there, blanks and topics alone are not', async ({
  page,
  swarms: { support },
}) => {
  post(support, 'heron', 'Refunds fail', T);
  post(support, 'heron', 'Night', T + 1);
  await page.goto('/together/');
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  // Until then its time is not known, and the draft could be another one than its files belong to.
  const isKnown = () =>
    page.evaluate(() => window.together.session('support').board?.row(1) !== undefined);
  await expect.poll(isKnown).toBe(true);
  await page.evaluate(async () => {
    const board = window.together.session('support').board;
    if (!board) throw new Error('nobody is in');
    board.draft(null).topics = ['release'];
    board.draft(2).body = '  ';
    const uploads = board.uploads(1);
    await uploads.add([new File(['open'], 'hours.txt')]);
    board.draft(1).body = '[hours.txt](<hours.txt>)';
    uploads.keep(['hours.txt']);
  });
  const isReady = () =>
    page.evaluate(() => window.together.session('support').board?.uploads(1).isReady);
  await expect.poll(isReady).toBe(true);
  support.onCall = ({ type }) => type !== 'comment' || new Promise(() => {});
  await page.clock.runFor(1_000);
  await page.evaluate(() =>
    window.together
      .session('support')
      .board?.send({ type: 'comment', to: 2, body: 'No answer', files: [] }, 2),
  );
  support.turnOut({ code: 'swarm_closed' });
  await expect(silent(page)).toHaveText(/swarm_closed.*with words of hers/s);
  const all = (source: number | null) => [
    { ...REPLY, body: 'No answer', isUnconfirmed: true },
    { ...REPLY, body: '[hours.txt](<hours.txt>)', files: [['hours.txt', 4, source]] },
  ];
  expect(await words(page)).toEqual(all(4));
  await page.reload();
  await expect(silent(page)).toHaveText(/swarm_closed.*with words of hers/s);
  expect(await words(page)).toEqual(all(null));
});

test('the browser has no room: it is there all the same', async ({ page, swarms: { support } }) => {
  await begin(page);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    const draft = window.together.session('support').board?.draft(null);
    if (draft) draft.body = 'Only here';
  });
  support.turnOut({ code: 'swarm_closed' });
  await expect(silent(page)).toHaveText(/swarm_closed/);
  expect((await words(page)).map(({ body }) => body)).toEqual(['Only here']);
});

test('the last swarm closes: what she began without one is there too, until another tab clears it', async ({
  page,
  swarms: { support },
}) => {
  await page.addInitScript(() => {
    const owner = { swarm: 'platform', name: 'dana' };
    const keep = (id: string, title: string, changedAt: number) => {
      window.lay({ id, owner, text: { title, body: '', changedAt } });
      localStorage.setItem(`of/support/dana/anywhere/${id}`, '{"since":2}');
    };
    keep('one', 'Night shift', 1);
    keep('two', 'Hours', 2);
  });
  await page.goto('/together/');
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  await page.evaluate(async () => {
    const { draft, uploads } = window.together;
    draft.choose('support', ['release'], []);
    await uploads.add([new File(['open'], 'hours.txt')]);
    draft.body = '[hours.txt](<hours.txt>)';
    uploads.keep(['hours.txt']);
  });
  await expect.poll(() => page.evaluate(() => window.together.uploads.isReady)).toBe(true);
  support.turnOut({ code: 'swarm_closed' });
  await expect(silent(page)).toHaveText(/swarm_closed/);
  // As long as she is in platform she keeps them.
  await expect(silent(page)).not.toContainText('with words of hers');
  await page.evaluate(() => window.together.forget({ swarm: 'platform', name: 'dana' }));
  await expect(silent(page)).toContainText('with words of hers');
  expect(await words(page)).toEqual([
    { ...HOURS, files: [['hours.txt', 4, 4]] },
    { ...HOURS, title: 'Night shift', body: '', files: [] },
  ]);
  expect(await unkept(page)).toBe('file');
  const other = await page.context().newPage();
  await other.route('**/other', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await other.goto('/other');
  await other.evaluate(() => {
    localStorage.removeItem('anywhere/one');
    localStorage.removeItem('anywhere/two');
  });
  await expect(silent(page)).not.toContainText('with words of hers');
  expect(await words(page)).toEqual([]);
  // Another tab signs moss in: what he begins stands beside nothing of hers.
  await other.evaluate(() => {
    localStorage.setItem('name/support', 'moss');
    for (const name of ['dana', 'moss']) {
      const text = { title: `Of ${name}`, body: '', topics: [], new_topics: [], changedAt: 3 };
      localStorage.setItem(`of/support/${name}/anywhere/${name}`, '{}');
      localStorage.setItem(`anywhere/${name}`, JSON.stringify({ text }));
    }
  });
  await expect.poll(() => page.evaluate(() => 'anywhere/moss' in localStorage)).toBe(true);
  expect((await words(page)).map(({ title }) => title)).toEqual(['Of dana']);
  await other.evaluate(() => localStorage.removeItem('anywhere/dana'));
  await expect.poll(() => page.evaluate(() => 'anywhere/dana' in localStorage)).toBe(false);
  expect(await page.evaluate(() => window.together.stake(['support']).stakes)).toEqual([]);
});

test('begun while she was in support alone, it goes with that: it stands among her words there', async ({
  page,
  swarms: { support },
}) => {
  await page.addInitScript(() => {
    const owner = { swarm: 'support', name: 'dana' };
    window.lay({ id: 'one', owner, text: { title: 'Night shift', body: '', changedAt: 1 } });
  });
  support.refusal = { code: 'swarm_closed' };
  await page.goto('/together/');
  await expect(silent(page)).toHaveText(/swarm_closed.*with words of hers/s);
  expect((await words(page)).map(({ title }) => title)).toEqual(['Night shift']);
  const stake = (swarm: string) =>
    page.evaluate((swarm) => window.together.stake([swarm]).stakes, swarm);
  expect(await stake('platform')).toEqual([]);
  expect(await stake('support')).toEqual(['begun']);
});

test('another tab writes, or keeps what this page cannot read', async ({
  page,
  swarms: { support },
}) => {
  support.refusal = { code: 'swarm_closed' };
  await page.goto('/together/');
  await expect(silent(page)).toHaveText(/swarm_closed/);
  await expect(silent(page)).not.toContainText('with words of hers');
  const other = await page.context().newPage();
  await other.route('**/other', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await other.goto('/other');
  const keep = (text: object) =>
    other.evaluate(
      (text) => localStorage.setItem('of/support/dana/draft/1/5', JSON.stringify(text)),
      text,
    );
  await keep({ body: 'I can call the hotel' });
  await expect(silent(page)).toContainText('with words of hers');
  expect(await words(page)).toEqual([REPLY]);
  await keep({ body: 7 });
  await expect(silent(page)).not.toContainText('with words of hers');
  expect(await page.evaluate(() => window.together.stake(['support']).stakes)).toEqual(['begun']);
});
