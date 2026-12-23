// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Follows } from '../wire';
import type { Refused } from './carryOut';
import { type Counted, dayWord } from './count';
import { type Said, saidOf } from './names';
import { countOf, isNothing, NOTHING } from './parts';
import type { Outcome } from './press';
import { textOf } from './sentence';

/** What would happen if she pressed now. */
export type Hand =
  /** `part` is the one word. */
  { type: 'adds' | 'takesOut'; part: Follows } | { type: 'ends'; name: string };

/** What she has done to the sentence last. */
export type Done = { type: 'added' | 'takenOut'; part: Follows };

/** What she pressed, by the word on the button. */
export type Pressed = { type: 'keeps' | 'ends' | 'bringsBack'; name: string };

/** Everything that the small line below the sentence depends on. */
export type Moment = {
  /** Null until the feed is kept, also when she has typed a name. */
  name: string | null;
  hand: Hand | null;
  /** The words that stand in it. */
  wants: Follows;
  /** Null until the answer is there. With a hand on a word: with it, and without it. */
  counted: Counted | null;
  /** While she chooses. */
  choosing: { fitsNothing: boolean; lacksNames: boolean } | null;
  /** While the caret is in the name. */
  naming: Said | null;
  /** What stood in the feed and does not stand in the sentence. Of a new one: in what she follows. */
  takenOut: Follows;
  /** The sentence of a feed with a name says something else than the feed. */
  isChanged: boolean;
  /** Of the sentence. More than fit only if some came in from elsewhere. */
  parts: { count: number; most: number };
  /** It has no answer yet. */
  running: Pressed | null;
  isOffline: boolean;
  /** What the last press has led to, until she does the next thing. */
  last: { pressed: Pressed; outcome: Outcome | Refused } | null;
  /** How many feeds with a name there are, if a new one has no room. */
  full: number | null;
  /** How many there can be, Following among them. */
  places: number;
};

export type Bit = {
  text: string;
  tone: 'strong' | 'plain' | 'quiet';
  /** It is a button that puts these into the sentence again. */
  back?: Follows;
  /** Left out where there is little room. */
  isSpare?: true;
  /** On a phone it has a row of its own. */
  isApart?: true;
  /** Out of sight while she points at a word, which needs its rows. */
  givesWay?: true;
};

/** A sentence goes to the next row as a whole, if it has room there. */
export type Small = {
  said: Bit[][];
  /** Which of these counts. It has its place before it says anything, and as much of it as it can need. */
  count?: number;
  below: Bit[] | null;
  /** The first sentence has one row to itself, and says this if that is too narrow. The others have the
   * second one, and whichever has no room there is left out. */
  short?: Bit[];
};

const strong = (text: string): Bit => ({ text, tone: 'strong' });
const plain = (text: string): Bit => ({ text, tone: 'plain' });
const quiet = (text: string): Bit => ({ text, tone: 'quiet' });
const only = (...said: Bit[]): Small => ({ said: said.map((bit) => [bit]), below: null });

const STAY = quiet('The posts stay.');

export function smallLineOf(moment: Moment, now: number): Small {
  const { name, hand, counted, choosing, naming, takenOut, isChanged, parts, full } = moment;
  if (moment.running && moment.isOffline) return only(strong(waiting(moment.running)));
  if (hand?.type === 'ends')
    return only(
      strong(`${hand.name} ends.`),
      STAY,
      quiet('An agent of yours stops waiting for it.'),
    );
  const led = moment.last && ledTo(moment.last, moment);
  if (led) return led;
  if (naming) return only(...(naming.problem ? [strong(naming.problem)] : []), quiet(naming.rest));
  if (choosing?.lacksNames && moment.isOffline && !hand)
    return only(strong('The names come as soon as the connection is back.'));
  if (choosing?.fitsNothing && !hand) return only(strong('No topic or member has that name.'));
  if (full !== null) return noRoom(full, moment);
  const room = parts.most - parts.count;
  if (room < 0) return tooMany(name, parts);

  const below: Bit[] | null = isChanged
    ? [{ ...quiet('If an agent works under your name, this feed wakes it too.'), givesWay: true }]
    : null;
  if (hand) return { said: counted ? [compared(counted, hand, now)] : [], below };
  const isNew = name === null;
  // A new one has two rows whatever it says.
  const isAwaited = !isNew && !isNothing(moment.wants);
  const said = counted ? [howMany(counted, now)] : isAwaited ? [[]] : [];
  const isOut = !isNothing(takenOut);
  if (isNew && !choosing && counted && counted.counts[0] !== 0)
    said.push([{ ...quiet('These would have come.'), ...(!isOut && { isApart: true }) }]);
  const count = isAwaited ? { count: Number(isOut) } : {};
  if (!isOut) return { said, ...count, below };
  const { names, short } = missing(takenOut, room, isNew);
  return { said: [names ?? short, ...said], ...count, below, ...(isNew && { short }) };
}

/** The same without her hand on a word. */
export const atRest = (moment: Moment): Moment => ({ ...moment, hand: null, counted: null });

/** Those that need most of all that can stand above her feeds while she makes room. Where there is room for
 * each, none of the feeds moves for it. Which name needs most only the browser knows, so all of them are
 * there. */
export function longestOf(moment: Moment, names: readonly string[]): Moment[] {
  const none = { hand: null, choosing: null, naming: null, running: null, last: null, full: null };
  const free = { ...moment, ...none };
  return [
    { ...free, full: names.length },
    ...names.flatMap((name): Moment[] => [
      { ...free, hand: { type: 'ends', name } },
      {
        ...free,
        last: { pressed: { type: 'ends', name }, outcome: { type: 'ended', brings: NOTHING } },
      },
    ]),
  ];
}

export const spokenLine = ({ said, below }: Small): string =>
  [...said, ...(below ? [below] : [])]
    .filter((bits) => bits.length > 0)
    .map((bits) => bits.map(({ text }) => text).join(''))
    .join(' ');

/** Only for a screen reader, ahead of the line: the word it is about. One that she could add is read out
 * where it stands. */
export function aheadOf(hand: Hand | null, done: Done | null): string {
  if (hand?.type === 'takesOut') return `${named(hand.part)}. Backspace takes it out.`;
  if (hand || !done) return '';
  return `${named(done.part)} ${done.type === 'added' ? 'added' : 'taken out'}.`;
}

const named = (part: Follows) =>
  wordsOf(part)
    .map(({ text }) => text)
    .join(' and ');

function waiting({ type, name }: Pressed): string {
  switch (type) {
    case 'keeps':
      return `${name} is kept as soon as the connection is back.`;
    case 'ends':
      return `${name} ends as soon as the connection is back.`;
    case 'bringsBack':
      return `${name} comes back with the connection.`;
  }
}

/** Null: the page shows it, and the line has nothing to add. */
function ledTo({ pressed, outcome }: NonNullable<Moment['last']>, moment: Moment): Small | null {
  const { type, name } = pressed;
  switch (outcome.type) {
    case 'done':
      return outcome.isBack || type === 'bringsBack'
        ? only(strong(`${name} is back, from now on.`))
        : null;
    case 'ended':
      return {
        ...only(strong(`${name} has ended.`), STAY),
        below:
          moment.full !== null && moment.parts.count > 0
            ? [quiet('End one more, and this one has its place.')]
            : null,
      };
    case 'taken': {
      const { problem, rest } = saidOf(name, false, new Map([[name, outcome.follows]]));
      return only(strong(problem ?? ''), quiet(rest));
    }
    case 'full':
      return noRoom(outcome.named, moment);
    case 'other':
      return only(strong(`${name} has changed meanwhile.`), quiet('This is what it is now.'));
    case 'over':
      return null;
    case 'refused':
      return only(strong(stayed(pressed, outcome.press.type === 'change')));
  }
}

function stayed({ type, name }: Pressed, isChange: boolean): string {
  switch (type) {
    case 'keeps':
      return `${name} could not be ${isChange ? 'changed' : 'kept'}.`;
    case 'ends':
      return `${name} is still there.`;
    case 'bringsBack':
      return `${name} could not be brought back.`;
  }
}

/** With a name there can be one less than all, because Following needs a place too. A terminal can take that
 * one as well. */
function noRoom(named: number, { parts, places }: Moment): Small {
  const isEvery = named >= places;
  const wayOn = isEvery
    ? parts.count > 0
      ? 'End two, and this one has its place.'
      : 'End one, and there is room to follow.'
    : 'End one, and this one has its place.';
  return {
    said: [[strong(`You have ${named} feeds with a name, and there is no room for more.`)]],
    below: [quiet(wayOn)],
  };
}

const tooMany = (name: string | null, { count, most }: Moment['parts']): Small => ({
  said: [
    [strong(`${name} has grown meanwhile.`)],
    [strong(`With yours that's ${count}, and ${most} fit.`)],
  ],
  below: [quiet(`Take ${count - most === 1 ? 'one' : count - most} out, and you can keep it.`)],
});

function howMany(counted: Counted, now: number): Bit[] {
  const { counts, today } = counted;
  const [count = 0] = counts;
  const first = plain(`${count || 'Nothing'} ${when(counted, now)}`);
  if (!today) return [plain(`${first.text}.`)];
  const all = count === 1 ? 'today' : count === 2 ? 'both today' : 'all of them today';
  const ofThem = today === count ? all : `${today} of them today`;
  return [first, { ...plain(`, ${ofThem}`), isSpare: true }, plain('.')];
}

function compared(counted: Counted, hand: Exclude<Hand, { type: 'ends' }>, now: number): Bit[] {
  const [withIt = 0, without = 0] = counted.counts;
  const adds = hand.type === 'adds';
  const [first, other] = adds ? [withIt, without] : [without, withIt];
  const [word] = wordsOf(hand.part);
  return [
    plain(`${first || 'Nothing'} ${when(counted, now)} ${adds ? 'with' : 'without'} ${word?.text}`),
    quiet(`, ${other || 'nothing'} ${adds ? 'without' : 'with'}.`),
  ];
}

const when = ({ since }: Counted, now: number) =>
  since === null ? 'in the last 7 days' : `since ${dayWord(since, now)}`;

/** The longest it can say of how many there are, if an answer has room for `most`. Which of them is the
 * widest only the browser knows. */
export const longestCounts = (most: number): Bit[][] =>
  [
    { counts: [0], today: null },
    { counts: [most], today: most - 1 },
    { counts: [most], today: most },
  ].map((one) => howMany({ ...one, since: null }, 0));

/** What is out of a feed with a name comes no longer. Out of a new one it is only not in there: she follows
 * it still. No button for what has no room any more. `names` is null where there are too many, or where a
 * number would be untrue: with three more posts in the sentence she does not follow only these two. */
function missing(
  takenOut: Follows,
  room: number,
  isNew: boolean,
): { names: Bit[] | null; short: Bit[] } {
  const button = (text: string, back: Follows): Bit =>
    countOf(back) > room ? strong(text) : { ...strong(text), back };
  const words = wordsOf(takenOut);
  const count = countOf(takenOut) + Number(takenOut.everything);
  const isPosts = takenOut.posts.length === count;
  const what = !isPosts || !isNew ? count : count === 1 ? 'One post' : `${count} posts`;
  const still = isNew ? ` You still follow ${count === 1 ? 'it' : 'them'}.` : '';
  const short = [button(`${what} taken out`, takenOut), quiet(`.${still}`)];
  if (words.length > 2 || (isNew && takenOut.posts.length > 0)) return { names: null, short };
  const names = [
    quiet(isNew ? 'You still follow ' : 'No longer '),
    ...words.flatMap(({ text, part }, at) => [
      ...(at > 0 ? [quiet(' and ')] : []),
      button(text, part),
    ]),
    quiet('.'),
  ];
  return { names, short };
}

/** Each as it stands in the sentence. */
function wordsOf({
  topics,
  authors,
  posts,
  everything,
}: Follows): { text: string; part: Follows }[] {
  return [
    ...(everything ? [{ text: 'everything', part: { ...NOTHING, everything } }] : []),
    ...topics.map((name) => ({ text: name, part: { ...NOTHING, topics: [name] } })),
    ...authors.map((name) => ({ text: name, part: { ...NOTHING, authors: [name] } })),
    ...(posts.length > 0
      ? [{ text: textOf({ type: 'posts', count: posts.length }), part: { ...NOTHING, posts } }]
      : []),
  ];
}
