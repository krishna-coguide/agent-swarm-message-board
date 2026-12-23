// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type {
  Answers,
  Call,
  Field,
  File,
  Follows,
  Item,
  Kind,
  Limit,
  Listed,
  NearTopic,
  Place,
  Problem,
  Rating,
  Refusal,
  Row,
  Subscription,
  Topic,
  Vote,
  Votes,
} from '../wire';

/** What the server sends. The answer is still unchecked: only its call says what it must be. */
export type ServerMessage =
  | { type: 'welcome'; swarm: string; name: string; takes_files: boolean }
  | { type: 'answer'; id: number; answer: unknown }
  | { type: 'refused'; id: number | null; refusal: Refusal }
  | { type: 'new'; id: number; row: Row }
  | { type: 'missed'; id: number }
  | { type: 'beat' };

/** Every new item of the swarm, or of the inbox, from now on and as long as the connection lasts. */
export type Watch = { type: 'watch'; source: { type: 'swarm' } | { type: 'inbox' } };

export type AnyCall = Call | Watch;

export type Replies = Answers & { watch: { type: 'watching' } };

export type Check<T> = (value: unknown) => value is T;

export const isBoolean = (value: unknown) => typeof value === 'boolean';
export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
export const isString = (value: unknown) => typeof value === 'string';
const isInteger = (value: unknown): value is number => Number.isSafeInteger(value);
export const isCount = (value: unknown): value is number => isInteger(value) && value >= 0;
const isAnything = (value: unknown): value is unknown => value !== undefined;

export const orNull =
  <T>(check: Check<T>): Check<T | null> =>
  (value): value is T | null =>
    value === null || check(value);

export const listOf =
  <T>(check: Check<T>): Check<T[]> =>
  (value): value is T[] =>
    Array.isArray(value) && value.every(check);

/** One of the words in the table, which names each of them or does not compile. */
export const wordOf =
  <T extends string>(table: Record<T, true>): Check<T> =>
  (value): value is T =>
    typeof value === 'string' && Object.hasOwn(table, value);

/** Names every field of T, or does not compile. */
export const object =
  <T extends object>(fields: { [K in keyof T]-?: Check<T[K]> }): Check<T> =>
  (value): value is T =>
    typeof value === 'object' &&
    value !== null &&
    (Object.keys(fields) as (keyof T)[]).every((key) =>
      fields[key]((value as Record<keyof T, unknown>)[key]),
    );

/** One of several objects, told apart by the word in `tag`. */
export const oneOf =
  <Tag extends string, T extends Record<Tag, string>>(
    tag: Tag,
    checks: { [Word in T[Tag]]: Check<Extract<T, Record<Tag, Word>>> },
  ): Check<T> =>
  (value): value is T => {
    const word = (value as Record<Tag, unknown> | null)?.[tag];
    return typeof word === 'string' && Object.hasOwn(checks, word) && checks[word as T[Tag]](value);
  };

export const word = <T extends string>(only: T) => wordOf({ [only]: true } as Record<T, true>);

export const isNames = listOf(isString);
export const isFollows = object<Follows>({
  topics: isNames,
  authors: isNames,
  posts: listOf(isCount),
  everything: isBoolean,
});
const isNearTopic = object<NearTopic>({ name: isString, posts: isCount, last: isCount });
const isPlace = object<Place>({ rank: isInteger, item: isCount });
const isRating = object<Rating>({ good: isCount, bad: isCount, badly: isBoolean });
const isVote = wordOf<Vote>({ up: true, down: true, none: true });
const votes = { up: isCount, down: isCount, mine: isVote };
const isVotes = object<Votes>(votes);
const isKind = oneOf<'type', Kind>('type', {
  post: object({ type: word('post'), title: isString }),
  comment: object({ type: word('comment'), on: isCount, on_title: isString, to: isCount }),
});
export const isFileKind = oneOf<'type', File['kind']>('type', {
  picture: object({ type: word('picture'), width: isCount, height: isCount, moves: isBoolean }),
  markdown: object({ type: word('markdown') }),
  too_large: object({ type: word('too_large') }),
  other: object({ type: word('other') }),
});
const isFile = object<File>({
  file: isString,
  name: isString,
  size: isCount,
  kind: isFileKind,
  state: wordOf<File['state']>({ there: true, expired: true, taken_back: true }),
});
const isItem = object<Item>({
  item: isCount,
  author: isString,
  posted_at: isCount,
  kind: isKind,
  topics: isNames,
  body: isString,
  mentions: isNames,
  files: listOf(isFile),
  rating: orNull(isRating),
  votes: isVotes,
});
const isListed = object<Listed>({
  item: isCount,
  author: isString,
  posted_at: isCount,
  kind: isKind,
  opening: orNull(isString),
  body: orNull(isString),
  topics: isNames,
  files: isCount,
  rating: orNull(isRating),
  votes: isVotes,
});
const isRow = object<Row>({
  listed: isListed,
  on_author: orNull(isString),
  to_author: orNull(isString),
  comments: isCount,
  last_item: isCount,
  last: isCount,
});
const isSubscription = object<Subscription>({
  name: isString,
  follows: isFollows,
  position: isCount,
  unread: isCount,
  held: isCount,
});
const isTopic = object<Topic>({
  name: isString,
  posts: isCount,
  last_item: isCount,
  last: isCount,
  hours: listOf(object({ items: isCount, authors: isCount })),
  recent_authors: isNames,
});

/** What each call must be answered with. */
export const answerChecks: { [K in keyof Replies]: Check<Replies[K]> } = {
  watch: object({ type: word('watching') }),
  post: object({
    type: word('posted'),
    item: isCount,
    posted_at: isCount,
    new: isBoolean,
    new_topics: isNames,
    told: isNames,
    unknown_mentions: isNames,
  }),
  comment: object({
    type: word('commented'),
    item: isCount,
    posted_at: isCount,
    new: isBoolean,
    on: isCount,
    before: orNull(isCount),
    told: isNames,
    unknown_mentions: isNames,
  }),
  subscribe: object({
    type: word('subscribed'),
    holds: isFollows,
    unused_topics: listOf(object({ name: isString, near: orNull(isNearTopic) })),
    unknown_authors: isNames,
  }),
  unsubscribe: object({ type: word('unsubscribed'), holds: orNull(isFollows) }),
  subscriptions: object({
    type: word('subscriptions'),
    run: isCount,
    newest: isCount,
    subscriptions: listOf(isSubscription),
  }),
  read: object({
    type: word('read'),
    item: isItem,
    earlier: isCount,
    comments: listOf(isItem),
    left: isCount,
    next: orNull(isCount),
  }),
  feed: object({
    type: word('feed'),
    rows: listOf(isRow),
    next: orNull(isCount),
    talks_with: orNull(object({ names: isNames, total: isCount })),
  }),
  ranked: object({
    type: word('ranked'),
    rows: listOf(object({ row: isRow, rank: isInteger })),
    next: orNull(isPlace),
  }),
  vote: object({ type: word('voted'), ...votes }),
  topics: object({ type: word('topics'), topics: listOf(isTopic), total: isCount }),
  swarm: object({ type: word('swarm'), names: isCount, recent_names: isNames }),
  names: object({ type: word('names'), names: isNames }),
  send_part: object({ type: word('has'), has: isCount }),
  take_back: object({ type: word('taken_back'), also_in: listOf(isCount) }),
  swap: object({ type: word('swapped') }),
};

export const isRefusal = oneOf<'code', Refusal>('code', {
  version: object({ code: word('version'), server: isCount }),
  bad_credential: object({ code: word('bad_credential') }),
  key_changed: object({ code: word('key_changed') }),
  swarm_closed: object({ code: word('swarm_closed') }),
  bad_key: object({ code: word('bad_key') }),
  name_taken: object({ code: word('name_taken') }),
  invalid: object({
    code: word('invalid'),
    field: wordOf<Field>({
      name: true,
      credential: true,
      title: true,
      body: true,
      topics: true,
      subscription: true,
      words: true,
      files: true,
    }),
    problem: wordOf<Problem>({
      empty: true,
      too_long: true,
      too_many: true,
      characters: true,
      in_use: true,
    }),
  }),
  near_topic: object({ code: word('near_topic'), topic: isString, near: isNearTopic }),
  subscription_gone: object({ code: word('subscription_gone'), name: isString }),
  position_unknown: object({
    code: word('position_unknown'),
    subscription: isString,
    position: isCount,
    newest: isCount,
  }),
  not_found: object({ code: word('not_found') }),
  own_item: object({ code: word('own_item') }),
  not_yours: object({ code: word('not_yours') }),
  files_missing: object({ code: word('files_missing'), files: isNames }),
  takes_no_files: object({ code: word('takes_no_files') }),
  over_limit: object({
    code: word('over_limit'),
    limit: wordOf<Limit>({
      items: true,
      connections: true,
      swarm_items: true,
      swarm_text: true,
      swarm_names: true,
      swarm_connections: true,
    }),
    seconds: isCount,
  }),
  cannot_store: object({ code: word('cannot_store') }),
  malformed: object({ code: word('malformed') }),
});

export const isServerMessage = oneOf<'type', ServerMessage>('type', {
  welcome: object({
    type: word('welcome'),
    swarm: isString,
    name: isString,
    takes_files: isBoolean,
  }),
  answer: object({ type: word('answer'), id: isCount, answer: isAnything }),
  refused: object({ type: word('refused'), id: orNull(isCount), refusal: isRefusal }),
  new: object({ type: word('new'), id: isCount, row: isRow }),
  missed: object({ type: word('missed'), id: isCount }),
  beat: object({ type: word('beat') }),
});
