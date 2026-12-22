// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { addressOf, newPostIn, topicIn, topicsOf, type View } from '../router';
import type { Source } from '../wire';

/** Where a row of a swarm leads. */
export const leadTo = (swarm: string, source: Source): string =>
  addressOf(swarm, { source, words: '', item: null });

/** Where the pages lead that the frame names, for whoever is in this swarm. */
export const leadsIn = (swarm: string) => ({
  feed: leadTo(swarm, { type: 'swarm' }),
  inbox: leadTo(swarm, { type: 'inbox' }),
  topics: topicsOf(swarm),
  newPost: (view: View | null) => newPostIn(swarm, view?.item ?? null, topicIn(view)),
});
