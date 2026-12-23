<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '../parts/Icon.svelte';

  type Props = {
    name: string;
    /** The name as it is drawn, with the letters she has typed, and what stands in its last line. */
    drawn: Snippet<[last: Snippet | null]>;
    /** Its swarm, if it says so. */
    swarm: string | null;
    voices: number | undefined;
    news: string | null;
    /** The news are for her. */
    isYou: boolean;
  };
  let { name, drawn, swarm, voices, news, isYou }: Props = $props();

  let width = $state(0);
  /** The name has the first line to itself, whole, and the swarm the next one. It hangs on the two names and
   * the width alone, or the row would change its height for a letter or a number. */
  let isTight = $derived.by(() => {
    void [name, swarm, width];
    return false;
  });
  function fit(line: HTMLElement): void {
    void [name, swarm, width];
    if (line.scrollWidth > line.clientWidth) isTight = true;
  }
  /** Who is talking stands behind the last letter of the name then. */
  const isBehind = $derived(isTight && news === null);
</script>

{#snippet number()}
  <!-- Its room is there without a number too. -->
  <span class={{ number: true, news, you: isYou }}>{news ?? (voices || '')}</span>
{/snippet}

<span class={{ line: true, tight: isTight }} bind:clientWidth={width} {@attach fit}>
  {@render drawn(isBehind ? number : null)}
  {#if swarm}
    <span class="swarm"><Icon name="swarm" size={isTight ? 12 : 13} /><span>{swarm}</span></span>
  {/if}
  {#if !isBehind}{@render number()}{/if}
</span>

<style>
  .line {
    display: flex;
    flex: 1;
    align-items: center;
    column-gap: 8px;
    min-width: 0;
    white-space: nowrap;

    > :global(*) {
      flex: none;
    }

    > :global(b) {
      margin-block: -1px;
    }
  }

  .swarm,
  .number {
    color: var(--text-3);
    font-size: 13px;
  }

  .swarm {
    display: flex;
    align-items: center;
    gap: 4px;

    > :global(svg) {
      flex: none;
    }
  }

  .number {
    /* As wide as '50+', and one that is empty has no width without a height. */
    min-width: 3ch;
    min-height: 1lh;
    font-variant-numeric: tabular-nums;
  }

  .news {
    margin-left: auto;
    text-align: right;
  }

  .you {
    color: var(--you-text);
  }

  .tight {
    flex-wrap: wrap;
    align-items: start;
    overflow-wrap: anywhere;
    text-wrap: balance;

    > :global(b) {
      max-width: calc(100% - 3ch - 8px);
      overflow: visible;
      white-space: normal;

      /* It takes no room, or the name could break elsewhere for it. */
      > .number {
        position: relative;
        left: 8px;
        display: inline-block;
        width: 0;
        min-width: 0;
        line-height: 0;
        white-space: nowrap;
      }
    }

    > .swarm {
      flex-basis: 100%;
      order: 1;
      align-items: start;
      line-height: 18px;

      > :global(svg) {
        margin-top: 3px;
      }
    }
  }
</style>
