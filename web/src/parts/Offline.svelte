<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts" module>
  import type { Board } from '../board/board';

  export type Connection = Pick<Board, 'offlineSince' | 'isOutdated'>;

  /** Once the page is outdated only loading it again helps, and that is said instead. */
  export const isCut = ({ offlineSince, isOutdated }: Connection) =>
    offlineSince !== null && !isOutdated;

  /** The swarm of a page, if it is out while another one of hers is not. */
  export const onlyOut = (
    board: Connection & Partial<Pick<Board, 'swarm'>>,
    among: readonly Connection[],
  ): string | null =>
    isCut(board) && among.some(({ offlineSince }) => offlineSince === null)
      ? (board.swarm ?? null)
      : null;
</script>

<script lang="ts">
  import { clockOf, timeOf } from './age';
  import { getNow } from './clock.svelte';
  import { UNREACHED } from './silence';

  type Props = {
    board: Connection;
    /** Without an outline, where it has a line of its own. */
    isPlain?: boolean;
    /** Named if it is out alone (`onlyOut`). */
    swarm?: string | null;
    /** How wide it may get, in pixels. A name that has no room whole goes, and with an outline
     * there is none for the time. */
    room?: number;
  };
  let { board, isPlain = false, swarm = null, room = Infinity }: Props = $props();

  let namedWidth = $state(0);
  const isNamed = $derived(namedWidth <= room);

  const now = getNow();

  const DAY_S = 24 * 60 * 60;
  /** Never a weekday or a date: beside the way back from an open post there is no room for one. */
  function howLong(since: number): string {
    const days = Math.floor((now() - since / 1000) / DAY_S);
    if (days < 1) return `since ${clockOf(since)}`;
    return days === 1 ? 'for a day' : `for ${days} days`;
  }
</script>

{#if board.offlineSince !== null && !board.isOutdated}
  {#if swarm && isPlain}
    <span class="named">
      {swarm} <span>{UNREACHED},</span>
      <span>since {timeOf(board.offlineSince / 1000, now())}</span>
    </span>
  {:else if swarm}
    <span class="pill ruler" aria-hidden="true" bind:offsetWidth={namedWidth}>
      {swarm}
      {UNREACHED}
    </span>
    <span class={{ pill: true, alone: !isNamed }}>{isNamed ? `${swarm} ` : ''}{UNREACHED}</span>
  {:else}
    <span class={{ pill: !isPlain }}>No connection {howLong(board.offlineSince)}</span>
  {/if}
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

  /* Breaks before the time if it can, and a long name at its hyphens. */
  .named {
    overflow-wrap: anywhere;
    white-space: normal;
  }

  .ruler {
    position: fixed;
    visibility: hidden;
  }

  .alone::first-letter {
    text-transform: uppercase;
  }
</style>
