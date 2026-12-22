<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { getAround } from './around';
  import Code from './Code.svelte';
  import Opened from './Opened.svelte';
  import type { CodePart } from './tree';

  let { parts }: { parts: CodePart[] } = $props();

  const around = getAround();
</script>

{#each parts as part (part)}
  {#if part.kind === 'text' && around.isOpened}
    <Opened text={part.text} isExact />
  {:else if part.kind === 'text'}
    {part.drawn ?? part.text}
  {:else}
    <span class={part.classes}><Code parts={part.children} /></span>
  {/if}
{/each}
