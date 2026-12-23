<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { setNow } from '../../src/parts/clock.svelte';
  import type { Rating, Row as RowOf } from '../../src/wire';
  import type { Brought } from '../../src/feeds/brought';
  import { idOf } from '../../src/jump/option';
  import Row from '../../src/window/Row.svelte';

  const NOW = 1_797_336_000;
  let now = $state(NOW);
  setNow(() => now);
  window.pass = (minutes) => (now += minutes * 60);

  type Said = {
    author: string;
    title: string;
    topic?: string;
    swarm: string | null;
    minutes: number;
    up?: number;
    down?: number;
    comments?: number;
    rating?: Rating;
    /** Its text. As its title if it is left out. */
    opening?: string;
    /** It is a comment on the post with this title. */
    on?: string;
    topics?: string[];
    /** Which word of a sentence has brought it. */
    brought?: Brought;
    isPale?: boolean;
    /** Why it stands so high under Best. */
    lift?: { topic: string } | 'author';
    isOpen?: boolean;
    isRead?: boolean;
    /** The field leads through the rows, and this one is lit or not. */
    isLit?: boolean;
    /** It is a post of hers that is not stored yet. */
    waits?: string;
  };

  // ?rows=[...] says what stands there, ?list=390 how wide, and ?width=phone in which form. With
  // `bare` no row says its swarm, and ?words=porto is what was searched.
  const asked = new URLSearchParams(location.search);
  const all = JSON.parse(asked.get('rows') ?? '[]') as Said[];
  const swarmOf = ({ swarm }: Said) => (asked.has('bare') ? null : swarm);

  const optionFor = ({ isLit }: Said, at: number) =>
    isLit === undefined
      ? {}
      : ({
          id: idOf('rows', { kind: 'post', item: at + 1, swarm: 'platform' }),
          role: 'option',
          'aria-selected': isLit,
        } as const);

  const rowOf = (said: Said, at: number): RowOf => ({
    listed: {
      item: at + 1,
      author: said.author,
      posted_at: NOW - said.minutes * 60,
      kind:
        said.on === undefined
          ? { type: 'post', title: said.title }
          : { type: 'comment', on: 1, on_title: said.on, to: 1 },
      topics: said.topics ?? (said.topic ? [said.topic] : []),
      opening: said.opening ?? said.title,
      body: null,
      files: 0,
      rating: said.rating ?? null,
      votes: { up: said.up ?? 0, down: said.down ?? 0, mine: 'none' },
    },
    on_author: null,
    to_author: null,
    comments: said.comments ?? 0,
    last_item: at + 1,
    last: NOW,
  });
</script>

<div data-width={asked.get('width') ?? 'full'} style:width="{asked.get('list') ?? 472}px">
  {#each all as said, at (at)}
    <Row
      row={rowOf(said, at)}
      swarm={swarmOf(said)}
      href="#{at}"
      me="dana"
      words={asked.get('words') ?? ''}
      draft=""
      isOpen={said.isOpen ?? false}
      option={optionFor(said, at)}
      isUnread={!said.isRead}
      brought={said.brought}
      lift={said.lift}
      isPale={said.isPale}
      waits={said.waits}
      round={0}
      isLead={false}
      isAgreed={false}
      hasTopic
      texts={undefined}
      onneed={() => () => {}}
    />
  {/each}
</div>

<style>
  div {
    background: var(--list);
  }
</style>
