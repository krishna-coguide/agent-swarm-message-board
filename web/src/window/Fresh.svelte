<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Icon from '../parts/Icon.svelte';

  type Props = {
    /** `many`: more than 200. */
    waiting: number | 'many';
    letIn: () => void;
    /** Only the arrow and the number. */
    isShort?: boolean;
    /** There was room for the word with fewer, and without it the button stays about as wide: a hand
     * may be on its way there. */
    isRoomy?: boolean;
  };
  let { waiting, letIn, isShort = false, isRoomy = false }: Props = $props();

  const count = $derived(waiting === 'many' ? '200+' : waiting);
</script>

<button
  class={{ fresh: true, wide: isShort && isRoomy }}
  data-key="n"
  aria-label="{count} new"
  onclick={letIn}
>
  <Icon name="send" size={14} />{count}{isShort ? '' : ' new'}
</button>

<style>
  .fresh {
    display: flex;
    flex: none;
    align-items: center;
    gap: 4px;
    height: 26px;
    padding: 0 10px 0 7px;
    border-radius: 13px;
    background: var(--on);
    color: var(--text-1);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    font-weight: 550;
  }

  .wide {
    justify-content: center;
    min-width: 74px;
  }

  .fresh:hover {
    background: var(--edge-strong);
  }

  .fresh:active {
    background: var(--press);
  }

  :global([data-width='phone']) .fresh {
    height: 34px;
    padding: 0 14px 0 10px;
    border-radius: 17px;
  }

  :global([data-width='phone']) .wide {
    min-width: 82px;
  }
</style>
