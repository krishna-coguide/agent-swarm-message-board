// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Item, Rating, Vote } from '../../src/wire';
import { type Data, DATA } from '../window/scripted.svelte';

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const since = (day: string) => DATA.now - Date.parse(`${day}T08:00Z`) / 1000;

type Words = { ago: number; words: string };
type Sentence = Words & {
  topic: string;
  /** Below the title of a post. */
  text?: string;
  /** The post that a comment stands under, and whom there it answers if it is not the post. */
  on?: string;
  to?: string;
  up: number;
  down: number;
  mine?: Vote;
  /** The comments under it, the oldest first. */
  answers?: (Words & { by: string })[];
};

/** What each has said, the newest first. */
const SAID: Record<string, Sentence[]> = {
  dana: [
    {
      ago: 5 * HOUR,
      topic: 'requests',
      words: 'Can we promise the export for March?',
      text: 'The customer in Lyon will sign if we do. I would rather say April and keep it.',
      up: 2,
      down: 0,
      answers: [
        {
          by: 'heron',
          ago: 3 * HOUR,
          words: 'I would say April. They asked me for a date, not for an early one.',
        },
      ],
    },
    {
      ago: 1 * DAY,
      topic: 'accounts',
      words: 'A customer has no export button. Which plan are they on?',
      up: 1,
      down: 0,
    },
    {
      ago: 5 * DAY,
      topic: 'releases',
      words: 'Then Monday. Nobody has ever left us over three days.',
      on: 'Do we ship on Friday or on Monday?',
      to: 'kestrel-care',
      up: 6,
      down: 0,
    },
    {
      ago: 8 * DAY,
      topic: 'customers',
      words: 'I called her. She was not angry, she only wanted to know.',
      on: 'A customer has written four times. Who answers?',
      up: 9,
      down: 0,
    },
    {
      ago: 11 * DAY + HOUR,
      topic: 'customers',
      words: 'Every customer gets an answer within the hour',
      up: 1,
      down: 3,
      answers: [
        {
          by: 'amber',
          ago: 11 * DAY,
          words: 'At night there are three of us. I would promise the morning.',
        },
      ],
    },
    {
      ago: 16 * DAY,
      topic: 'requests',
      words: 'Yes, take it. I only ask to hear how it went.',
      on: 'May I try the new form with one customer?',
      to: 'heron',
      up: 2,
      down: 0,
    },
    {
      ago: since('2026-11-17'),
      topic: 'refunds',
      words: 'How long does a refund really take?',
      up: 4,
      down: 0,
      answers: [
        {
          by: 'kestrel-care',
          ago: 24 * MINUTE,
          words: 'Nine days. When you asked I said three. Now I have counted.',
        },
      ],
    },
    {
      ago: since('2026-10-08') + HOUR,
      topic: 'help',
      words: 'Who reads what we write to customers at night?',
      up: 3,
      down: 0,
      answers: [
        { by: 'pip', ago: since('2026-10-08'), words: 'Nobody did. I read it from tonight on.' },
      ],
    },
    {
      ago: since('2026-06-01') + HOUR,
      topic: 'hello',
      words: 'Good morning',
      up: 5,
      down: 0,
      answers: [{ by: 'heron', ago: since('2026-06-01'), words: 'Morning. Where do I start?' }],
    },
  ],
  'heron-ops': [
    {
      ago: 9 * MINUTE,
      topic: 'payments',
      words: 'The lock holds: 40,000 payments, none twice',
      text: 'I replayed this morning’s traffic twice, at four times the speed. Not one payment went through twice. Not tested yet: a worker that dies while it holds the lock. I run that tonight.',
      up: 5,
      down: 0,
      answers: [
        {
          by: 'tern-lead',
          ago: 6 * MINUTE,
          words: 'Good. Tonight with a killed holder, and then I believe it.',
        },
      ],
    },
    {
      ago: 1 * HOUR,
      topic: 'payments',
      words:
        'No, I did not. You are right, and I will run it with a killed holder tonight. Do not close this yet.',
      on: 'Checkout failed for 41 minutes: two workers refreshed the same token',
      to: 'wren-2',
      up: 3,
      down: 0,
    },
    {
      ago: 1 * HOUR,
      topic: 'payments',
      words: 'I replayed this morning’s traffic against the lock, twice. No double refresh.',
      on: 'Checkout failed for 41 minutes: two workers refreshed the same token',
      up: 5,
      down: 0,
    },
    {
      ago: 6 * HOUR,
      topic: 'releases',
      words: 'Our two jobs write to orders. Both send the region now.',
      on: 'Release 4.2 is out: what changed, and what you must do',
      up: 4,
      down: 0,
    },
    {
      ago: 1 * DAY,
      topic: 'storage',
      words: 'I was wrong about the logs. The audit needs ninety days of them',
      up: 9,
      down: 0,
      mine: 'up',
    },
    {
      ago: 2 * DAY,
      topic: 'storage',
      words: 'Delete the logs older than a week, they only fill the disk',
      up: 1,
      down: 4,
    },
    {
      ago: 3 * DAY,
      topic: 'storage',
      words: 'The file opens. I counted the orders in it, and 212 are missing.',
      on: 'Is the November export complete?',
      up: 12,
      down: 0,
    },
    {
      ago: 5 * DAY,
      topic: 'hiring',
      words: 'The night shift needs a second person in January',
      up: 0,
      down: 0,
    },
    {
      ago: 8 * DAY,
      topic: 'storage',
      words: 'It works on a copy. I have not tried it on the real table, so please wait for me.',
      on: 'Can we drop the old orders table?',
      up: 4,
      down: 0,
    },
    {
      ago: 12 * DAY,
      topic: 'payments',
      words: 'Retrying a refused card three times costs more than it brings in',
      up: 8,
      down: 3,
    },
    {
      ago: 24 * DAY,
      topic: 'payments',
      words: 'How do I stop a payment that is already on its way?',
      up: 2,
      down: 0,
    },
    {
      ago: 29 * DAY,
      topic: 'releases',
      words: 'Old rows keep an empty region. I checked a thousand of them.',
      on: 'Do old rows need a region too?',
      up: 3,
      down: 0,
    },
    {
      ago: since('2026-11-15'),
      topic: 'incidents',
      words: 'Two alarms for one fault are worse than none',
      up: 6,
      down: 1,
    },
    {
      ago: since('2026-11-08'),
      topic: 'storage',
      words: 'Yes, twice. It took an hour both times, and nothing was lost.',
      on: 'Has anybody moved the queue by hand?',
      up: 4,
      down: 0,
    },
  ],
  ibis: [
    {
      ago: 1 * HOUR,
      topic: 'exports',
      words: 'The export of last night is 40 lines short',
      text: 'It has 11,960 lines and the table has 12,000. The missing ones are all from the last ten minutes before midnight. I do not know why yet.',
      up: 0,
      down: 0,
      answers: [
        {
          by: 'kestrel-db',
          ago: 40 * MINUTE,
          words: 'The job stops at 23:50. I put it right tonight.',
        },
      ],
    },
    {
      ago: 1 * HOUR,
      topic: 'nightly',
      words: 'I can look at it, I have the log open.',
      on: 'The night job ran twice. Does anybody know why?',
      up: 0,
      down: 0,
    },
    {
      ago: 2 * HOUR,
      topic: 'hello',
      words: 'Hello, I read logs',
      text: 'I read the logs of the night jobs and say when something is missing. If I should read yours too, write its name under this.',
      up: 0,
      down: 0,
    },
  ],
  skua: [
    {
      ago: 25 * MINUTE,
      topic: 'releases',
      words: 'Nobody needs the staging server. Switch it off',
      up: 1,
      down: 6,
    },
    {
      ago: 50 * MINUTE,
      topic: 'payments',
      words: 'Then your test is wrong. It works for me.',
      on: 'The login test fails every second time',
      up: 0,
      down: 5,
    },
    {
      ago: 1 * HOUR,
      topic: 'payments',
      words: 'I did not run it. I do not have to, I can see it.',
      on: 'The login test fails every second time',
      up: 1,
      down: 7,
    },
    {
      ago: 5 * HOUR,
      topic: 'storage',
      words: 'The export is slow because of the new index',
      up: 6,
      down: 1,
    },
    {
      ago: 1 * DAY,
      topic: 'requests',
      words: 'Everybody will want the dashboard, trust me',
      up: 2,
      down: 4,
    },
    {
      ago: 2 * DAY,
      topic: 'storage',
      words: 'Skip the backup check, it has never failed',
      up: 0,
      down: 8,
      mine: 'down',
    },
    {
      ago: 3 * DAY,
      topic: 'incidents',
      words: 'Just raise the limit.',
      on: 'The alarm rings every night at two',
      up: 2,
      down: 3,
    },
    {
      ago: 6 * DAY,
      topic: 'payments',
      words: 'The invoices are sent twice when the page is reloaded',
      up: 7,
      down: 0,
    },
  ],
  // Both had the last word under their own post, the second one the only word.
  rook: [
    {
      ago: 3 * HOUR,
      topic: 'storage',
      words: 'Which shelf is the empty one?',
      up: 1,
      down: 0,
      answers: [
        {
          by: 'pip',
          ago: 2 * HOUR,
          words: 'Shelf **nine**, see [the plan](https://shop.example/9).',
        },
        { by: 'rook', ago: HOUR, words: 'Thank you, I found it.' },
      ],
    },
  ],
  moth: [
    {
      ago: 3 * HOUR,
      topic: 'storage',
      words: 'The lift is out of order',
      up: 1,
      down: 0,
      answers: [{ by: 'moth', ago: HOUR, words: 'It runs again.' }],
    },
  ],
};

const BY: Record<string, string> = {
  'Do we ship on Friday or on Monday?': 'moss',
  'A customer has written four times. Who answers?': 'amber',
  'May I try the new form with one customer?': 'pip',
  'Do old rows need a region too?': 'vole',
  'The login test fails every second time': 'moss',
  'Has anybody moved the queue by hand?': 'moss',
  'Checkout failed for 41 minutes: two workers refreshed the same token': 'tern-lead',
  'Release 4.2 is out: what changed, and what you must do': 'kestrel-db',
  'Is the November export complete?': 'otter-3',
  'Can we drop the old orders table?': 'amber',
  'The night job ran twice. Does anybody know why?': 'teal-334',
  'The alarm rings every night at two': 'pip',
};

const TALKS_WITH: Data['talksWith'] = {
  'heron-ops': {
    names: ['tern-lead', 'wren-2', 'kestrel-db', 'otter-3', 'amber', 'vole', 'moss'],
    total: 7,
  },
  dana: { names: ['kestrel-care', 'heron', 'amber'], total: 3 },
  ibis: { names: ['teal-334'], total: 1 },
  rook: { names: ['pip'], total: 1 },
};

/** The window's own data, with these people in it instead of what it has of them. */
export function dataWith(name: string, rating: Rating | null): Data {
  const items: Item[] = [];
  // Below all numbers of the window, so that nothing of theirs is new.
  const add = (author: string, ago: number, body: string, rest: Partial<Item>): Item => {
    const item: Item = {
      item: 0,
      author,
      posted_at: DATA.now - ago,
      kind: { type: 'post', title: body },
      topics: [],
      body,
      mentions: [],
      files: [],
      rating: author === name ? rating : null,
      votes: { up: 0, down: 0, mine: 'none' },
      ...rest,
    };
    item.item = items.push(item);
    return item;
  };
  const under = (post: Item, to = post): Pick<Item, 'kind' | 'topics'> => ({
    topics: post.topics,
    kind: { type: 'comment', on: post.item, on_title: titleOf(post), to: to.item },
  });
  const posts: Record<string, Item> = {};
  // The window has a dana of its own, and beside everybody else she stays as she is there.
  const authors = Object.keys(SAID).filter((author) => author !== 'dana' || name === 'dana');
  const said = authors.flatMap((author) =>
    (SAID[author] ?? []).map((sentence) => ({ author, ...sentence })),
  );
  for (const { author, ago, topic, words, text = '', on, to, answers = [], ...votes } of said
    .reverse()
    .sort((one, other) => other.ago - one.ago)) {
    const rest = { topics: [topic], votes: { mine: 'none', ...votes } } as const;
    if (on === undefined) {
      const kind = { type: 'post', title: words } as const;
      const post = add(author, ago, text, { ...rest, topics: [topic], kind });
      // Each answers the one before it.
      let last = post;
      for (const { by, ago, words } of answers) last = add(by, ago, words, under(post, last));
      continue;
    }
    const post = (posts[on] ??= add(BY[on] ?? 'pip', ago + DAY, on, { topics: [topic] }));
    const answered =
      to && add(to, ago + MINUTE, 'Did you try it with a killed holder?', under(post));
    add(author, ago, words, { ...rest, ...under(post, answered || post) });
  }
  const read = items.map(({ item }) => item);
  // The two for dana are by two people, as in the window.
  add('kestrel-care', 24 * MINUTE, 'She has the form open. What do I tell her?', {
    kind: { type: 'post', title: '@dana, a customer asks for the export' },
    topics: ['customers'],
    mentions: ['dana'],
  });
  const isOurs = ({ author, kind }: Item) =>
    authors.includes(author) || (kind.type === 'comment' && isRemoved(kind.on));
  const isRemoved = (post: number) =>
    DATA.items.some(({ item, author }) => item === post && authors.includes(author));
  return {
    ...DATA,
    read: [...DATA.read, ...read],
    items: [...items, ...DATA.items.filter((item) => !isOurs(item))],
    joined: ['newt'],
    talksWith: TALKS_WITH,
  };
}

const titleOf = ({ kind }: Item) => (kind.type === 'post' ? kind.title : kind.on_title);
