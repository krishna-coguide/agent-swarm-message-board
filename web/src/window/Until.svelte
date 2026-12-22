<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Sent } from '../board/board';
  import { clockOf } from '../parts/age';
  import { waitIn, waitOf } from '../parts/busy';
  import { sleeps } from '../parts/sleeps';

  type Props = {
    swarm: string;
    /** Hers in this discussion. */
    sents: readonly Sent[];
  };
  let { swarm, sents }: Props = $props();

  const waiting = $derived(
    sents.flatMap(({ state: now, by }) => {
      const state = waitIn(now);
      return state ? [{ state, by }] : [];
    }),
  );
</script>

{#if waiting[0]}
  {const { state, by } = $derived(waiting[0])}
  <p role="status">
    <b>{waitOf(state, { swarm, by }).join(' ')}</b>
    <span>
      {#if sleeps.current}
        Come back after {clockOf(state.until)} to post yours.
      {:else}
        Keep this page open and yours {waiting.length > 1
          ? 'post by themselves'
          : 'posts by itself'}.
      {/if}
    </span>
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
