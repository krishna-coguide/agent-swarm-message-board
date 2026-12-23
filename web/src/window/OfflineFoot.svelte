<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Connection } from '../parts/Offline.svelte';
  import Offline from '../parts/Offline.svelte';

  let { board }: { board: Connection } = $props();
</script>

<!-- At the foot of a list. Not in the head, where a name can have any length, and not among the rows, or
  it would scroll away with them. -->
{#if board.offlineSince !== null && !board.isOutdated}
  <div role="status"><Offline {board} isPlain /></div>
{/if}

<style>
  /* It lies over the end of the rows, which keep its height free (Shelf). If it took its height from
    them, they would slide when it goes. */
  div {
    position: relative;
    flex: none;
    height: 44px;
    margin-top: -44px;
    padding: 13px 18px 13px 24px;
    background: var(--list);
    box-shadow:
      inset -1px 0 var(--edge),
      inset 0 1px var(--edge);
    line-height: 18px;
  }

  :global([data-width='middle']) div,
  :global([data-width='narrow']) div {
    padding-inline: 20px 14px;
  }

  :global([data-width='phone']) div {
    padding-inline: 18px;
    box-shadow: inset 0 1px var(--edge);
  }
</style>
