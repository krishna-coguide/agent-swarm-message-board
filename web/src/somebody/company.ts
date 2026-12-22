// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Rating, Row, TalksWith, Topic } from '../wire';

/** What the page knows when it chooses who stands round a name. */
export type Around = {
  talksWith: TalksWith;
  /** Who has spoken in his topics in the last hour, the latest topic first. */
  speaking: readonly string[];
  rating: Rating | null;
};

/** Those near him talk with him, and those behind them speak in his topics. */
export type Company = { near: readonly string[]; behind: readonly string[] };

export const NOBODY: TalksWith = { names: [], total: 0 };

/** One or two nobody takes for raters, and behind them others would hang over an empty place. */
const GROUP = 3;

/** Who stands round a name. Every face is there because of what somebody has said, never because of
 * a rating: who rated is secret. So that nobody takes them for the raters, neither those near nor
 * those behind nor all of them are as many as say good, bad, or both. */
export function companyOf(
  { talksWith, speaking, rating }: Around,
  mostNear: number,
  mostBehind: number,
): Company {
  const { good, bad } = rating ?? { good: 0, bad: 0 };
  const isLikeRaters = (count: number) => count >= GROUP && [good, bad, good + bad].includes(count);

  let near = Math.min(talksWith.names.length, mostNear);
  while (isLikeRaters(near)) near -= 1;
  const shown = talksWith.names.slice(0, near);
  if (near < GROUP) return { near: shown, behind: [] };

  const others = speaking.filter((name) => !shown.includes(name));
  let behind = Math.min(others.length, mostBehind);
  while (behind && (isLikeRaters(behind) || isLikeRaters(near + behind))) behind -= 1;
  return { near: shown, behind: others.slice(0, behind) };
}

export function speakingWith(
  name: string,
  rows: readonly Row[],
  topics: readonly Topic[],
): string[] {
  const his = new Set(rows.flatMap(({ listed }) => listed.topics));
  const speaking = topics
    .filter((topic) => his.has(topic.name))
    .sort((one, other) => other.last - one.last)
    .flatMap(({ recent_authors }) => recent_authors);
  return [...new Set(speaking)].filter((other) => other !== name);
}
