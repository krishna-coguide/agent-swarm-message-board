<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Board, Sent } from '../board/board';
  import { clockOf } from '../parts/age';
  import { hasWaited, waitIn, waitOf } from '../parts/busy';
  import { sleeps } from '../parts/sleeps';

  type Props = {
    board: Board;
    /** Hers in this discussion. */
    sents: readonly Sent[];
  };
  let { board, sents }: Props = $props();

  const waiting = $derived(
    sents.flatMap(({ state: now, by }) => {
      const state = waitIn(now);
      return state ? [{ state, by }] : [];
    }),
  );
  const first = $derived(waiting[0]);
  /** What stops her now comes before what it waits for. */
  const why = $derived.by(() => {
    if (board.isCrowded && (first || sents.some(({ state }) => hasWaited(state))))
      return `${board.swarm} is open ten times as ${board.me}.`;
    return first ? waitOf(first.state, { swarm: board.swarm, by: first.by }).join(' ') : null;
  });
  const how = $derived.by(() => {
    if (!first) return 'Close one and I let you in.';
    if (sleeps.current) {
      const start = board.isCrowded ? 'Close one and come' : 'Come';
      return `${start} back after ${clockOf(first.state.until)} to post yours.`;
    }
    const start = board.isCrowded ? 'Close one' : 'Keep this page open';
    return `${start} and yours ${waiting.length > 1 ? 'post by themselves' : 'posts by itself'}.`;
  });
</script>

{#if why}
  <p role="status">
    <b>{why}</b>
    <span>{how}</span>
  </p>
{/if}

<style>
  /* Over the shadow of the field below it, and on the same axis as the text above. */
  p {
    position: relative;
    z-index: 1;
    flex: none;
    margin: 0 max(56px, 50% - 340px) 14px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
  }

  b,
  span {
    display: block;
    text-wrap: balance;
  }

  b {
    color: var(--text-1);
    font-weight: 500;
  }

  :global([data-width='middle']) p {
    margin-inline: max(32px, 50% - 340px);
  }

  :global([data-width='narrow']) p {
    margin-inline: 28px;
  }

  :global([data-width='phone']) p {
    margin: 0 18px 10px;
    padding-top: 8px;
    line-height: 19px;
  }
</style>
