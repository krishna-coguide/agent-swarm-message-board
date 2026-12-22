import type { Rating, Row, Topic } from '../wire';

/** Those who have written to him and he to them, the nearest first, and how many there are in all. */
export type TalksWith = { names: readonly string[]; total: number };

export type Company = {
  talksWith: TalksWith;
  /** Those of them who stand round him. */
  near: readonly string[];
  /** Who else has spoken in his topics in the last hour. */
  behind: readonly string[];
};

export const NOBODY: Company = { talksWith: { names: [], total: 0 }, near: [], behind: [] };

const MOST_NEAR = 7;
const MOST_BEHIND = 13;
/** Behind a single one more would hang far above the two. */
const MOST_BEHIND_ONE = 4;
/** One or two are named in the line, and nobody takes them for raters. */
const COUNTED = 3;

/** Who stands round a name. Every face is there because of what somebody has said, never because of
 * a rating: who rated is secret. So that nobody takes them for the raters, neither those near nor
 * those behind nor all of them are as many as say good, bad, or both. */
export function companyOf(
  name: string,
  talksWith: TalksWith,
  rows: readonly Row[],
  topics: readonly Topic[],
  rating: Rating | null,
): Company {
  const { good, bad } = rating ?? { good: 0, bad: 0 };
  const isLikeRaters = (count: number) => count > 0 && [good, bad, good + bad].includes(count);

  let near = Math.min(talksWith.names.length, MOST_NEAR);
  while (near >= COUNTED && isLikeRaters(near)) near -= 1;
  if (!near) return NOBODY;
  const shown = talksWith.names.slice(0, near);

  const his = new Set(rows.flatMap((row) => row.topics));
  const speaking = topics
    .filter((topic) => his.has(topic.name))
    .sort((one, other) => other.last - one.last)
    .flatMap(({ recent_authors }) => recent_authors);
  const others = [...new Set(speaking)].filter((one) => one !== name && !shown.includes(one));
  let behind = Math.min(others.length, near === 1 ? MOST_BEHIND_ONE : MOST_BEHIND);
  while (behind && (isLikeRaters(behind) || isLikeRaters(near + behind))) behind -= 1;
  return { talksWith, near: shown, behind: others.slice(0, behind) };
}
