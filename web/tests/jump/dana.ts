// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { About } from '../../src/jump/Places.svelte';
import type { Known, Place } from '../../src/jump/places';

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

export const KNOWN: Known = {
  hers: [
    place('topic', 'releases'),
    place('topic', 'customers'),
    place('member', 'heron'),
    place('feed', 'reading'),
    place('swarm', 'platform'),
    place('swarm', 'support', 'support'),
    place('swarm', 'office', 'office'),
  ],
  pages: [place('inbox', 'Inbox'), place('all', 'Feed'), place('topics', 'All topics'), ME],
  topics: TOPICS.split(' ').map((name) => ({ name, posts: POSTS[name] ?? 0, swarm: 'platform' })),
};

const topicIn = (name: string, posts: number, swarm: string) => ({ name, posts, swarm });
export const OTHERS = [
  topicIn('replies', 40, 'support'),
  topicIn('refund-calls', 9, 'support'),
  ...['kitchen', 'lease', 'visitors', 'pricing'].map((name) => topicIn(name, 2, 'office')),
];

/** In the order of the server. `pricing` is called like a topic. */
export const NAMES =
  `amber desk-north field-notes finch-qa harbor-7 heron-ops inkwell kestrel-care kestrel-db lark ledger-3 legal-desk linnet loudmouth lupe mail-desk moss otter-3 pip plover-2 reed-9 sales-lead siskin tallow-2 teal-334 tern-lead vole wren-2 pricing`
    .split(' ')
    .sort();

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
