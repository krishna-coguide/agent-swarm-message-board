<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { SilenceWord } from '../parts/silence';

  type Props = {
    name: string;
    news: number | 'many';
    /** Why nobody hears of it, in place of the number. */
    word: SilenceWord | undefined;
    /** The word for which the row has made room. While it is another one the row keeps its height, and
     * what has to be said stands on one line. */
    stood: SilenceWord | undefined;
    /** Another swarm stands beside it, so a number can come at any time. */
    isSeveral: boolean;
  };
  let { name, news, word, stood, isSeveral }: Props = $props();

  const count = $derived(news === 'many' ? '50+' : news || '');
</script>

<!-- The name is never cut. A word stands at the end of its line, or without room there below it. -->
<span class="all">
  <span class={{ laid: true, gone: word !== stood }}>
    <span class="name">{name}</span>
    {#if stood}
      <span class="word">{stood}</span>
    {:else if count || isSeveral}
      <span class="count">{count}</span>
    {/if}
  </span>
  {#if word !== stood}
    <span class="now">
      <span class="name">{name}</span>
      <span class="count">{word ?? count}</span>
    </span>
  {/if}
</span>

<style>
  .all {
    position: relative;
    flex: 1;
    min-width: 0;
  }

  .laid,
  .now {
    display: flex;
    gap: 0 8px;
  }

  .laid:has(> .word) {
    flex-wrap: wrap;
    align-items: center;
    column-gap: 11px;
  }

  .gone {
    visibility: hidden;
  }

  .now {
    position: absolute;
    inset: 0 0 auto;
  }

  .name {
    flex: 1 1 auto;
    min-width: 0;
    overflow-wrap: anywhere;
    text-wrap: balance;
  }

  .now .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .word,
  .count {
    flex: none;
    color: var(--said, var(--text-3));
    font-size: var(--said-size, 12.5px);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .word {
    line-height: 16px;
  }

  /* As wide as "50+", so that no number that comes breaks the name. */
  .count {
    min-width: 1.68em;
    text-align: end;
  }
</style>
