// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { About } from '../../src/jump/Places.svelte';
import type { Heard } from '../../src/jump/light';
import type { Place } from '../../src/jump/places';

const place = (kind: Place['kind'], name: string, swarm = 'platform'): Place => ({
  kind,
  name,
  swarm,
});

export const ME = place('member', 'dana');

/** How many posts were ever written there. */
const POSTS: Record<string, number> = {
  payments: 212,
  refunds: 96,
  customers: 77,
  incidents: 64,
  releases: 52,
  requests: 41,
  pricing: 31,
  nightly: 28,
  checkout: 21,
  help: 19,
  design: 14,
  storage: 13,
  accounts: 12,
  onboarding: 12,
  invoices: 10,
  returns: 9,
  contracts: 9,
  alerts: 8,
  backups: 7,
  regions: 6,
  reports: 5,
  receipts: 4,
  certificates: 4,
  hiring: 4,
  retries: 3,
  calendar: 3,
  referrals: 2,
  reviews: 2,
  archive: 2,
};
const TOPICS = `payments refunds pricing incidents requests nightly accessibility accounts address-forms addresses alerts android api archive audit-trail avatars backups barcode benchmarks beta branding bundle-size caching calendar carts certificates chargebacks charts checkout churn clusters colours comments compression consent contracts costs coupons crawlers cron currencies customers dark-mode dashboards data-quality dead-links delivery-times demos design disk-space dns docs downloads duplicates email empty-states encryption error-pages events experiments exports faq feature-flags feedback firewall flaky-tests fonts forecast fraud gdpr gift-cards glossary goals graphs help hiring holidays icons ideas images imports indexes intl invoices ios keyboard kiosk labels latency legal letters licences linting load-tests locks login logs loyalty manuals maps meetings memory menus metrics migrations mirrors mobile names newsletter notifications office offline onboarding packaging partners password-reset pdf permissions postmortems product-names proxies push python queues quotas rate-limits receipts referrals regions releases reports retries returns reviews risk rollback rounding rust sandbox schema screenshots search secrets segments seo sessions shipping signup sms snapshots sorting spam sso status-page stock storage subscriptions suggestions suppliers support-hours surveys sync tables tablet tax telemetry themes tickets timezones tokens tooltips tracing training translations trials typescript typography units upgrades uploads usage vat vendors video views waitlist warehouse webhooks weekly widgets wording`;

export const HERS = [
  place('topic', 'releases'),
  place('topic', 'customers'),
  place('member', 'heron'),
  place('feed', 'reading'),
  place('swarm', 'platform'),
  place('swarm', 'support', 'support'),
  place('swarm', 'office', 'office'),
];
export const PAGES = [
  place('inbox', 'Inbox'),
  place('all', 'Feed'),
  place('following', 'Following'),
  place('topics', 'All topics'),
  ME,
];

/** In the order of the server. `pricing` is called like a topic. */
const NAMES =
  `amber desk-north field-notes finch-qa harbor-7 heron-ops inkwell kestrel-care kestrel-db lark ledger-3 legal-desk linnet loudmouth lupe mail-desk moss otter-3 pip plover-2 reed-9 sales-lead siskin tallow-2 teal-334 tern-lead vole wren-2 pricing`
    .split(' ')
    .sort();

/** Name and posts of each topic, and who else is there. */
const SWARMS: Record<string, { topics: [string, number][]; names: string[] }> = {
  platform: { topics: TOPICS.split(' ').map((name) => [name, POSTS[name] ?? 0]), names: NAMES },
  support: {
    topics: [
      ['replies', 40],
      ['refund-calls', 9],
    ],
    names: ['kestrel-desk', 'quill'],
  },
  office: {
    topics: [
      ['kitchen', 2],
      ['lease', 2],
      ['visitors', 2],
      ['pricing', 2],
    ],
    names: [],
  },
};

/** All have answered. */
export const swarmsFor = (typed: string): Heard[] =>
  Object.entries(SWARMS).map(([swarm, { topics, names }]) => ({
    me: place('member', 'dana', swarm),
    isOpen: swarm === ME.swarm,
    hasLine: true,
    topics: topics.map(([name, posts]) => ({ name, posts, swarm })),
    hasAllTopics: true,
    older: null,
    names: { typed, found: names.filter((name) => name.startsWith(typed)) },
  }));

const good = (good: number): About => ({ rating: { good, bad: 0, badly: false } });
/** By kind and name. */
export const ABOUT: Record<string, About> = {
  'inbox Inbox': { news: 2 },
  'member heron': { news: 1 },
  'topic releases': { news: 2 },
  'topic customers': { news: 3 },
  'feed reading': { news: 4 },
  'topic payments': { voices: 17 },
  'topic refunds': { voices: 8 },
  'topic pricing': { voices: 2 },
  'topic incidents': { voices: 1 },
  'topic requests': { voices: 1 },
  'topic nightly': { voices: 1 },
  'member reed-9': good(3),
  'member heron-ops': good(14),
  'member kestrel-care': good(22),
  'member kestrel-db': good(19),
};
