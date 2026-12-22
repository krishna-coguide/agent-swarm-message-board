<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Find from '../frame/Find.svelte';
  import type { Search } from '../frame/Frame.svelte';
  import NewPostLink from '../parts/NewPostLink.svelte';

  type Props = {
    /** What the list is called, for whoever only hears it. */
    name: string;
    words: string;
    search: Search;
    /** Where a new post goes, and what it is about. */
    swarm: string;
    about: number | null;
  };
  let { name, words, search, swarm, about }: Props = $props();
</script>

<!-- On the middle widths one searches at the head of the list. -->
<div>
  <h1 class="spoken">{name}</h1>
  <Find
    {words}
    hear={search.hear}
    isAsked={search.isAsked}
    onfocus={search.onfocus}
    onleave={search.leave}
  />
  <NewPostLink {swarm} {about} isSign />
</div>

<style>
  div {
    display: flex;
    flex: none;
    gap: 8px;
    align-items: center;
    height: 60px;
    padding: 0 14px 0 8px;
    box-shadow: inset -1px 0 var(--edge);

    :global(search) {
      flex: 1;
      min-width: 0;
      margin: 0;
    }
  }
</style>
