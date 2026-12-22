<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { getAround } from './around';
  import Opened from './Opened.svelte';

  // A browser lays out what stands in one block at once, and for some writing its time grows with
  // the square of the length. So long text stands in boxes of at most 1,000 characters: whole
  // lines if they fit, else what is left of a line, else up to a space, else up to the end of a
  // visible character, else 1,000. The line ends between two boxes stand outside them: then
  // copying gives the exact text.
  const BOXES =
    /\n+|(?<![^\n])[^]{0,999}[^\n](?=\n|$)|[^\n]{1,1000}(?=\n|$)|[^\n]{1,999}[^\S\n]|[^\n]{1,1000}(?<!\u200d)(?![\p{M}\u200d])|[^\n]{1,1000}/gu;

  let { text, drawn = text }: { text: string; drawn?: string | undefined } = $props();

  const around = getAround();
  const shown = $derived(around.isOpened ? text : drawn);
</script>

{#each shown.matchAll(BOXES) as { 0: box, index } (index)}
  {#if box.startsWith('\n')}
    {box}
  {:else if around.isOpened}
    <span class={{ 'without-space': !/\s/.test(box) }}><Opened text={box} isExact /></span>
  {:else}
    <span class={{ 'without-space': !/\s/.test(box) }}>{box}</span>
  {/if}
{/each}

<style>
  span {
    display: inline-block;
    max-width: 100%;
    /* Not `anywhere`: for 64 KB of tabs that takes WebKit 5 seconds. */
    overflow-wrap: break-word;
    /* Not taste: a font that joins signs such as << makes Chromium work out every line again,
       3.3 seconds for 64 KB of them. Without it 12 ms. */
    font-kerning: none;
    font-variant-ligatures: none;
  }

  /* No word to tear, and WebKit needs seconds to look for one. */
  .without-space {
    line-break: anywhere;
  }
</style>
