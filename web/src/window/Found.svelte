<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { PlacedRow } from '../board/board';
  import type { Hits } from './hits.svelte';
  import { leading, ratingOf } from './members';
  import Near from './Near.svelte';
  import SearchLine from './SearchLine.svelte';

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

  const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const countOf = ({ length }: readonly string[]) =>
    `${NUMBERS[length - 1] ?? length} ${length === 1 ? 'swarm' : 'swarms'}`;
  /** By name, unless they are too many, and last counted. */
  const formsOf = (names: readonly string[]) =>
    names.length > 2 ? [countOf(names)] : [names.join(' and '), countOf(names)];

  const { apart, groups, lone } = $derived(found);
  const { word } = $derived(found.searching);
  const members = $derived.by(() => {
    if (apart && !lone) return [];
    return lone ? (found.members ?? []) : leading(found.members ?? [], word);
  });
  /** Never why: that stands at the side. */
  const missing = $derived.by(() => {
    const { missing } = found;
    if (missing.length === 0) return [];
    const verb = missing.length === 1 ? "wasn't" : "weren't";
    return formsOf(missing).map((who) => `${who} ${verb} searched`);
  });
  /** The first one that has room. What will not come any more is said before what still may. */
  const lines = $derived.by(() => {
    const { owing } = found;
    const still = owing.length ? formsOf(owing) : [];
    if (!missing.length) return still.map((who) => `Still searching ${who}`);
    // The name of a swarm keeps its small letter.
    const said = missing.map((form, at) => (at === missing.length - 1 ? capital(form) : form));
    return still.length ? [`${said[0]}, still searching ${still[0]}`, ...said] : said;
  });
  const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
</script>

{#snippet nowhere()}
  <p role="status">
    {#if missing.length}
      <span>{apart?.line},</span> <span>but {missing[0]}</span>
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
    <p>{found.isDropped ? 'The search starts when the connection is back' : missing[0]}</p>
  {/if}
{:else if groups}
  {#if isAtHead && apart && apart.head !== words}<h2>{apart.head}</h2>{/if}
  {#if apart && !lone}{@render nowhere()}{/if}
  {#if found.hasLine}
    <!-- It keeps its place once everybody has answered. -->
    <SearchLine texts={lines} isLow={found.isLineLow} />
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
