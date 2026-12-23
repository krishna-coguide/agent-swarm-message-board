<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { PlacedRow } from '../board/board';
  import type { Hits } from './hits.svelte';
  import { leading, ratingOf } from './members';
  import Near from './Near.svelte';

  type Props = {
    found: Hits;
    /** Several swarms are searched, and each row says which one it is in. */
    isPlaced?: boolean;
    words: string;
    /** The field stands in the place of the head, so the head stands here. */
    isAtHead: boolean;
    rows: Snippet<[some: readonly PlacedRow[], searched: string]>;
  };
  let { found, isPlaced = true, words, isAtHead, rows }: Props = $props();

  const NUMBERS = ['three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

  const { apart, groups, lone } = $derived(found);
  const { word } = $derived(found.searching);
  const members = $derived.by(() => {
    if (apart && !lone) return [];
    return lone ? (found.members ?? []) : leading(found.members ?? [], word);
  });
  /** Never why: that stands at the side. */
  const missing = $derived.by(() => {
    const { missing } = found;
    if (missing.length === 0) return null;
    if (missing.length === 1) return `${missing[0]} wasn't searched`;
    if (missing.length === 2) return `${missing.join(' and ')} weren't searched`;
    return `${NUMBERS[missing.length - 3] ?? missing.length} swarms weren't searched`;
  });
</script>

{#snippet nowhere()}
  <p role="status">
    {#if missing}
      <span>{apart?.line},</span> <span>but {missing}</span>
    {:else}
      {apart?.line}
    {/if}
  </p>
{/snippet}

{#snippet near(some: Hits['topics'])}
  {#each some as { board, topic } (`${board.swarm} ${topic.name}`)}
    <Near swarm={board.swarm} source={{ type: 'topic', name: topic.name }} {isPlaced} />
  {/each}
{/snippet}

{#if found.isOffline}
  {#if !found.isTooOld}
    <p>{found.isDropped ? 'The search starts when the connection is back' : missing}</p>
  {/if}
{:else if groups}
  {#if isAtHead && apart && apart.head !== words}<h2>{apart.head}</h2>{/if}
  {#if apart && !lone}{@render nowhere()}{/if}
  {#if found.hasLine}
    <!-- It keeps its place while somebody may still answer. -->
    <p role="status">{missing ?? '\u00a0'}</p>
  {/if}
  {#if members.length && (!lone || found.isRested)}
    <div class={lone ? 'lone' : 'members'}>
      {#each members as { board, name } (`${board.swarm} ${name}`)}
        <Near
          swarm={board.swarm}
          source={{ type: 'author', name }}
          rating={ratingOf(board, name)}
          letters={lone ? 0 : word.length}
          {isPlaced}
        />
      {/each}
    </div>
  {/if}
  {#if lone && found.isRested}
    {@render near(found.topics)}
    {@render nowhere()}
    {@render near(found.topicsNear)}
  {/if}
  {#each groups as { name, rows: some } (name)}
    {#if name}<h2>{name}</h2>{/if}
    {@render rows(some, name || words)}
  {/each}
{/if}

<style>
  .members {
    margin-bottom: 20px;
  }

  /* The second half stands whole on the next line if it has no room. */
  p > span {
    display: inline-block;
  }
</style>
