// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test as base } from '@playwright/test';
import { NOTHING } from '../../src/feeds/parts';
import type { Follows } from '../../src/wire';
import type { Shaped } from './shaped.svelte';

const about = (topics: string): Follows => ({
  ...NOTHING,
  topics: topics.split(' ').filter(Boolean),
});
const AGENT = ' If an agent works under your name, this feed wakes it too.';
const FREE = "You can't rename it later. It gets a place under Following.";

class Sentence {
  constructor(readonly page: Page) {}

  /** Of a feed with this name, or a new one. */
  async open(topics: string, name: string | null = null, feeds: Record<string, Follows> = {}) {
    await this.page.goto('/feeds/');
    const all = name ? { ...feeds, [name]: about(topics) } : feeds;
    await this.page.evaluate(
      ([feeds, name, wants]) =>
        void (window.shaped = new window.Shaped(new Map(Object.entries(feeds)), name, wants)),
      [all, name, about(topics)] as const,
    );
  }

  /** What she does, or what comes from outside. */
  does<T>(act: (shaped: Shaped, given: T) => unknown, given: T): Promise<void>;
  does(act: (shaped: Shaped) => unknown): Promise<void>;
  async does(act: (shaped: Shaped, given: never) => unknown, given?: unknown): Promise<void> {
    await this.page.evaluate(`(${String(act)})(window.shaped, ${JSON.stringify(given)}), null`);
  }

  seen = () => this.page.evaluate(() => window.shaped.seen());

  async shows(seen: Partial<ReturnType<Shaped['seen']>>): Promise<void> {
    await expect.poll(this.seen).toMatchObject(seen);
  }
}

const test = base.extend<{ sentence: Sentence }>({
  sentence: async ({ page }, use) => {
    // Shortly after midnight not all of them would be of today.
    await page.clock.setFixedTime(new Date(2026, 6, 15, 14));
    await use(new Sentence(page));
  },
});

test('she makes one', async ({ sentence }) => {
  await sentence.open('');
  await sentence.shows({ line: '', button: null });
  await sentence.does(({ shaping }) => shaping.choose());
  await sentence.shows({ line: '', button: null });
  // The server refuses a question without a word.
  expect(await sentence.page.evaluate(() => window.shaped.asked)).toEqual([]);
  await sentence.does(({ shaping }, part) => shaping.point({ type: 'adds', part }), about('ab'));
  await sentence.shows({ line: '2 in the last 7 days, both today.', button: null });
  await sentence.does(({ shaping }, part) => shaping.take(part), about('ab'));
  await sentence.shows({
    line: '2 in the last 7 days, both today. These would have come.',
    button: 'keeps',
    isResting: true,
  });
  await sentence.does(({ shaping }) => shaping.call(true));
  await sentence.shows({ line: FREE, isResting: true });
  await sentence.does(({ shaping }) => shaping.type('morning', false));
  await sentence.shows({ line: FREE, isResting: false });
  await sentence.does(({ shaping }) => shaping.keep());
  expect(await sentence.page.evaluate(() => window.shaped.pressed)).toEqual([
    { type: 'make', name: 'morning', wants: about('ab') },
  ]);
});

test('a word under her hand is counted with and without, and what goes with it is known', async ({
  sentence,
}) => {
  await sentence.open('ab cde', 'morning');
  await sentence.shows({ line: '5 in the last 7 days, all of them today.', button: 'ends' });
  await sentence.does(
    ({ shaping }, part) => shaping.point({ type: 'takesOut', part }),
    about('ab'),
  );
  await sentence.shows({ line: '3 in the last 7 days without ab, 5 with.', button: 'ends' });
  expect(await sentence.page.evaluate(() => window.shaped.shaping.leaving)).toEqual([
    200, 201, 299,
  ]);
  await sentence.does(({ shaping }) => shaping.point(null));
  await sentence.shows({ line: '5 in the last 7 days, all of them today.' });
  expect(await sentence.page.evaluate(() => window.shaped.shaping.leaving)).toEqual([]);
});

test('until the answer is there the line stays, and a question that nobody waits for is taken back', async ({
  sentence,
}) => {
  await sentence.open('ab cde', 'morning');
  await sentence.does((shaped) => shaped.silent.push('ab'));
  const line = '5 in the last 7 days, all of them today.';
  await sentence.shows({ line });
  await sentence.does(
    ({ shaping }, part) => shaping.point({ type: 'takesOut', part }),
    about('cde'),
  );
  await expect.poll(() => sentence.page.evaluate(() => window.shaped.asked)).toContain('ab');
  await sentence.shows({ line });
  await sentence.does(({ shaping }) => shaping.point(null));
  await expect.poll(() => sentence.page.evaluate(() => window.shaped.takenBack)).toEqual(['ab']);
});

test('a question is refused: the line speaks of the sentence, never of the word before', async ({
  sentence,
}) => {
  await sentence.open('ab cde', 'morning');
  const point = (topic: string) =>
    sentence.does(({ shaping }, part) => shaping.point({ type: 'takesOut', part }), about(topic));
  const asked = () => sentence.page.evaluate(() => window.shaped.asked.filter((a) => a === 'cde'));
  await sentence.does((shaped) => shaped.refused.push('cde'));
  await point('cde');
  await sentence.shows({ line: '2 in the last 7 days without cde, 5 with.' });
  await point('ab');
  await expect.poll(asked).toHaveLength(1);
  await sentence.shows({ line: '5 in the last 7 days, all of them today.' });
  // She comes back to it, and it is asked for once more.
  await sentence.does((shaped) => {
    shaped.shaping.point(null);
    shaped.refused = [];
  });
  await point('ab');
  await sentence.shows({ line: '3 in the last 7 days without ab, 5 with.' });
});

test('a single word whose question is refused says so, and holds no other back', async ({
  sentence,
}) => {
  await sentence.open('ab', 'morning');
  const found = () => sentence.page.evaluate(() => window.shaped.found);
  await sentence.does((shaped, looksAt) => {
    shaped.refused.push('cde');
    shaped.looksAt = looksAt;
  }, about('cde'));
  await expect.poll(found).toBe('refused');
  await sentence.does((shaped, looksAt) => (shaped.looksAt = looksAt), about('f'));
  await expect.poll(found).toHaveLength(2);
});

test('a word that is taken out comes back to its old place', async ({ sentence }) => {
  await sentence.open('ab cde f', 'morning');
  await sentence.does(({ shaping }, part) => shaping.takeOut(part), about('ab'));
  await sentence.does(({ shaping }, part) => shaping.take(part), about('new'));
  await sentence.shows({
    line: `No longer ab. 7 in the last 7 days, all of them today.${AGENT}`,
    button: 'keeps',
    isResting: false,
    topics: 'cde f new',
  });
  await sentence.does(({ shaping }, part) => shaping.putBack(part), about('ab'));
  await sentence.shows({ topics: 'ab cde f new', button: 'keeps' });
  await sentence.does(({ shaping }, part) => shaping.takeOut(part), about('new'));
  await sentence.shows({ button: 'ends' });
});

test('out of a new one that began with what she follows, each comes back to its old place', async ({
  sentence,
}) => {
  await sentence.open('ab cde f', null, { following: about('ab cde f') });
  await sentence.does((shaped) => (shaped.from = shaped.wants));
  await sentence.does(({ shaping }, part) => shaping.takeOut(part), about('ab f'));
  await sentence.does(({ shaping }, part) => shaping.take(part), about('new'));
  await sentence.does(({ shaping }, part) => shaping.takeOut(part), about('new'));
  const come = '3 in the last 7 days, all of them today. These would have come.';
  await sentence.shows({ line: `You still follow ab and f. ${come}`, topics: 'cde' });
  // She stops following one of them, and follows another one.
  await sentence.does(
    (shaped, following) => (shaped.feeds = new Map([['following', following]])),
    about('cde f later'),
  );
  await sentence.shows({ line: `You still follow f. ${come}` });
  await sentence.does(({ shaping }, part) => shaping.take(part), about('new'));
  await sentence.does(({ shaping }, part) => shaping.putBack(part), about('ab'));
  await sentence.shows({ topics: 'ab cde new' });
});

test('it ends and comes back on the same spot', async ({ sentence }) => {
  await sentence.open('ab', 'morning');
  await sentence.does(({ shaping }) => shaping.point({ type: 'ends', name: 'morning' }));
  const ends = 'morning ends. The posts stay. An agent of yours stops waiting for it.';
  await sentence.shows({ line: ends, button: 'ends' });
  await sentence.does(({ shaping }) => void shaping.end('morning'));
  await sentence.shows({ line: ends });
  await sentence.does(({ answer }, brings) => answer({ type: 'ended', brings }), about('ab x'));
  const ended = { line: 'morning has ended. The posts stay.', button: 'bringsBack' } as const;
  await sentence.shows(ended);
  await sentence.does(({ shaping }) => void shaping.bringBack('morning'));
  await sentence.shows(ended);
  await sentence.does(
    ({ answer }, follows) => answer({ type: 'done', follows, isBack: false }),
    about('ab x'),
  );
  await sentence.shows({ line: 'morning is back, from now on.', button: 'ends', topics: 'ab x' });
  expect(await sentence.page.evaluate(() => window.shaped.pressed)).toEqual([
    { type: 'end', name: 'morning', saw: about('ab') },
    { type: 'make', name: 'morning', wants: about('ab x'), isBack: true },
  ]);
});

test('it ends while Keep waits: a word she has added since comes back too', async ({
  sentence,
}) => {
  await sentence.open('ab', 'morning');
  await sentence.does(({ shaping }, part) => shaping.take(part), about('cde'));
  await sentence.does(({ shaping }) => void shaping.keep());
  await sentence.does(({ shaping }, part) => shaping.take(part), about('f'));
  await sentence.does(({ answer }, brings) => answer({ type: 'ended', brings }), about('ab cde x'));
  await sentence.shows({ button: 'bringsBack', topics: 'ab cde f' });
  // It takes nothing in or out until it is back.
  await sentence.does(({ shaping }, part) => shaping.takeOut(part), about('f'));
  await sentence.does(({ shaping }, part) => shaping.take(part), about('new'));
  await sentence.does(({ shaping }) => shaping.choose('n'));
  await sentence.shows({ line: 'morning has ended. The posts stay.', topics: 'ab cde f' });
  await sentence.does(({ shaping }) => void shaping.bringBack('morning'));
  const all = about('ab cde x f');
  expect(await sentence.page.evaluate(() => window.shaped.pressed.at(-1))).toEqual({
    type: 'make',
    name: 'morning',
    wants: all,
    isBack: true,
  });
  await sentence.does(
    ({ answer }, follows) => answer({ type: 'done', follows, isBack: false }),
    all,
  );
  await sentence.shows({ button: 'ends', topics: 'ab cde x f' });
});

test('it is refused while she has gone on: her word stays, and so does what she pressed', async ({
  sentence,
}) => {
  await sentence.open('ab', 'morning');
  await sentence.does(({ shaping }, part) => shaping.take(part), about('cde'));
  await sentence.does(({ shaping }) => void shaping.keep());
  await sentence.does(({ shaping }, part) => shaping.take(part), about('f'));
  await sentence.does(
    ({ answer }, [saw, wants]) =>
      answer({
        type: 'refused',
        refusal: { code: 'cannot_store' },
        press: { type: 'change', name: 'morning', saw, wants },
      }),
    [about('ab x'), about('ab cde x')] as const,
  );
  await sentence.shows({
    topics: 'ab cde x f',
    button: 'keeps',
    line: 'morning could not be changed.',
  });
});

test('it ends while Keep waits and she takes every word out: all of it comes back', async ({
  sentence,
}) => {
  await sentence.open('ab', 'morning');
  await sentence.does(({ shaping }, part) => shaping.take(part), about('cde'));
  await sentence.does(({ shaping }) => void shaping.keep());
  await sentence.does(({ shaping }, part) => shaping.takeOut(part), about('ab cde'));
  await sentence.does(({ answer }, brings) => answer({ type: 'ended', brings }), about('ab cde x'));
  await sentence.does(({ shaping }) => void shaping.bringBack('morning'));
  expect(await sentence.page.evaluate(() => window.shaped.pressed.at(-1))).toEqual({
    type: 'make',
    name: 'morning',
    wants: about('ab cde x'),
    isBack: true,
  });
  await sentence.does(
    ({ answer }, follows) => answer({ type: 'done', follows, isBack: false }),
    about('ab cde x'),
  );
  await sentence.shows({ button: 'ends', topics: 'ab cde x' });
});

test('all words taken out, and ended: all of it comes back', async ({ sentence }) => {
  await sentence.open('ab', 'morning');
  await sentence.does(({ shaping }, part) => shaping.takeOut(part), about('ab'));
  await sentence.shows({ button: 'ends', topics: '' });
  await sentence.does(({ shaping }) => shaping.choose('zz'));
  await sentence.does((shaped) => (shaped.fitsNothing = true));
  await sentence.shows({ line: 'No topic or member has that name.', button: 'ends' });
  await sentence.does(({ shaping }) => void shaping.end('morning'));
  await sentence.does(({ answer }, brings) => answer({ type: 'ended', brings }), about('ab'));
  await sentence.does(({ shaping }) => void shaping.bringBack('morning'));
  expect(await sentence.page.evaluate(() => window.shaped.pressed.at(-1))).toEqual({
    type: 'make',
    name: 'morning',
    wants: about('ab'),
    isBack: true,
  });
});

for (const { since, change, wants } of [
  { since: '', change: 'none', wants: 'ab' },
  { since: ', and she has added a word', change: 'take', wants: 'ab cde' },
  { since: ', and she has taken all words out', change: 'takeOut', wants: 'ab' },
] as const)
  test(`it ends elsewhere${since}: the same as after her own press`, async ({ sentence }) => {
    await sentence.open('ab', 'morning');
    if (change === 'take')
      await sentence.does(({ shaping }, part) => shaping.take(part), about('cde'));
    if (change === 'takeOut')
      await sentence.does(({ shaping }, part) => shaping.takeOut(part), about('ab'));
    await sentence.does((shaped) => (shaped.feeds = new Map()));
    await sentence.shows({ line: 'morning has ended. The posts stay.', button: 'bringsBack' });
    await sentence.does(({ shaping }) => void shaping.bringBack('morning'));
    expect(await sentence.page.evaluate(() => window.shaped.pressed)).toEqual([
      { type: 'make', name: 'morning', wants: about(wants), isBack: true },
    ]);
  });

for (const { what, before, answer, line } of [
  {
    what: 'there is no room',
    before: 19,
    answer: { type: 'full', named: 19 },
    line: /^You have 19 feeds with a name, and there is no room for more\./,
  },
  {
    what: 'its name is taken',
    before: 1,
    answer: { type: 'taken', follows: about('x') },
    line: /^There is a feed-1 already\./,
  },
] as const)
  test(`refused because ${what}: the line says so only as long as it is true`, async ({
    sentence,
  }) => {
    await sentence.open('ab', null);
    await sentence.does(({ shaping }) => {
      shaping.type('feed-1', false);
      shaping.call(false);
      void shaping.keep();
    });
    const names = Array.from({ length: before }, (_, at) => `feed-${at + 1}`);
    await sentence.does(
      (shaped, { names, answer, x }) => {
        shaped.feeds = new Map(names.map((name) => [name, x]));
        shaped.answer(answer);
      },
      { names, answer, x: about('x') },
    );
    await expect.poll(async () => (await sentence.seen()).line).toMatch(line);
    // One ends in a terminal.
    await sentence.does((shaped) => {
      shaped.feeds = new Map([...shaped.feeds].slice(1));
    });
    await sentence.shows({
      line: '2 in the last 7 days, both today. These would have come.',
      button: 'keeps',
      isResting: false,
    });
  });

test('twenty from the terminal: two have to end before she can keep hers', async ({ sentence }) => {
  await sentence.open('ab', null);
  await sentence.does((shaped, x) => {
    shaped.feeds = new Map(Array.from({ length: 20 }, (_, at) => [`feed-${at + 1}`, x]));
  }, about('x'));
  const no = 'You have 20 feeds with a name, and there is no room for more.';
  await sentence.shows({ line: `${no} End two, and this one has its place.`, button: null });
  const end = (name: string) =>
    sentence.does((shaped, name) => {
      void shaped.shaping.end(name);
      const brings = shaped.feeds.get(name);
      shaped.feeds = new Map([...shaped.feeds].filter(([other]) => other !== name));
      if (brings) shaped.answer({ type: 'ended', brings });
    }, name);
  await end('feed-1');
  await sentence.shows({
    line: 'feed-1 has ended. The posts stay. End one more, and this one has its place.',
    button: null,
  });
  await end('feed-2');
  await sentence.shows({ line: 'feed-2 has ended. The posts stay.', button: 'keeps' });
});

for (const named of [19, 20])
  test(`it does not come back beside ${named}: the line says so until one has ended`, async ({
    sentence,
  }) => {
    await sentence.open('ab', 'morning');
    await sentence.does((shaped) => (shaped.feeds = new Map()));
    await sentence.does(({ shaping }) => void shaping.bringBack('morning'));
    await sentence.does(
      (shaped, { named, x }) => {
        shaped.feeds = new Map(Array.from({ length: named }, (_, at) => [`feed-${at}`, x]));
        shaped.answer({ type: 'full', named });
      },
      { named, x: about('x') },
    );
    await expect
      .poll(async () => (await sentence.seen()).line)
      .toContain(`You have ${named} feeds`);
    await sentence.does((shaped) => {
      shaped.feeds = new Map([...shaped.feeds].slice(1));
    });
    await sentence.shows({ line: 'morning has ended. The posts stay.', button: 'bringsBack' });
  });

test('what was said of a press goes when she does the next thing, not when she points', async ({
  sentence,
}) => {
  await sentence.open('ab', null, { evening: about('x') });
  await sentence.does(({ shaping }) => {
    shaping.type('morning', false);
    void shaping.keep();
  });
  await sentence.does((shaped, follows) => {
    shaped.feeds = new Map([['morning', follows]]);
    shaped.answer({ type: 'taken', follows });
  }, about('y'));
  const taken = 'There is a morning already. It tells you about y.';
  await sentence.shows({ line: taken });
  await sentence.does(
    ({ shaping }, part) => shaping.point({ type: 'takesOut', part }),
    about('ab'),
  );
  await sentence.shows({ line: taken });
  await sentence.does(({ shaping }) => shaping.type('mornings', false));
  await sentence.shows({ line: FREE });
});

test('one press at a time, and what she has changed since stays', async ({ sentence }) => {
  await sentence.open('ab', 'morning');
  await sentence.does(({ shaping }, part) => shaping.take(part), about('cde'));
  await sentence.does((shaped) => {
    void shaped.shaping.keep();
    shaped.running = { type: 'keeps', name: 'morning' };
    void shaped.shaping.keep();
    void shaped.shaping.end('morning');
  });
  await sentence.shows({ isResting: true });
  expect(await sentence.page.evaluate(() => window.shaped.pressed.length)).toBe(1);
  await sentence.does(({ shaping }, part) => shaping.take(part), about('f'));
  await sentence.does((shaped, follows) => {
    shaped.running = null;
    shaped.answer({ type: 'done', follows, isBack: false });
  }, about('ab cde x'));
  // The x has come from a terminal. She has not taken it out.
  await sentence.shows({ topics: 'ab cde x f', button: 'keeps', isResting: false });
});

test('too many: Keep rests until it fits', async ({ sentence }) => {
  const many = Array.from({ length: 50 }, (_, at) => `t${at}`).join(' ');
  await sentence.open('ab', 'morning');
  await sentence.does(({ shaping }, part) => shaping.take(part), about('cde'));
  await sentence.does(({ shaping }) => void shaping.keep());
  await sentence.does(({ answer }, given) => answer({ type: 'over', ...given }), {
    follows: about(many),
    whole: about(`${many} cde`),
  });
  await sentence.shows({
    line: "morning has grown meanwhile. With yours that's 51, and 50 fit. Take one out, and you can keep it.",
    isResting: true,
  });
  await sentence.does(({ shaping }, part) => shaping.takeOut(part), about('t0'));
  await sentence.shows({ button: 'keeps', isResting: false });
  // At fifty nothing more goes in.
  await sentence.does(({ shaping }, part) => shaping.take(part), about('more'));
  expect(await sentence.page.evaluate(() => window.shaped.wants.topics)).not.toContain('more');
});

test('nineteen have a name: no Keep, until she ends one', async ({ sentence }) => {
  const feeds = Object.fromEntries(
    Array.from({ length: 19 }, (_, at) => [`feed-${at}`, about('x')] as const),
  );
  await sentence.open('ab', null, { ...feeds, following: about('x'), inbox: NOTHING });
  await sentence.shows({
    line: 'You have 19 feeds with a name, and there is no room for more. End one, and this one has its place.',
    button: null,
  });
  await sentence.does((shaped) => {
    void shaped.shaping.end('feed-3');
    const feeds = new Map(shaped.feeds);
    feeds.delete('feed-3');
    shaped.feeds = feeds;
  });
  await sentence.does(({ answer }, brings) => answer({ type: 'ended', brings }), about('x'));
  await sentence.shows({ line: 'feed-3 has ended. The posts stay.', button: 'keeps' });
  await sentence.does(({ shaping }) => void shaping.bringBack('feed-3'));
  // Nothing of the sentence that is open.
  expect(await sentence.page.evaluate(() => window.shaped.pressed.at(-1))).toEqual({
    type: 'make',
    name: 'feed-3',
    wants: about('x'),
    isBack: true,
  });
});
