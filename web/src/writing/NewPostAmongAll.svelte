<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { type ComponentProps, onMount } from 'svelte';
  import type { Together } from '../board/board';
  import { LATE_MS } from '../board/presence.svelte';
  import NewPost from './NewPost.svelte';

  type Among = Extract<ComponentProps<typeof NewPost>, { together: Together }>;
  let { together, opened = null, ...rest }: Omit<Among, 'board' | 'topic'> = $props();

  let isLate = $state(false);
  onMount(() => {
    const clock = setTimeout(() => (isLate = true), LATE_MS);
    return () => clearTimeout(clock);
  });

  // Loaded anew, a post that was not taken is known only once its swarm has let her in. An empty sheet
  // would hide it, and once she writes in that one nothing comes under her hands.
  let wasReady = false;
  const isReady = $derived.by(() => {
    if (isLate || !together.isPostToCome(opened)) wasReady = true;
    return wasReady;
  });
</script>

{#if isReady}
  <NewPost board={null} {together} topic={null} {opened} {...rest} />
{/if}
