// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { LIMITS } from '../board/contract';
import type { Call, Follows } from '../wire';
import { UNNAMED } from './names';
import { countOf, firstOf, isNothing, isSame, plus, shared, without } from './parts';

/** What she wants of a feed with a name. `saw` is what the page last had of it. */
export type Press =
  /** `Keep` under a new name. `isBack`: `Bring it back`. */
  | { type: 'make'; name: string; wants: Follows; isBack?: true }
  /** `isBack`: it had ended under her hand, and this press has brought it back. */
  | { type: 'change'; name: string; saw: Follows; wants: Follows; isBack?: true }
  | { type: 'end'; name: string; saw: Follows };

export type Step = Extract<Call, { type: 'subscribe' | 'unsubscribe' }>;

export type Outcome =
  | { type: 'done'; follows: Follows; isBack: boolean }
  /** Somebody has made one with this name, and it is not hers. */
  | { type: 'taken'; follows: Follows }
  /** `named`: how many feeds with a name there are. */
  | { type: 'full'; named: number }
  /** `brings`: what `Bring it back` makes it of. */
  | { type: 'ended'; brings: Follows }
  /** It has become another one meanwhile, or nothing would be left of it. */
  | { type: 'other'; follows: Follows }
  /** Too many parts, with those that have come in meanwhile. `whole` is all of them. */
  | { type: 'over'; follows: Follows; whole: Follows };

/** `then` is the press to go on with after the answer. */
export type Next = { type: 'step'; call: Step; then: Press } | Outcome;

/** By name, as the server has just said it. */
export type Feeds = ReadonlyMap<string, Follows>;

export type Limits = Pick<typeof LIMITS, 'agent_max_subscriptions' | 'subscription_max_parts'>;

/** Asked again after each answer, and from the start after a lost connection: an old call sent once
 * more would make a feed anew that has ended since. */
export function next(feeds: Feeds, press: Press, limits: Limits): Next {
  const there = feeds.get(press.name);
  switch (press.type) {
    case 'make':
      return there ? found(there, press.wants) : make(feeds, press, limits);
    case 'change':
      return there ? change(there, press, limits) : { type: 'ended', brings: press.wants };
    case 'end':
      return there
        ? {
            type: 'step',
            call: { type: 'unsubscribe', name: press.name, remove: { type: 'whole' } },
            then: { ...press, saw: there },
          }
        : { type: 'ended', brings: press.saw };
  }
}

const found = (there: Follows, wants: Follows): Outcome =>
  isSame(there, wants)
    ? { type: 'done', follows: there, isBack: false }
    : { type: 'taken', follows: there };

function make(feeds: Feeds, press: Extract<Press, { type: 'make' }>, limits: Limits): Next {
  const named = [...feeds.keys()].filter((name) => !UNNAMED.includes(name)).length;
  // One place stays free, or she could follow nothing any more. One that comes back had its place before.
  const isFree = press.isBack && !feeds.has('following');
  if (named >= limits.agent_max_subscriptions - (isFree ? 0 : 1)) return { type: 'full', named };
  return {
    type: 'step',
    call: { type: 'subscribe', name: press.name, add: press.wants },
    then: press,
  };
}

function change(there: Follows, press: Extract<Press, { type: 'change' }>, limits: Limits): Next {
  const { name, saw, wants } = press;
  const isBack = press.isBack ?? false;
  if (isSame(there, wants)) return { type: 'done', follows: there, isBack };

  const hers = without(wants, saw);
  if (!isNothing(shared(saw, wants)) && isNothing(shared(there, saw))) {
    if (!isNothing(without(there, hers))) return { type: 'other', follows: there };
    // It ended just before her words came in, and they alone have made it anew. The rest comes back
    // too. Taking them out again could end one that somebody else has made.
    return {
      type: 'step',
      call: { type: 'subscribe', name, add: without(wants, there) },
      then: { ...press, saw: there, isBack: true },
    };
  }

  const out = shared(there, without(saw, wants));
  const add = without(hers, there);
  const whole = plus(without(there, out), add);
  if (isNothing(whole)) return { type: 'other', follows: there };
  if (countOf(whole) > limits.subscription_max_parts)
    return { type: 'over', follows: there, whole };
  if (isSame(there, whole)) return { type: 'done', follows: there, isBack };

  const then: Press = { ...press, saw: there, wants: whole };
  const subscribe = (parts: Follows): Next => ({
    type: 'step',
    call: { type: 'subscribe', name, add: parts },
    then,
  });
  const unsubscribe = (parts: Follows): Next => ({
    type: 'step',
    call: { type: 'unsubscribe', name, remove: { type: 'parts', ...parts } },
    then,
  });
  if (isNothing(add)) return unsubscribe(out);
  // Adding comes first: if the second call never happens, too much comes, and nothing is missing.
  const tooMany = countOf(plus(there, add)) - limits.subscription_max_parts;
  if (tooMany <= 0) return subscribe(add);
  // The server lets nobody take out the last one.
  const first = Math.min(tooMany, countOf(there) - 1);
  return first > 0
    ? unsubscribe(firstOf(out, first))
    : subscribe(firstOf(add, limits.subscription_max_parts - countOf(there)));
}
