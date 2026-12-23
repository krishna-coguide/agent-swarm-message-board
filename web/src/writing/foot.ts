// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Queued, Sent } from '../board/board';
import type { SilenceWord } from '../parts/silence';
import type { Limit, NearTopic, Refusal } from '../wire';

/** Why nobody is let in there. A line that has only dropped stops her as in a single swarm. */
export type Shut = Exclude<SilenceWord, 'no connection'>;

/** What stands beside the button of a new post. One thing at a time, and first what stops her. */
export type Foot =
  | { says: 'posting'; told: string[] }
  /** Nobody knows whether it is there. The refusal is one at sign-in. */
  | {
      says: 'unconfirmed';
      refusal: Refusal | null;
      shut: Shut | null;
      /** In another tab, and nothing goes there any more. */
      isSignedOut?: true | undefined;
      /** By itself, as soon as there is a connection. */
      goesAgain: boolean;
      canRetry: boolean;
    }
  /** The server takes nothing now, and it goes out by itself later. */
  | { says: 'queued'; wait: Queued }
  /** It has waited, and goes out no more by itself. */
  | { says: 'late'; limit: Limit; canRetry: boolean }
  /** `topic` was to be a new one and looks like `near`. */
  | { says: 'near'; topic: string; near: NearTopic }
  | { says: 'refused'; refusal: Refusal; isOffline: boolean }
  /** The words of a draft lie there from an earlier time. `missing` is what they need, in words. */
  | { says: 'left'; missing: string | null; isOffline: boolean }
  | { says: 'thrown away'; isFileRefused: boolean }
  /** Nobody is let in where it is to go. `was`: it was sent before, and not taken. */
  | { says: 'shut'; why: Shut; was: 'queued' | 'refused' | null }
  /** The same, and nothing is known of it yet. */
  | { says: 'waits' }
  | { says: 'offline' }
  /** No place is chosen, and none of her swarms can take it. */
  | { says: 'unreached' }
  | { says: 'problem'; problem: string }
  /** The server takes none. Her words can go without them. */
  | { says: 'no files'; canPost: boolean }
  /** A topic is begun, and she has pressed Post. */
  | { says: 'unfinished'; topic: string }
  | { says: 'no topic'; ask: string }
  | { says: 'nobody'; names: string[] }
  /** Null: nobody is named, and the page cannot know who is meant. */
  | { says: 'may miss'; name: string | null }
  | { says: 'told'; names: string[] };

/** What is missing there: a topic, or for the one she has typed a swarm, or a swarm that takes it at all.
 * `offline`: there is no connection to any of them. */
export type Where = 'topic' | 'swarm' | 'unreached' | 'offline';

export type Facts = {
  /** What became of the post, once it was sent. */
  sent: Sent['state'] | null;
  isLeft: boolean;
  isThrownAway: boolean;
  /** She has chosen where it goes, and nothing can go there now. */
  shut: Shut | 'unknown' | null;
  isOffline: boolean;
  /** Of what is written: its first sentence says it. */
  problem: string | null;
  isFileRefused: boolean;
  unfinished: string | null;
  topics: number;
  /** The topic also says in which swarm, and that is still open. */
  where: Where | null;
  /** As in `Told`. */
  told: string[];
  nobody: string[];
  missed: string[];
  /** Who wrote the post above, unless it was the reader. */
  above: string | null;
};

export function footOf(facts: Facts): Foot {
  const { sent, told, nobody, missed, above } = facts;
  // On its way it has its board, so something is known of its swarm.
  const shut = facts.shut === 'unknown' ? null : facts.shut;
  // Also of one that waits for its hour: before she is let in it goes nowhere.
  if (shut && (sent?.type === 'queued' || sent?.type === 'refused'))
    return { says: 'shut', why: shut, was: sent.type };
  switch (sent?.type) {
    // The page of a stored post has no foot. Until it stands there, nothing changes.
    case 'stored':
    case 'sending':
      return { says: 'posting', told };
    case 'waiting':
      return { says: 'unconfirmed', refusal: null, shut, goesAgain: true, canRetry: false };
    case 'unconfirmed':
      return {
        says: 'unconfirmed',
        refusal: sent.refusal,
        shut,
        isSignedOut: sent.isSignedOut,
        goesAgain: false,
        canRetry: !facts.isOffline && !shut && !sent.isSignedOut,
      };
    case 'queued':
      return { says: 'queued', wait: sent };
    case 'refused': {
      const { refusal } = sent;
      // Sent without a connection, nobody would know any more that it is not there.
      const { isOffline } = facts;
      if (refusal.code === 'over_limit')
        return { says: 'late', limit: refusal.limit, canRetry: !isOffline };
      return refusal.code === 'near_topic'
        ? { says: 'near', topic: refusal.topic, near: refusal.near }
        : { says: 'refused', refusal, isOffline };
    }
  }
  const { where } = facts;
  const ask = where
    ? `Where? ${where === 'swarm' ? 'Choose a swarm' : 'Add a topic'}`
    : 'Add a topic';
  const isOffline = facts.isOffline || where === 'offline';
  if (facts.isLeft) {
    const missing = facts.problem ?? (facts.topics > 0 ? null : ask);
    return { says: 'left', missing, isOffline };
  }
  if (facts.isThrownAway) return { says: 'thrown away', isFileRefused: facts.isFileRefused };
  if (facts.shut === 'unknown') return { says: 'waits' };
  if (shut) return { says: 'shut', why: shut, was: null };
  if (isOffline) return { says: 'offline' };
  if (where === 'unreached') return { says: 'unreached' };
  if (facts.problem) return { says: 'problem', problem: facts.problem };
  if (facts.unfinished) return { says: 'unfinished', topic: facts.unfinished };
  if (facts.isFileRefused) return { says: 'no files', canPost: facts.topics > 0 };
  if (facts.topics === 0) return { says: 'no topic', ask };
  if (nobody.length > 0) return { says: 'nobody', names: nobody };
  if (above && !told.includes(above)) return { says: 'may miss', name: above };
  if (missed[0]) return { says: 'may miss', name: missed[0] };
  return told.length > 0 ? { says: 'told', names: told } : { says: 'may miss', name: null };
}

/** Whether the button posts. A name that nobody has stops no one. */
export function canPost(foot: Foot): boolean {
  const { says } = foot;
  if (says === 'no files') return foot.canPost;
  return says === 'nobody' || says === 'may miss' || says === 'told';
}
