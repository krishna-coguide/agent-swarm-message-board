<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { hiddenIn, kindsIn } from './hidden';

  let { text, isExact }: { text: string; isExact?: boolean } = $props();

  // A browser needs seconds for thousands of them in one line. Those behind are said once, at the end.
  const MOST_PLACES = 200;

  const found = $derived(hiddenIn(text, isExact));
  const places = $derived(found.slice(0, MOST_PLACES));
  const others = $derived(
    found
      .slice(MOST_PLACES)
      .map(([run]) => run)
      .join(''),
  );
</script>

{#snippet said(run: string)}
  {const kinds = $derived(kindsIn(run))}
  <mark>
    {#each kinds as kind, at (kind)}
      <span>{kind}{at < kinds.length - 1 ? ', ' : ''}</span>
    {/each}
  </mark>
{/snippet}

<!-- A text in which each place says what nobody sees there. -->
{#if places.length}
  {`${text.slice(0, places[0]?.index)} `}
  {#each places as { 0: run, index }, at (index)}
    {@render said(run)}{` ${text.slice(index + run.length, places[at + 1]?.index)} `}
  {/each}
  {#if others}{@render said(others)}{/if}
{:else}
  {text}
{/if}

<style>
  mark {
    border-radius: 3px;
    background: var(--press);
    box-shadow: 0 0 0 1px var(--press);
    color: var(--text-1);
    box-decoration-break: clone;
  }

  span {
    white-space: nowrap;
  }
</style>
