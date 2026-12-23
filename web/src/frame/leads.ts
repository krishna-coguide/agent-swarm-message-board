// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { addressOf, newPostAmong, newPostIn, topicIn, topicsOf, type View } from '../router';
import type { Source } from '../wire';

/** All that she follows, in one list. */
export const FOLLOWING = { type: 'subscription', name: 'following' } as const satisfies Source;

/** Where a row of a swarm leads. */
export const leadTo = (swarm: string, source: Source): string =>
  addressOf(swarm, { source, words: '', item: null });

/** Where the pages lead that the frame names, for whoever is in this swarm. With several (`isSeveral`)
 * the feed is that of all of them, and the way back there. */
export const leadsIn = (swarm: string, isSeveral: boolean) => ({
  feed: isSeveral ? '/' : leadTo(swarm, { type: 'swarm' }),
  inbox: leadTo(swarm, { type: 'inbox' }),
  topics: topicsOf(swarm),
  following: leadTo(swarm, FOLLOWING),
  newPost: (view: View | null) => newPostIn(swarm, view?.item ?? null, topicIn(view)),
});

/** Where they lead while she looks at all swarms together. The rest lies in the one she was in last. */
export const leadsFromAll = (last: string): ReturnType<typeof leadsIn> => ({
  ...leadsIn(last, true),
  inbox: '/inbox',
  newPost: () => newPostAmong(null),
});
