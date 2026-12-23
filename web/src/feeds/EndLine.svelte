<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { getNow } from '../parts/clock.svelte';
  import { endLineOf, type Since } from './endLine';

  /** The end of what is new. It stands there only once every new row stands above it. */
  type Props = {
    since: Since;
    hasNew: boolean;
    /** Something new has come since, and that nothing is new would be untrue. */
    isWaiting: boolean;
    /** There are some that she has read, and she has not asked for them yet. */
    hasEarlier: boolean;
    /** The server would not give them, the last time she asked. */
    isRefused: boolean;
    onearlier: () => void;
  };
  let { since, hasNew, isWaiting, hasEarlier, isRefused, onearlier }: Props = $props();

  const now = getNow();
  const line = $derived(endLineOf(since, hasNew, now()));
</script>

{#if line}
  <div class="end">
    <p class={{ unseen: isWaiting && !hasNew }}>{line}</p>
    {#if hasEarlier}
      <p class="earlier">
        <button type="button" onclick={onearlier}>Earlier ones</button>
        <span role="status">{isRefused ? 'could not be loaded.' : ''}</span>
      </p>
    {/if}
  </div>
{/if}

<style>
  /* Its words begin where those of the rows do. */
  .end {
    padding: 18px 20px 0 64px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
  }

  /* No row moves up for it. */
  .unseen {
    visibility: hidden;
  }

  .earlier {
    margin-top: 6px;
  }

  button {
    position: relative;
    color: var(--text-2);
    font-weight: 500;

    &:hover {
      color: var(--text-1);
    }
  }

  :global([data-width='middle']) .end {
    padding-inline: 56px 14px;
  }

  :global([data-width='narrow']) .end {
    padding-inline: 54px 12px;
  }

  :global([data-width='phone']) {
    .end {
      padding-inline: 68px 18px;
    }

    /* As large as a thumb. */
    button::after {
      position: absolute;
      inset: -13px;
      content: '';
    }
  }
</style>
