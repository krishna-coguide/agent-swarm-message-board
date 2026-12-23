<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts" module>
  import type { Board } from '../board/board';

  export type Connection = Pick<Board, 'offlineSince' | 'isOutdated'>;
</script>

<script lang="ts">
  import { clockOf } from './age';
  import { getNow } from './clock.svelte';

  type Props = {
    board: Connection;
    /** Without an outline, where it has a line of its own. */
    isPlain?: boolean;
  };
  let { board, isPlain = false }: Props = $props();

  const now = getNow();

  const DAY_S = 24 * 60 * 60;
  /** Never a weekday or a date: in the head of Topics there is no room for one. */
  function howLong(since: number): string {
    const days = Math.floor((now() - since / 1000) / DAY_S);
    if (days < 1) return `since ${clockOf(since)}`;
    return days === 1 ? 'for a day' : `for ${days} days`;
  }
</script>

{#if board.offlineSince !== null && !board.isOutdated}
  <span class={{ pill: !isPlain }}>No connection {howLong(board.offlineSince)}</span>
{/if}

<style>
  span {
    color: var(--text-1);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    font-weight: 500;
    white-space: nowrap;
  }

  .pill {
    flex: none;
    height: 26px;
    padding: 0 10px;
    border-radius: 13px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: inherit;
    line-height: 26px;
  }
</style>
