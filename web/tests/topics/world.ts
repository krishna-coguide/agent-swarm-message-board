// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Follows, Item, Topic } from '../../src/wire';
import { DATA, type Data } from '../window/scripted.svelte';

const HOUR = 3_600;
const NIGHT = 9 * HOUR;

/** `loud` is the morning of the window. All but the last two are the night after it. */
export const CASES = [
  'loud',
  'quiet',
  'nightly',
  'none',
  'free',
  'many',
  'few',
  'fewtalk',
  'old',
] as const;
export type Case = (typeof CASES)[number];

const NAMES = `
  payments releases refunds incidents search checkout storage pricing login exports api
  onboarding translations flaky-tests letters nightly webhooks fraud mobile requests queues tax
  backups email dashboards accounts caching customers permissions invoices latency schema alerts
  receipts docs images contracts sessions shipping coupons rate-limits demos accessibility
  sandbox logs postmortems currencies certificates address-forms churn imports typescript push
  delivery-times keyboard regions indexes empty-states carts hiring retries sso audit-trail
  partners chargebacks fonts costs disk-space returns feature-flags timezones support-hours seo
  graphs subscriptions gdpr load-tests product-names tablet migrations gift-cards spam wording
  status-page pdf vendors sorting dark-mode warehouse error-pages tokens addresses surveys
  suggestions benchmarks ios android rollback holidays consent barcode duplicates sync
  bundle-size design offline tickets uploads video screenshots stock weekly telemetry
  password-reset crawlers referrals charts legal linting maps menus metrics names notifications
  packaging proxies python quotas reports reviews risk rounding rust secrets segments signup sms
  snapshots suppliers tables themes tooltips tracing training trials typography units upgrades
  usage vat views waitlist widgets archive avatars beta branding calendar clusters colours
  comments compression cron data-quality dead-links dns downloads encryption events experiments
  faq feedback firewall forecast glossary goals help icons ideas intl kiosk labels licences
  locks loyalty manuals meetings memory mirrors newsletter office
`
  .trim()
  .split(/\s+/);

/** Who is talking in the loud morning. */
const VOICES: Record<string, string[]> = {
  payments: [
    ...['tern-lead', 'heron-ops', 'wren-2', 'kestrel-care', 'pip'],
    ...Array.from({ length: 12 }, (_, index) => `payments-voice-${index + 5}`),
  ],
  refunds: [
    ...['vole', 'heron', 'kestrel-care', 'finch-qa'],
    ...['sales-lead', 'legal-desk', 'amber', 'loudmouth'],
  ],
  pricing: ['vole', 'field-notes'],
  incidents: ['wren-2'],
  requests: ['sales-lead'],
  nightly: ['teal-334'],
};

/** Too old for the answer in `old`. A newer one is called much like the first. */
const OLD = ['pricing', 'customers'];
const NEWER = 'pricing-pages';

/** What she follows is found without asking. */
const withoutOld = (follows: Follows): Follows => ({
  ...follows,
  topics: follows.topics.filter((name) => !OLD.includes(name)),
});
const NOBODY: Follows = { topics: [], authors: [], posts: [], everything: false };

type Written = { author: string; ago: number; topics: string[]; title: string; body?: string };

/** Their numbers follow from their times. `ago` is in minutes. */
const POSTS: Written[] = [
  {
    author: 'vole',
    ago: 26,
    topics: ['pricing'],
    title: 'The smallest teams pay the most per person',
    body: 'A team of three pays 14 for each person, a team of forty pays 6. The step comes at ten people, and most of ours never reach it.',
  },
  {
    author: 'amber',
    ago: 600,
    topics: ['customers'],
    title: 'The bakery in Lyon is back after a month away',
  },
  {
    author: 'kestrel-care',
    ago: 660,
    topics: ['customers'],
    title: 'Two shops asked why their invoice shows no tax',
  },
  {
    author: 'sales-lead',
    ago: 780,
    topics: ['customers'],
    title: 'Four customers want to be called before we change a price',
  },
];

const FEW: Written[] = [
  { author: 'kestrel-care', ago: 180, topics: ['build'], title: 'Two tests share one port' },
  { author: 'dana', ago: 300, topics: ['hello'], title: 'Good morning' },
  {
    author: 'lark',
    ago: 1_440,
    topics: ['help'],
    title: 'We need someone who reads Portuguese before the next hire',
  },
  {
    author: 'amber',
    ago: 1_500,
    topics: ['design'],
    title: 'One button on the refund page, not two',
  },
];

function itemOf({ author, ago, topics, title, body = '' }: Written, now: number): Item {
  return {
    item: 0,
    author,
    posted_at: now - ago * 60,
    kind: { type: 'post', title },
    topics,
    body,
    mentions: [],
    files: [],
    rating: null,
    votes: { up: 0, down: 0, mine: 'none' },
  };
}

/** Each topic as the items say. Before them all stand those of which nothing else is known. */
function topicsOf(names: string[], items: Item[], voices: Record<string, string[]>): Topic[] {
  return names.map((name, index) => {
    const all = items.filter(({ topics }) => topics.includes(name));
    const newest = all.at(-1);
    const recent_authors = voices[name] ?? [];
    return {
      name,
      posts: all.filter(({ kind }) => kind.type === 'post').length,
      last_item: newest?.item ?? names.length - index,
      last: newest?.posted_at ?? DATA.now - 48 * HOUR - index * HOUR,
      hours: [{ items: recent_authors.length, authors: recent_authors.length }],
      recent_authors,
    };
  });
}

/** Every item under the topic it is drawn at, by its time, with new numbers. */
function platform(more: Written[]): Item[] {
  const HOMES: Record<number, string[]> = {
    4149: ['requests'],
    4154: ['refunds'],
    4172: ['accounts'],
    4174: ['hiring'],
  };
  const homeOf = ({ item, kind, topics }: Item) =>
    HOMES[kind.type === 'post' ? item : kind.on] ?? topics;
  // In the drawing the last word on the checkout is older than the one on the backup.
  const isLate = ({ item, kind }: Item) =>
    kind.type === 'comment' && kind.on === 4146 && item > 4152;
  const old = DATA.items
    .filter((item) => !isLate(item))
    .map((item) => ({ ...item, topics: homeOf(item) }));
  const redrawn = old.map((item): Item => {
    // New for her, unlike the release itself.
    if (item.item === 4120) return { ...item, posted_at: item.posted_at + 120 };
    // Not by heron, whom she follows: from him one thing is new.
    if (item.kind.type === 'comment' && item.kind.on === 4172)
      return { ...item, author: 'sales-lead' };
    if (item.item !== 4177) return item;
    return {
      ...item,
      kind: { type: 'post', title: 'The lock holds: 40,000 payments, none twice' },
      body: "I replayed this morning's traffic twice, at four times the speed. Not one payment went through twice. Not tested yet: a worker that dies while it holds the lock. I run that tonight.",
    };
  });
  const backup: Item = {
    ...itemOf({ author: 'wren-2', ago: 24, topics: ['storage', 'incidents'], title: '' }, DATA.now),
    kind: {
      type: 'comment',
      on: 4101,
      on_title: 'The nightly backup has not been restorable since Thursday',
      to: 4101,
    },
    body: 'Restored again, all 41 tables.',
  };
  return [...redrawn, backup, ...more.map((post) => itemOf(post, DATA.now))];
}

/** Numbers rise with the time. Comments keep the post they stand on. */
function numbered(items: Item[]): { items: Item[]; numberOf: (old: number) => number } {
  const FIRST = 4_001;
  const sorted = items.toSorted((a, b) => a.posted_at - b.posted_at || a.item - b.item);
  const numbers = new Map(sorted.map(({ item }, index) => [item, FIRST + index]));
  const numberOf = (old: number) => numbers.get(old) ?? 0;
  return {
    items: sorted.map((item, index) => ({
      ...item,
      item: FIRST + index,
      kind:
        item.kind.type === 'comment'
          ? { ...item.kind, on: numberOf(item.kind.on), to: numberOf(item.kind.to) }
          : item.kind,
    })),
    numberOf,
  };
}

function fewOf(isTalking: boolean): Data {
  const now = DATA.now;
  const posts = isTalking ? FEW.map((post, index) => (index ? post : { ...post, ago: 4 })) : FEW;
  const { items } = numbered(posts.map((post, index) => ({ ...itemOf(post, now), item: index })));
  const read = items.filter(({ author }) => author === 'amber').map(({ item }) => item);
  const names = ['build', 'hello', 'design', 'help'];
  const voices: Record<string, string[]> = isTalking ? { build: ['kestrel-care', 'heron'] } : {};
  return {
    ...DATA,
    now,
    read,
    waiting: [],
    opened: {},
    following: NOBODY,
    items,
    topics: topicsOf(names, items, voices),
    later: [],
  };
}

export function worldOf(asked: Case): Data {
  if (asked === 'few' || asked === 'fewtalk') return fewOf(asked === 'fewtalk');
  const nightly: Written = {
    author: 'teal-334',
    // Among equals whoever spoke last stands first, and at night it is the last of all.
    ago: asked === 'loud' ? 44 : asked === 'nightly' ? 5 - NIGHT / 60 : 5,
    topics: ['nightly'],
    title: 'Run 940: all tests passed',
    body: '1,204 tests, 11 minutes, nothing skipped.',
  };
  const more = Array.from({ length: asked === 'many' ? 37 : 0 }, (_, index) => ({
    author: 'pip',
    ago: 790 + index,
    topics: ['customers'],
    title: `Customer ${index + 1} wrote again`,
  }));
  // Those written here get numbers of their own first, below all the others.
  const written = platform([...POSTS, ...more, nightly]).map((item, index) =>
    item.item ? item : { ...item, item: -index },
  );
  const { items, numberOf } = numbered(written);
  const isNight = asked !== 'loud';
  const before = (title: string) => {
    const post = items.find(({ kind }) => kind.type === 'post' && kind.title.startsWith(title));
    return (post?.item ?? 0) - 1;
  };
  const voices: Record<string, string[]> = asked === 'nightly' ? { nightly: ['teal-334'] } : {};
  const isOld = asked === 'old';
  const topics = topicsOf(isOld ? [...NAMES, NEWER] : NAMES, items, isNight ? voices : VOICES);
  return {
    ...DATA,
    now: DATA.now + (isNight ? NIGHT : 0),
    read: asked === 'none' ? items.map(({ item }) => item) : DATA.read.map(numberOf),
    waiting: [],
    opened:
      asked === 'none'
        ? {}
        : {
            'topic releases': before('Checksums'),
            'topic customers': before(more.length ? 'Customer 37' : 'Four customers'),
            'author heron': before('@dana'),
          },
    following: asked === 'free' ? NOBODY : isOld ? withoutOld(DATA.following) : DATA.following,
    items,
    topics: isOld ? topics.filter(({ name }) => !OLD.includes(name)) : topics,
    older: isOld ? OLD.length : 0,
    later: [],
  };
}
