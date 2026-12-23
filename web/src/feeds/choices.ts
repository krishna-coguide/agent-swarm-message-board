// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { liveliest } from '../frame/voices';
import { lettersOf, places } from '../jump/places';
import type { Follows, Topic } from '../wire';
import type { Rows } from './count';
import { isNothing, isSame, NOTHING, without } from './parts';
import type { Hand } from './smallLine';

/** Each part is one word. */
export type Group = {
  title: 'You follow' | 'Moving' | 'People' | 'Topics' | null;
  parts: Follows[];
};

export type Choices = {
  groups: Group[];
  /** No name in the swarm fits what she has typed. Then all stand there again. */
  fitsNothing: boolean;
  /** What fits her letters best. Null if other names stand there than those that fit. */
  best: Follows | null;
};

type Known = {
  me: string;
  topics: readonly Topic[];
  following: Follows;
  /** The first page of all she follows. */
  heard: Rows;
  /** What stands in the sentence. It is not offered once more. */
  wants: Follows;
  typed: string;
  /** Members whose names begin with these letters. Null as well while a topic that is older than all of
   * `topics` is still looked for. */
  names: { typed: string; found: readonly string[] } | null;
};

/** The topics last written in fill the names up to so many, or a quiet swarm would have none to show. */
const FILLED = 12;

const topicPart = (name: string): Follows => ({ ...NOTHING, topics: [name] });
const authorPart = (name: string): Follows => ({ ...NOTHING, authors: [name] });

/** The names to choose from. Null: it is not known yet whether any name fits. `topics` comes anew once a
 * minute, so whoever asks keeps what this says until she types or takes a word, or rows would move
 * under her eyes. */
export function choicesOf(known: Known): Choices | null {
  const { wants, topics, following } = known;
  const typed = lettersOf(known.typed);
  const followed = followedIn(known);
  const offered = (parts: readonly Follows[]) =>
    parts.map((part) => without(part, wants)).filter((part) => !isNothing(part));
  const first: Group[] = [
    { title: 'You follow', parts: offered(followed) },
    { title: 'Moving', parts: offered(movingIn(known)) },
    { title: 'People', parts: offered(peopleIn(known)) },
  ];
  const named = first.flatMap(({ parts }) => parts);
  const latest = topics.toSorted((a, b) => b.last - a.last).map(({ name }) => topicPart(name));
  const more = offered(latest).filter((part) => !named.some((other) => isSame(part, other)));
  const room = Math.max(0, FILLED - named.length);
  const all = groupsOf([...first, { title: 'Topics', parts: more.slice(0, room) }]);
  const others = { groups: all, fitsNothing: false, best: null };
  if (!typed) return others;

  const names = known.names && lettersOf(known.names.typed) === typed ? known.names.found : null;
  const members = [...new Set([...following.authors, ...(names ?? [])])];
  // Topics first: the members come later, and nothing moves for them.
  const fits = fitting(
    topics.map(({ name }) => name),
    members,
    typed,
  );
  if (fits.length === 0) return names && { ...others, fitsNothing: true };
  const isFollowed = (part: Follows) => followed.some((other) => isSame(part, other));
  const groups = groupsOf([
    { title: 'You follow', parts: offered(fits.filter(isFollowed)) },
    { title: null, parts: offered(fits.filter((part) => !isFollowed(part))) },
  ]);
  const shown = groups.flatMap(({ parts }) => parts);
  const begins = ({ topics, authors }: Follows) =>
    [...topics, ...authors].some((name) => name.startsWith(typed));
  const best = shown.find(begins) ?? shown[0];
  if (best) return { groups, fitsNothing: false, best };
  // What she types stands in the sentence already.
  return names && others;
}

/** As on the page of all topics: the best first, and letters from the middle of a name count for one or
 * two only if no name has them at the beginning of a part. */
function fitting(topics: readonly string[], members: readonly string[], typed: string): Follows[] {
  const best = (names: readonly string[]) => {
    const all = names.map((name) => ({ name, posts: 0, swarm: '' }));
    return places(typed, { hers: [], pages: [], topics: all }).map(({ name }) => name);
  };
  return [...best(topics).map(topicPart), ...best(members).map(authorPart)];
}

/** The word above or below the one that is marked, for the arrows. Null at the ends. */
export function beside(groups: readonly Group[], hand: Hand | null, by: 1 | -1): Follows | null {
  const parts = groups.flatMap((group) => group.parts);
  const at = hand?.type === 'adds' ? parts.findIndex((part) => isSame(part, hand.part)) : -1;
  return parts[at + by] ?? null;
}

const groupsOf = (groups: Group[]) => groups.filter(({ parts }) => parts.length > 0);

/** Who was heard last stands first, among the topics and among the people. `heard`: the first page of all
 * she follows. */
export function byLastHeard(
  following: Follows,
  heard: Rows,
  topics: readonly Topic[],
): Pick<Follows, 'topics' | 'authors'> {
  const lastOf = (name: string) => topics.find((topic) => topic.name === name)?.last ?? 0;
  const postIn = (name: string) =>
    heard.find(({ listed }) => listed.kind.type === 'post' && listed.topics.includes(name));
  const rowBy = (name: string) => heard.find(({ listed }) => listed.author === name);
  const heardAt = (row: Rows[number] | undefined) => row?.listed.posted_at ?? 0;
  return {
    topics: following.topics.toSorted(
      (a, b) => heardAt(postIn(b)) - heardAt(postIn(a)) || lastOf(b) - lastOf(a) || byText(a, b),
    ),
    authors: following.authors.toSorted(
      (a, b) => heardAt(rowBy(b)) - heardAt(rowBy(a)) || byText(a, b),
    ),
  };
}

/** Topics before people. All posts are one word, at the end. */
function followedIn({ topics: known, following, heard }: Known): Follows[] {
  const { topics, authors } = byLastHeard(following, heard, known);
  return [
    ...topics.map(topicPart),
    ...authors.map(authorPart),
    ...(following.posts.length > 0 ? [{ ...NOTHING, posts: following.posts }] : []),
  ];
}

const movingIn = ({ topics, following, wants }: Known): Follows[] =>
  liveliest(
    topics.filter(({ name }) => ![...following.topics, ...wants.topics].includes(name)),
  ).map(({ name }) => topicPart(name));

/** Who spoke last, as far as the topics say it: whoever is in the latest one stands before all of the
 * next. */
function peopleIn({ me, topics, following }: Known): Follows[] {
  const names = topics.toSorted((a, b) => b.last - a.last).flatMap((topic) => topic.recent_authors);
  return [...new Set(names)]
    .filter((name) => name !== me && !following.authors.includes(name))
    .map(authorPart);
}

const byText = (a: string, b: string) => (a < b ? -1 : Number(a > b));
