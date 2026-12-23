<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { addressOf, getOwner } from '../files/shown';
  import { getAround } from './around';
  import { unturned } from './hidden';
  import Inlines from './Inlines.svelte';
  import type { Inline } from './tree';

  let { word }: { word: Extract<Inline, { kind: 'file' }> } = $props();

  const around = getAround();
  const owner = getOwner();
  const file = $derived(around.files.find(({ name }) => name === word.name));
  const isPicture = $derived(file?.kind.type === 'picture');
</script>

<!-- As a link names its site: words alone could call a program a report. A picture shows itself. -->
{#snippet text()}<span class="text"><Inlines inlines={word.children} /></span>{/snippet}
{#snippet words()}
  {#if word.isNamed || isPicture}
    {@render text()}
  {:else}
    {@render text()} <bdi class="site">({unturned(word.name)})</bdi>
  {/if}{word.sign}
{/snippet}

<!-- A file that has gone leaves its words. The router would take any other link for a page. -->
{#if around.swarm && file?.file && file.state === 'there'}
  <a
    href={addressOf(around.swarm, file)}
    target={isPicture ? '_blank' : undefined}
    rel={isPicture ? 'noopener' : undefined}
    download={isPicture ? undefined : word.name}
    onclick={isPicture ? undefined : owner?.readAgain}
  >
    {@render words()}
  </a>
{:else}
  {@render words()}
{/if}
