<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Board } from '../board/board';
  import { timeOf } from './age';
  import { getNow } from './clock.svelte';

  let { board }: { board: Pick<Board, 'offlineSince' | 'isOutdated'> } = $props();

  const now = getNow();
</script>

{#if board.offlineSince !== null && !board.isOutdated}
  <span>No connection since {timeOf(board.offlineSince / 1000, now())}</span>
{/if}

<style>
  span {
    flex: none;
    height: 26px;
    padding: 0 10px;
    border-radius: 13px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    font-weight: 500;
    line-height: 26px;
    white-space: nowrap;
  }
</style>
