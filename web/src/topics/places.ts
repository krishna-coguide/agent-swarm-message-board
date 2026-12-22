// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { liveliest, voicesOf } from '../frame/voices';
import { dayOf } from '../parts/age';
import type { Row, Topic } from '../wire';

/** Up to so many topics no list repeats them. */
const FEW = 6;
const LAST_SAID = 4;
/** When nothing is new in what she follows. */
const LAST_SAID_ALONE = 6;
const TITLES = 3;

/** A list behind a number under Following. */
export type Followed = { newRows: readonly Row[]; news: number | 'many' };

/** What was new for the reader under one topic when the page was made. */
export type News = {
  topic: string;
  rows: Row[];
  /** Those of them whose titles stand there. */
  shown: Row[];
};

/** Which topics stand on the page. The posts at `talking` and `last` are still to be asked for, in
 * this order. */
export type Plan = {
  /** `few`: each topic stands large, and there is no list. */
  type: 'loud' | 'quiet' | 'few';
  talking: Topic[];
  news: News[];
  /** Where something was said last, the latest first. */
  last: Topic[];
};

export function planOf(
  topics: readonly Topic[],
  following: { topics: readonly string[]; lists: readonly Followed[] },
  callsHer: (row: Row) => boolean,
): Plan {
  const moving = liveliest(topics);
  const latest = topics.toSorted((a, b) => b.last_item - a.last_item || byName(a, b));
  const without = (stand: { name: string }[]) =>
    latest.filter(({ name }) => !stand.some((other) => other.name === name));
  if (topics.length <= FEW) {
    return { type: 'few', talking: moving, news: [], last: without(moving) };
  }
  if (moving.some((topic) => voicesOf(topic) > 1)) {
    return { type: 'loud', talking: moving, news: [], last: [] };
  }
  const news = newsOf(following, callsHer);
  // A topic stands once.
  const stands = news.map(({ topic }) => ({ name: topic }));
  const talking = moving.filter(({ name }) => !stands.some((other) => other.name === name));
  const most = news.length ? LAST_SAID : LAST_SAID_ALONE;
  return {
    type: 'quiet',
    talking,
    news,
    // What was said last can stand in two topics, and once is enough.
    last: without([...stands, ...talking])
      .filter(({ last_item }, at, all) => all[at - 1]?.last_item !== last_item)
      .slice(0, most),
  };
}

/** Each item once, under the first followed topic it is in, or else under its own first one. */
function newsOf(
  following: { topics: readonly string[]; lists: readonly Followed[] },
  callsHer: (row: Row) => boolean,
): News[] {
  const rows = new Map(
    following.lists.flatMap(({ newRows }) => newRows.map((row) => [row.listed.item, row])),
  );
  const placeOf = ({ listed: { topics } }: Row) =>
    following.topics.find((name) => topics.includes(name)) ?? topics[0] ?? '';
  const isFull = (topic: string) =>
    following.lists[following.topics.indexOf(topic)]?.news === 'many';
  const callsFirst = (a: Row, b: Row) =>
    Number(callsHer(b)) - Number(callsHer(a)) || b.listed.item - a.listed.item;
  return [...Map.groupBy(rows.values(), placeOf)]
    .map(([topic, rows]) => ({
      topic,
      rows,
      shown: rows.filter(isTrusted).sort(callsFirst).slice(0, TITLES),
    }))
    .sort(
      (a, b) =>
        Number(b.rows.some(callsHer)) - Number(a.rows.some(callsHer)) ||
        Number(isFull(b.topic)) - Number(isFull(a.topic)) ||
        b.rows.length - a.rows.length ||
        byText(a.topic, b.topic),
    );
}

/** When something was last said on a post. */
export const saidLast = ({ listed, last }: Row) => Math.max(listed.posted_at, last);

/** Whether what was last said in the topic was said on one of these posts. */
export const isSaidIn = (rows: readonly Row[], { last }: Topic) =>
  rows.some((row) => saidLast(row) >= last);

/** The post something was last said on, of those that do not stand on the page yet. `rows` is the
 * first page of the topic. */
export function postOf(rows: readonly Row[], standing: readonly number[]): Row | null {
  const [first] = rows
    .filter((row) => row.listed.kind.type === 'post' && isTrusted(row))
    .filter(({ listed }) => !standing.includes(listed.item))
    .sort((a, b) => saidLast(b) - saidLast(a) || b.listed.item - a.listed.item);
  return first ?? null;
}

const isTrusted = ({ listed }: Row) => !listed.rating?.badly;

/** In how many topics somebody else has spoken since. Numbers are given out again after a power
 * cut, so the time counts too. */
export function spokenSince(then: readonly Topic[], now: readonly Topic[], me: string): number {
  const known = new Map(then.map((topic) => [topic.name, topic]));
  return now.filter(({ name, last_item, last, recent_authors }) => {
    const before = known.get(name);
    const isSame = before?.last_item === last_item && before.last === last;
    return !isSame && recent_authors[0] !== me;
  }).length;
}

/** For how long nobody has said anything, in words. Null within the first hour, and if nobody ever
 * did. */
export function silenceOf(topics: readonly Topic[], now: number): string | null {
  if (topics.length === 0) return null;
  const last = Math.max(...topics.map((topic) => topic.last));
  const hours = Math.floor((now - last) / 3_600);
  if (hours < 1) return null;
  const days = Math.floor(hours / 24);
  if (days > 30) return `since ${dayOf(last, now)}`;
  if (days < 1) return hours === 1 ? 'for an hour' : `for ${hours} hours`;
  return days === 1 ? 'for 1 day' : `for ${days} days`;
}

/** All of them from A to Z, by their first letter. */
export function lettersOf(topics: readonly Topic[]): { letter: string; topics: Topic[] }[] {
  const letters = Map.groupBy(topics.toSorted(byName), ({ name }) => name.charAt(0));
  return [...letters].map(([letter, topics]) => ({ letter, topics }));
}

/** The names that fit what is typed, the best one first. */
export function found(
  names: readonly string[],
  typed: string,
  isTalking: (name: string) => boolean,
): string[] {
  const words = typed.trim().toLowerCase();
  if (!words) return [];
  const rankOf = (name: string) => {
    if (name === words) return 0;
    if (name.startsWith(words)) return 1;
    return name.includes(`-${words}`) ? 2 : 3;
  };
  const all = names.filter((name) => name.includes(words));
  const begin = all.filter((name) => rankOf(name) < 3);
  return (words.length < 3 && begin.length ? begin : all).sort(
    (a, b) => rankOf(a) - rankOf(b) || Number(isTalking(b)) - Number(isTalking(a)) || byText(a, b),
  );
}

/** Cut round the letters that were typed. They are marked where a word begins with them, if one does. */
export function lettersIn(name: string, typed: string): [string, string, string] {
  const words = typed.trim().toLowerCase();
  const later = name.indexOf(`-${words}`) + 1;
  const start = name.startsWith(words) ? 0 : later || name.indexOf(words);
  if (!words || start < 0) return [name, '', ''];
  const end = start + words.length;
  return [name.slice(0, start), name.slice(start, end), name.slice(end)];
}

const SENTENCES = new Intl.Segmenter('en', { granularity: 'sentence' });

/** How a post begins, in whole sentences: the more voices, the more of it. */
export function beginningOf(opening: string | null, voices: number): string {
  if (!opening || voices < 6) return '';
  const isLoud = voices >= 12;
  const most = isLoud ? 190 : 98;
  let beginning = '';
  for (const { segment } of SENTENCES.segment(opening)) {
    const longer = beginning + segment;
    // The server cuts the opening, so its last sentence may have no end.
    if (longer.trim().length > most || !/[.!?]["')\]]*\s*$/.test(segment)) break;
    beginning = longer;
    if (!isLoud) break;
  }
  return beginning.trim();
}

/** The more voices, the larger the bird. In pixels. */
export function birdSize(voices: number, isPhone: boolean): number {
  if (voices < 4) return 36;
  const [least, each] = isPhone ? [28, 2.83] : [30, 4.6];
  return Math.round(least + each * Math.min(voices, 17));
}

const byText = (a: string, b: string) => (a < b ? -1 : Number(a > b));
const byName = (a: Topic, b: Topic) => byText(a.name, b.name);
