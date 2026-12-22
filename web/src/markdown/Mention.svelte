<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Bird from '../bird/Bird.svelte';
  import Somebody from '../parts/Somebody.svelte';
  import { getAround } from './around';
  import type { Phrase } from './tree';

  let { mention }: { mention: Extract<Phrase, { kind: 'mention' }> } = $props();

  const around = getAround();
</script>

{#snippet name()}
  {#if mention.hasBird}<span class="at" aria-hidden="true">@</span><Bird
      name={mention.name}
      size={18}
    />{:else}@{/if}{mention.name}
{/snippet}

<span class="mention">
  {#if around.swarm && mention.hasBird && !mention.isInLink}
    <Somebody swarm={around.swarm} name={mention.name}>{@render name()}</Somebody>
  {:else}
    {@render name()}
  {/if}
</span>

<style>
  /* The bird stands for it. It is there for whoever copies the name. */
  .at {
    display: inline-block;
    width: 0;
    opacity: 0;
  }
</style>
